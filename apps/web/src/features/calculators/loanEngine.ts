/**
 * @fileoverview 대출 상환 스케줄 및 예적금 만기 이자 계산 엔진 (SCR-064, FN-022).
 * 1원 단위 잔여 원금 오차가 남지 않도록 BigInt 스케일 정수 연산과 최종 회차 잔여 원금 보정을 사용합니다.
 */

export type LoanRepaymentMethod =
  | 'equal-principal-interest'
  | 'equal-principal'
  | 'bullet';

export interface LoanCalculationInput {
  principalWon: number;
  /** 연 이자율 (%, 예: 4.25) */
  annualRatePercent: number;
  /** 총 대출 기간 (개월) */
  termMonths: number;
  /** 거치 기간 (개월, 기본 0) */
  graceMonths: number;
  method: LoanRepaymentMethod;
}

export interface LoanScheduleRow {
  month: number;
  isGracePeriod: boolean;
  payment: number;
  principalPayment: number;
  interestPayment: number;
  remainingPrincipal: number;
}

export interface LoanCalculationResult {
  valid: boolean;
  errors: string[];
  principalWon: number;
  firstMonthPayment: number;
  lastMonthPayment: number;
  totalInterest: number;
  totalPayment: number;
  schedule: LoanScheduleRow[];
}

export type SavingsProductType = 'fixed-deposit' | 'installment-savings';
export type SavingsInterestType = 'simple' | 'compound';
export type SavingsTaxType = 'general' | 'tax-preferential' | 'tax-exempt';

export interface SavingsCalculationInput {
  productType: SavingsProductType;
  /** 예금이면 거치 원금, 적금이면 매월 납입액 (원) */
  amountWon: number;
  /** 연 이자율 (%) */
  annualRatePercent: number;
  /** 가입 기간 (개월) */
  termMonths: number;
  interestType: SavingsInterestType;
  taxType: SavingsTaxType;
}

export interface SavingsCalculationResult {
  valid: boolean;
  errors: string[];
  totalPrincipal: number;
  grossInterest: number;
  taxRatePercent: number;
  taxAmount: number;
  netInterest: number;
  maturityAmount: number;
}

/**
 * 연 이자율(%)을 정밀 스케일 BigInt 분자(분모 12_000_000n 기준)로 변환합니다.
 * 예: 4.5% -> 45_000n, 45_000n / 12_000_000n = 0.045 / 12
 */
function toMonthlyRateNumerator(annualRatePercent: number): bigint {
  return BigInt(Math.round(annualRatePercent * 10_000));
}

const MONTHLY_RATE_DENOM = 12_000_000n;

/** BigInt 정수 반올림 나눗셈 (half-up) */
function divRoundBigInt(numerator: bigint, denominator: bigint): number {
  return Number((numerator + denominator / 2n) / denominator);
}

/**
 * 대출 상환 스케줄과 총 이자·총 상환액을 원 단위 오차 없이 계산합니다.
 */
export function calculateLoanSchedule(
  input: LoanCalculationInput,
): LoanCalculationResult {
  const errors: string[] = [];

  if (!Number.isFinite(input.principalWon) || input.principalWon <= 0) {
    errors.push('대출 원금은 1원 이상이어야 합니다.');
  }
  if (
    !Number.isFinite(input.annualRatePercent) ||
    input.annualRatePercent < 0 ||
    input.annualRatePercent > 100
  ) {
    errors.push('연 이자율은 0% ~ 100% 범위여야 합니다.');
  }
  if (
    !Number.isInteger(input.termMonths) ||
    input.termMonths < 1 ||
    input.termMonths > 600
  ) {
    errors.push('대출 기간은 1개월 ~ 600개월 사이의 정수여야 합니다.');
  }
  if (!Number.isInteger(input.graceMonths) || input.graceMonths < 0) {
    errors.push('거치 기간은 0개월 이상의 정수여야 합니다.');
  } else if (
    Number.isInteger(input.termMonths) &&
    input.graceMonths >= input.termMonths
  ) {
    errors.push('거치 기간은 총 대출 기간보다 짧아야 합니다.');
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      principalWon: 0,
      firstMonthPayment: 0,
      lastMonthPayment: 0,
      totalInterest: 0,
      totalPayment: 0,
      schedule: [],
    };
  }

  const principalWon = Math.round(input.principalWon);
  const monthlyRateNum = toMonthlyRateNumerator(input.annualRatePercent);
  const monthlyRateFloat = input.annualRatePercent / 100 / 12;
  const repayMonths = input.termMonths - input.graceMonths;

  let remaining = principalWon;
  let totalInterest = 0;
  const schedule: LoanScheduleRow[] = [];

  // 원리금균등 월 납입금 목표 계산
  let levelMonthlyPmt = 0;
  if (input.method === 'equal-principal-interest') {
    if (monthlyRateFloat === 0) {
      levelMonthlyPmt = Math.round(principalWon / repayMonths);
    } else {
      const factor = Math.pow(1 + monthlyRateFloat, repayMonths);
      levelMonthlyPmt = Math.round(
        (principalWon * monthlyRateFloat * factor) / (factor - 1),
      );
    }
  }

  // 원금균등 회차당 기본 원금
  const baseEqualPrincipal = Math.floor(principalWon / repayMonths);
  const equalPrincipalRemainder = principalWon % repayMonths;

  for (let month = 1; month <= input.termMonths; month += 1) {
    const isGracePeriod = month <= input.graceMonths;
    const isLastMonth = month === input.termMonths;

    const interestPayment = divRoundBigInt(
      BigInt(remaining) * monthlyRateNum,
      MONTHLY_RATE_DENOM,
    );

    let principalPayment = 0;

    if (isGracePeriod) {
      principalPayment = 0;
    } else if (isLastMonth) {
      // 마지막 회차에 잔여 원금을 전액 상환해 1원 단위 총합 불일치 원천 차단
      principalPayment = remaining;
    } else if (input.method === 'bullet') {
      principalPayment = 0;
    } else if (input.method === 'equal-principal') {
      const repayIndex = month - input.graceMonths - 1;
      principalPayment =
        baseEqualPrincipal + (repayIndex < equalPrincipalRemainder ? 1 : 0);
    } else {
      // 원리금균등: 목표 월 납입액에서 당월 이자를 뺀 금액을 원금으로 상환
      const candidate = Math.max(0, levelMonthlyPmt - interestPayment);
      principalPayment = Math.min(remaining, candidate);
    }

    remaining -= principalPayment;
    const payment = principalPayment + interestPayment;
    totalInterest += interestPayment;

    schedule.push({
      month,
      isGracePeriod,
      payment,
      principalPayment,
      interestPayment,
      remainingPrincipal: remaining,
    });
  }

  return {
    valid: true,
    errors: [],
    principalWon,
    firstMonthPayment: schedule[0]?.payment ?? 0,
    lastMonthPayment: schedule[schedule.length - 1]?.payment ?? 0,
    totalInterest,
    totalPayment: principalWon + totalInterest,
    schedule,
  };
}

