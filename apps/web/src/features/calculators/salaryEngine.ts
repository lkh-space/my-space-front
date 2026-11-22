/**
 * @fileoverview 4대 보험료 및 근로소득세·실수령액 계산 엔진 (SCR-063, FN-021).
 * 2026년 기본 요율 및 비과세 초과·부양가족·퇴직금 포함 조건을 처리합니다.
 */

import {
  SALARY_RATES_BY_YEAR,
  type SalaryRateConfig,
  type SalaryTaxYear,
} from './salaryRates';

export type SalaryInputMode = 'annual' | 'monthly';

export interface SalaryCalculationInput {
  year: SalaryTaxYear;
  mode: SalaryInputMode;
  /** mode가 'annual'이면 연봉, 'monthly'이면 월 세전 급여 (원) */
  amountWon: number;
  /** 월 비과세액 (식대 등, 원) */
  nonTaxableMonthlyWon: number;
  /** 연봉 기준 입력 시 퇴직금 포함 여부 (true면 연봉/13, false면 연봉/12) */
  retirementIncluded: boolean;
  /** 본인 포함 공제대상 부양가족 수 (최소 1) */
  dependents: number;
  /** 8세~20세 공제대상 자녀 수 (최소 0) */
  childrenUnder20: number;
}

export interface SalaryDeductionBreakdown {
  nationalPension: number;
  healthInsurance: number;
  longTermCare: number;
  employmentInsurance: number;
  incomeTax: number;
  localIncomeTax: number;
  totalDeduction: number;
}

export interface SalaryCalculationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  rateConfig: SalaryRateConfig;
  annualGrossWon: number;
  monthlyGrossWon: number;
  nonTaxableMonthlyWon: number;
  taxableMonthlyWon: number;
  deductions: SalaryDeductionBreakdown;
  monthlyNetWon: number;
  annualNetWon: number;
  /** 세전 월 급여 대비 총 공제율 (%) */
  effectiveDeductionRate: number;
}

/** 한국 4대 보험·원천세 표준: 10원 미만 절사 */
function floorToTenWon(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value / 10) * 10;
}

/**
 * 근로소득공제액 (소득세법 제47조 기준)
 */
function calculateEarnedIncomeDeduction(annualTaxableWon: number): number {
  if (annualTaxableWon <= 0) return 0;
  if (annualTaxableWon <= 5_000_000) {
    return annualTaxableWon * 0.7;
  }
  if (annualTaxableWon <= 15_000_000) {
    return 3_500_000 + (annualTaxableWon - 5_000_000) * 0.4;
  }
  if (annualTaxableWon <= 45_000_000) {
    return 7_500_000 + (annualTaxableWon - 15_000_000) * 0.15;
  }
  if (annualTaxableWon <= 100_000_000) {
    return 12_000_000 + (annualTaxableWon - 45_000_000) * 0.05;
  }
  return Math.min(
    20_000_000,
    14_750_000 + (annualTaxableWon - 100_000_000) * 0.02,
  );
}

/**
 * 종합소득세 기본세율표 (과세표준 8단계 누진세율)
 */
function calculateProgressiveIncomeTax(taxBaseWon: number): number {
  if (taxBaseWon <= 0) return 0;
  if (taxBaseWon <= 14_000_000) return taxBaseWon * 0.06;
  if (taxBaseWon <= 50_000_000) return taxBaseWon * 0.15 - 1_260_000;
  if (taxBaseWon <= 88_000_000) return taxBaseWon * 0.24 - 5_760_000;
  if (taxBaseWon <= 150_000_000) return taxBaseWon * 0.35 - 15_440_000;
  if (taxBaseWon <= 300_000_000) return taxBaseWon * 0.38 - 19_940_000;
  if (taxBaseWon <= 500_000_000) return taxBaseWon * 0.4 - 25_940_000;
  if (taxBaseWon <= 1_000_000_000) return taxBaseWon * 0.42 - 35_940_000;
  return taxBaseWon * 0.45 - 65_940_000;
}

/**
 * 근로소득세액공제 한도 반영 (소득세법 제59조)
 */
function calculateEarnedIncomeTaxCredit(
  calculatedTaxWon: number,
  annualTaxableWon: number,
): number {
  if (calculatedTaxWon <= 0) return 0;

  const rawCredit =
    calculatedTaxWon <= 1_300_000
      ? calculatedTaxWon * 0.55
      : 715_000 + (calculatedTaxWon - 1_300_000) * 0.3;

  let limit = 740_000;
  if (annualTaxableWon > 120_000_000) {
    limit = Math.max(200_000, 500_000 - (annualTaxableWon - 120_000_000) * 0.5);
  } else if (annualTaxableWon > 70_000_000) {
    limit = Math.max(500_000, 660_000 - (annualTaxableWon - 70_000_000) * 0.5);
  } else if (annualTaxableWon > 33_000_000) {
    limit = Math.max(
      660_000,
      740_000 - (annualTaxableWon - 33_000_000) * 0.008,
    );
  }

  return Math.min(rawCredit, limit);
}

