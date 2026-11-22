import { describe, expect, it } from 'vitest';
import { calculateSalary } from './salaryEngine';

describe('salaryEngine', () => {
  it('2026년 요율 기준으로 연봉 5,000만원·비과세 20만원 입력 시 월 실수령액과 4대 보험이 정확히 계산되어야 한다', () => {
    const result = calculateSalary({
      year: 2026,
      mode: 'annual',
      amountWon: 50_000_000,
      nonTaxableMonthlyWon: 200_000,
      retirementIncluded: false,
      dependents: 1,
      childrenUnder20: 0,
    });

    expect(result.valid).toBe(true);
    expect(result.monthlyGrossWon).toBe(4_166_667);
    expect(result.taxableMonthlyWon).toBe(3_966_667);

    // 2026년 국민연금 4.75% (10원 미만 절사)
    expect(result.deductions.nationalPension).toBe(
      Math.floor((3_966_667 * 0.0475) / 10) * 10,
    );
    // 2026년 건강보험 3.595% (10원 미만 절사)
    expect(result.deductions.healthInsurance).toBe(
      Math.floor((3_966_667 * 0.03595) / 10) * 10,
    );
    // 실수령액 + 공제액 = 세전 월 급여
    expect(result.monthlyNetWon + result.deductions.totalDeduction).toBe(
      result.monthlyGrossWon,
    );
  });

  it('2026년 국민연금 기준소득월액 하한(41만원)·상한(659만원)이 정상 클램핑되어야 한다', () => {
    const low = calculateSalary({
      year: 2026,
      mode: 'monthly',
      amountWon: 300_000,
      nonTaxableMonthlyWon: 0,
      retirementIncluded: false,
      dependents: 1,
      childrenUnder20: 0,
    });
    expect(low.deductions.nationalPension).toBe(19_470); // floor10(410,000 * 0.0475 = 19,475)

    const high = calculateSalary({
      year: 2026,
      mode: 'monthly',
      amountWon: 12_000_000,
      nonTaxableMonthlyWon: 0,
      retirementIncluded: false,
      dependents: 1,
      childrenUnder20: 0,
    });
    expect(high.deductions.nationalPension).toBe(313_020); // floor10(6,590,000 * 0.0475 = 313,025)
  });

  it('2025년과 2026년 기준 전환 시 인상된 국민연금·건강보험 요율이 반영되어야 한다', () => {
    const y2025 = calculateSalary({
      year: 2025,
      mode: 'annual',
      amountWon: 60_000_000,
      nonTaxableMonthlyWon: 200_000,
      retirementIncluded: false,
      dependents: 1,
      childrenUnder20: 0,
    });
    const y2026 = calculateSalary({
      year: 2026,
      mode: 'annual',
      amountWon: 60_000_000,
      nonTaxableMonthlyWon: 200_000,
      retirementIncluded: false,
      dependents: 1,
      childrenUnder20: 0,
    });

    expect(y2026.deductions.nationalPension).toBeGreaterThan(
      y2025.deductions.nationalPension,
    );
    expect(y2026.deductions.healthInsurance).toBeGreaterThan(
      y2025.deductions.healthInsurance,
    );
  });

  it('비과세액이 세전 월 급여보다 큰 경우 과세 급여를 0원으로 처리하고 경고를 반환해야 한다', () => {
    const result = calculateSalary({
      year: 2026,
      mode: 'monthly',
      amountWon: 1_500_000,
      nonTaxableMonthlyWon: 2_000_000,
      retirementIncluded: false,
      dependents: 1,
      childrenUnder20: 0,
    });

    expect(result.valid).toBe(true);
    expect(result.taxableMonthlyWon).toBe(0);
    expect(result.deductions.totalDeduction).toBe(0);
    expect(result.monthlyNetWon).toBe(1_500_000);
    expect(result.warnings.some((w) => w.includes('과세 대상 급여가 0원'))).toBe(
      true,
    );
  });

  it('퇴직금 포함(1/13) 및 부양가족·자녀 증가 시 소득세가 감소하고 음수 입력은 차단해야 한다', () => {
    const withoutRet = calculateSalary({
      year: 2026,
      mode: 'annual',
      amountWon: 65_000_000,
      nonTaxableMonthlyWon: 0,
      retirementIncluded: false,
      dependents: 1,
      childrenUnder20: 0,
    });
    const withRet = calculateSalary({
      year: 2026,
      mode: 'annual',
      amountWon: 65_000_000,
      nonTaxableMonthlyWon: 0,
      retirementIncluded: true,
      dependents: 1,
      childrenUnder20: 0,
    });
    expect(withRet.monthlyGrossWon).toBe(5_000_000);
    expect(withRet.monthlyNetWon).toBeLessThan(withoutRet.monthlyNetWon);

    const family = calculateSalary({
      year: 2026,
      mode: 'annual',
      amountWon: 65_000_000,
      nonTaxableMonthlyWon: 0,
      retirementIncluded: false,
      dependents: 4,
      childrenUnder20: 2,
    });
    expect(family.deductions.incomeTax).toBeLessThan(
      withoutRet.deductions.incomeTax,
    );

    const invalid = calculateSalary({
      year: 2026,
      mode: 'annual',
      amountWon: -100,
      nonTaxableMonthlyWon: 0,
      retirementIncluded: false,
      dependents: 1,
      childrenUnder20: 0,
    });
    expect(invalid.valid).toBe(false);
  });
});