/**
 * 정기예금·정기적금 만기 수령액 및 세후 이자를 정수 연산으로 계산합니다.
 */
export function calculateSavingsMaturity(
  input: SavingsCalculationInput,
): SavingsCalculationResult {
  const errors: string[] = [];

  if (!Number.isFinite(input.amountWon) || input.amountWon <= 0) {
    errors.push('납입 금액은 1원 이상이어야 합니다.');
  }
  if (
    !Number.isFinite(input.annualRatePercent) ||
    input.annualRatePercent < 0 ||
    input.annualRatePercent > 100
  ) {
    errors.push('연 이자율은 0% ~ 100% 범위여야 합니다.');
  }
  if (
    !Number.isInteger(input.termMonths) ||
    input.termMonths < 1 ||
    input.termMonths > 600
  ) {
    errors.push('가입 기간은 1개월 ~ 600개월 사이의 정수여야 합니다.');
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      totalPrincipal: 0,
      grossInterest: 0,
      taxRatePercent: 0,
      taxAmount: 0,
      netInterest: 0,
      maturityAmount: 0,
    };
  }

  const amountWon = Math.round(input.amountWon);
  const monthlyRateNum = toMonthlyRateNumerator(input.annualRatePercent);
  const monthsBig = BigInt(input.termMonths);

  const totalPrincipal =
    input.productType === 'fixed-deposit'
      ? amountWon
      : amountWon * input.termMonths;

  let grossInterest = 0;

  if (input.productType === 'fixed-deposit') {
    if (input.interestType === 'simple') {
      grossInterest = divRoundBigInt(
        BigInt(amountWon) * monthlyRateNum * monthsBig,
        MONTHLY_RATE_DENOM,
      );
    } else {
      // 고정소수점 BigInt 월복리 누적 (1원 = 1_000_000n 단위)
      const SCALE = 1_000_000n;
      let balanceScaled = BigInt(amountWon) * SCALE;
      for (let m = 0; m < input.termMonths; m += 1) {
        const interestScaled =
          (balanceScaled * monthlyRateNum + MONTHLY_RATE_DENOM / 2n) /
          MONTHLY_RATE_DENOM;
        balanceScaled += interestScaled;
      }
      const totalWon = divRoundBigInt(balanceScaled, SCALE);
      grossInterest = Math.max(0, totalWon - totalPrincipal);
    }
  } else {
    // 정기적금: 매월 초 납입 기준
    if (input.interestType === 'simple') {
      const monthWeightSum = (monthsBig * (monthsBig + 1n)) / 2n;
      grossInterest = divRoundBigInt(
        BigInt(amountWon) * monthlyRateNum * monthWeightSum,
        MONTHLY_RATE_DENOM,
      );
    } else {
      const SCALE = 1_000_000n;
      const monthlyDepositScaled = BigInt(amountWon) * SCALE;
      let balanceScaled = 0n;
      for (let m = 0; m < input.termMonths; m += 1) {
        balanceScaled += monthlyDepositScaled;
        const interestScaled =
          (balanceScaled * monthlyRateNum + MONTHLY_RATE_DENOM / 2n) /
          MONTHLY_RATE_DENOM;
        balanceScaled += interestScaled;
      }
      const totalWon = divRoundBigInt(balanceScaled, SCALE);
      grossInterest = Math.max(0, totalWon - totalPrincipal);
    }
  }

  // 이자소득세: 일반 15.4% (154/1000), 세금우대 9.5% (95/1000), 비과세 0%
  const taxRatePercent =
    input.taxType === 'general'
      ? 15.4
      : input.taxType === 'tax-preferential'
        ? 9.5
        : 0;

  const taxNumerator =
    input.taxType === 'general'
      ? 154n
      : input.taxType === 'tax-preferential'
        ? 95n
        : 0n;

  const taxAmount = Number((BigInt(grossInterest) * taxNumerator) / 1000n);
  const netInterest = grossInterest - taxAmount;

  return {
    valid: true,
    errors: [],
    totalPrincipal,
    grossInterest,
    taxRatePercent,
    taxAmount,
    netInterest,
    maturityAmount: totalPrincipal + netInterest,
  };
}