/**
 * 국세청 근로소득 간이세액표 산출 구조에 맞춘 월 근로소득세 추정 함수.
 */
function estimateMonthlyIncomeTax(params: {
  taxableMonthlyWon: number;
  annualPensionWon: number;
  annualInsuranceWon: number;
  dependents: number;
  childrenUnder20: number;
}): number {
  const {
    taxableMonthlyWon,
    annualPensionWon,
    annualInsuranceWon,
    dependents,
    childrenUnder20,
  } = params;

  // 간이세액표상 월 과세급여 106만원 이하 구간은 원천징수 면제 수준
  if (taxableMonthlyWon <= 1_060_000) {
    return 0;
  }

  const annualTaxable = taxableMonthlyWon * 12;
  const earnedDeduction = calculateEarnedIncomeDeduction(annualTaxable);
  const earnedIncomeAmount = Math.max(0, annualTaxable - earnedDeduction);

  // 인적공제 (1인당 연 150만원)
  const personalDeduction = dependents * 1_500_000;

  // 간이세액표 산식 반영 특별소득공제 근사 (총급여 구간 및 부양가족 반영)
  let specialDeductionBase = 3_100_000;
  if (annualTaxable <= 30_000_000) {
    specialDeductionBase =
      dependents === 1
        ? 3_100_000 + annualTaxable * 0.04
        : dependents === 2
          ? 3_600_000 + annualTaxable * 0.04
          : 5_000_000 + annualTaxable * 0.07;
  } else if (annualTaxable <= 45_000_000) {
    specialDeductionBase =
      dependents === 1
        ? 3_100_000 + annualTaxable * 0.04 - (annualTaxable - 30_000_000) * 0.05
        : dependents === 2
          ? 3_600_000 +
            annualTaxable * 0.04 -
            (annualTaxable - 30_000_000) * 0.05
          : 5_000_000 +
            annualTaxable * 0.07 -
            (annualTaxable - 30_000_000) * 0.05;
  } else if (annualTaxable <= 70_000_000) {
    specialDeductionBase =
      dependents === 1
        ? 3_100_000 + annualTaxable * 0.015
        : dependents === 2
          ? 3_600_000 + annualTaxable * 0.02
          : 5_000_000 + annualTaxable * 0.05;
  } else {
    specialDeductionBase =
      dependents === 1
        ? 3_100_000 + annualTaxable * 0.005
        : dependents === 2
          ? 3_600_000 + annualTaxable * 0.01
          : 5_000_000 + annualTaxable * 0.03;
  }

  const taxBase = Math.max(
    0,
    earnedIncomeAmount -
      personalDeduction -
      annualPensionWon -
      annualInsuranceWon -
      Math.max(130_000, specialDeductionBase * 0.35),
  );

  const calculatedTax = calculateProgressiveIncomeTax(taxBase);
  const earnedTaxCredit = calculateEarnedIncomeTaxCredit(
    calculatedTax,
    annualTaxable,
  );

  // 간이세액표 자녀 세액공제 (월 환산 1명 12,500원, 2명 29,160원, 3명~ +25,000원/명)
  let monthlyChildCredit = 0;
  if (childrenUnder20 === 1) {
    monthlyChildCredit = 12_500;
  } else if (childrenUnder20 === 2) {
    monthlyChildCredit = 29_160;
  } else if (childrenUnder20 >= 3) {
    monthlyChildCredit = 29_160 + (childrenUnder20 - 2) * 25_000;
  }

  const annualFinalTax = Math.max(0, calculatedTax - earnedTaxCredit);
  const monthlyTaxBeforeChild = floorToTenWon(annualFinalTax / 12);

  return Math.max(0, floorToTenWon(monthlyTaxBeforeChild - monthlyChildCredit));
}

/**
 * 연봉 또는 월 급여 입력값으로부터 4대 보험료·세금·실수령액을 계산합니다.
 */
export function calculateSalary(
  input: SalaryCalculationInput,
): SalaryCalculationResult {
  const rateConfig = SALARY_RATES_BY_YEAR[input.year];
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Number.isFinite(input.amountWon) || input.amountWon < 0) {
    errors.push('급여 금액은 0원 이상이어야 합니다.');
  }
  if (
    !Number.isFinite(input.nonTaxableMonthlyWon) ||
    input.nonTaxableMonthlyWon < 0
  ) {
    errors.push('비과세 금액은 0원 이상이어야 합니다.');
  }
  if (!Number.isInteger(input.dependents) || input.dependents < 1) {
    errors.push('공제대상 가족 수는 본인 포함 1명 이상이어야 합니다.');
  }
  if (!Number.isInteger(input.childrenUnder20) || input.childrenUnder20 < 0) {
    errors.push('20세 이하 자녀 수는 0명 이상이어야 합니다.');
  }
  if (input.childrenUnder20 >= input.dependents) {
    warnings.push(
      '일반적으로 부양가족 수(본인 포함)는 20세 이하 자녀 수보다 커야 합니다.',
    );
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      warnings,
      rateConfig,
      annualGrossWon: 0,
      monthlyGrossWon: 0,
      nonTaxableMonthlyWon: 0,
      taxableMonthlyWon: 0,
      deductions: {
        nationalPension: 0,
        healthInsurance: 0,
        longTermCare: 0,
        employmentInsurance: 0,
        incomeTax: 0,
        localIncomeTax: 0,
        totalDeduction: 0,
      },
      monthlyNetWon: 0,
      annualNetWon: 0,
      effectiveDeductionRate: 0,
    };
  }

  const normalizedAmount = Math.round(input.amountWon);
  const nonTaxableMonthlyWon = Math.round(input.nonTaxableMonthlyWon);

  const monthlyDivisor =
    input.mode === 'annual' && input.retirementIncluded ? 13 : 12;

  const monthlyGrossWon =
    input.mode === 'annual'
      ? Math.round(normalizedAmount / monthlyDivisor)
      : normalizedAmount;

  const annualGrossWon =
    input.mode === 'annual' ? normalizedAmount : normalizedAmount * 12;

  if (nonTaxableMonthlyWon > monthlyGrossWon && monthlyGrossWon > 0) {
    warnings.push(
      '비과세액이 세전 월 급여보다 커서 과세 대상 급여가 0원으로 계산되었습니다.',
    );
  } else if (monthlyGrossWon === 0) {
    warnings.push('급여 금액을 입력하면 공제 내역과 실수령액이 계산됩니다.');
  }

  const taxableMonthlyWon = Math.max(0, monthlyGrossWon - nonTaxableMonthlyWon);

  if (taxableMonthlyWon === 0) {
    return {
      valid: true,
      errors: [],
      warnings,
      rateConfig,
      annualGrossWon,
      monthlyGrossWon,
      nonTaxableMonthlyWon,
      taxableMonthlyWon: 0,
      deductions: {
        nationalPension: 0,
        healthInsurance: 0,
        longTermCare: 0,
        employmentInsurance: 0,
        incomeTax: 0,
        localIncomeTax: 0,
        totalDeduction: 0,
      },
      monthlyNetWon: monthlyGrossWon,
      annualNetWon: monthlyGrossWon * monthlyDivisor,
      effectiveDeductionRate: 0,
    };
  }

  // 1. 국민연금 (하한·상한 기준소득월액 적용)
  const pensionBase = Math.min(
    rateConfig.pensionUpperMonthlyWon,
    Math.max(rateConfig.pensionLowerMonthlyWon, taxableMonthlyWon),
  );
  const nationalPension = floorToTenWon(pensionBase * rateConfig.pensionRate);

  // 2. 건강보험 (상한 적용)
  const rawHealth = floorToTenWon(taxableMonthlyWon * rateConfig.healthRate);
  const healthInsurance =
    rateConfig.healthUpperMonthlyFeeWon !== null
      ? Math.min(rateConfig.healthUpperMonthlyFeeWon, rawHealth)
      : rawHealth;

  // 3. 장기요양보험
  const longTermCare = floorToTenWon(
    healthInsurance * rateConfig.longTermCareRatioToHealth,
  );

  // 4. 고용보험
  const employmentInsurance = floorToTenWon(
    taxableMonthlyWon * rateConfig.employmentRate,
  );

  // 5. 근로소득세 & 지방소득세
  const incomeTax = estimateMonthlyIncomeTax({
    taxableMonthlyWon,
    annualPensionWon: nationalPension * 12,
    annualInsuranceWon: (healthInsurance + longTermCare + employmentInsurance) * 12,
    dependents: input.dependents,
    childrenUnder20: input.childrenUnder20,
  });
  const localIncomeTax = floorToTenWon(
    incomeTax * rateConfig.localIncomeTaxRate,
  );

  const totalDeduction =
    nationalPension +
    healthInsurance +
    longTermCare +
    employmentInsurance +
    incomeTax +
    localIncomeTax;

  const monthlyNetWon = Math.max(0, monthlyGrossWon - totalDeduction);
  const annualNetWon = monthlyNetWon * 12;
  const effectiveDeductionRate =
    monthlyGrossWon > 0
      ? Math.round((totalDeduction / monthlyGrossWon) * 1000) / 10
      : 0;

  return {
    valid: true,
    errors: [],
    warnings,
    rateConfig,
    annualGrossWon,
    monthlyGrossWon,
    nonTaxableMonthlyWon,
    taxableMonthlyWon,
    deductions: {
      nationalPension,
      healthInsurance,
      longTermCare,
      employmentInsurance,
      incomeTax,
      localIncomeTax,
      totalDeduction,
    },
    monthlyNetWon,
    annualNetWon,
    effectiveDeductionRate,
  };
}
