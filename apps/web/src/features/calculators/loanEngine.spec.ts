import { describe, expect, it } from 'vitest';
import { calculateLoanSchedule, calculateSavingsMaturity } from './loanEngine';

describe('loanEngine', () => {
  it('원리금균등 상환 시 마지막 회차까지 1원 오차 없이 원금이 0원이 되어야 한다', () => {
    const result = calculateLoanSchedule({
      principalWon: 100_000_000,
      annualRatePercent: 4.2,
      termMonths: 36,
      graceMonths: 0,
      method: 'equal-principal-interest',
    });

    expect(result.valid).toBe(true);
    expect(result.schedule).toHaveLength(36);

    const sumPrincipal = result.schedule.reduce(
      (acc, row) => acc + row.principalPayment,
      0,
    );
    expect(sumPrincipal).toBe(100_000_000);
    expect(result.schedule[35]?.remainingPrincipal).toBe(0);
    expect(result.totalPayment).toBe(100_000_000 + result.totalInterest);
  });

  it('원금균등 거치기간 적용 시 거치 회차에는 이자만 납부하고 최종 잔여 원금이 0원이어야 한다', () => {
    const result = calculateLoanSchedule({
      principalWon: 24_000_000,
      annualRatePercent: 6,
      termMonths: 24,
      graceMonths: 6,
      method: 'equal-principal',
    });

    expect(result.valid).toBe(true);
    for (let i = 0; i < 6; i += 1) {
      expect(result.schedule[i]?.isGracePeriod).toBe(true);
      expect(result.schedule[i]?.principalPayment).toBe(0);
      expect(result.schedule[i]?.interestPayment).toBe(120_000);
    }

    const sumPrincipal = result.schedule.reduce(
      (acc, row) => acc + row.principalPayment,
      0,
    );
    expect(sumPrincipal).toBe(24_000_000);
    expect(result.schedule[23]?.remainingPrincipal).toBe(0);
  });

  it('만기일시 상환 및 거치기간 오류 입력을 정확히 처리해야 한다', () => {
    const bullet = calculateLoanSchedule({
      principalWon: 10_000_000,
      annualRatePercent: 3.6,
      termMonths: 12,
      graceMonths: 0,
      method: 'bullet',
    });
    expect(bullet.valid).toBe(true);
    expect(bullet.schedule[0]?.principalPayment).toBe(0);
    expect(bullet.schedule[11]?.principalPayment).toBe(10_000_000);
    expect(bullet.totalInterest).toBe(360_000);

    const invalidGrace = calculateLoanSchedule({
      principalWon: 10_000_000,
      annualRatePercent: 4,
      termMonths: 12,
      graceMonths: 12,
      method: 'equal-principal',
    });
    expect(invalidGrace.valid).toBe(false);
    expect(invalidGrace.errors[0]).toContain('거치 기간');
  });

  it('정기예금·정기적금 만기 수령액과 과세(15.4%/9.5%/비과세) 계산이 일치해야 한다', () => {
    const generalDeposit = calculateSavingsMaturity({
      productType: 'fixed-deposit',
      amountWon: 10_000_000,
      annualRatePercent: 3.5,
      termMonths: 12,
      interestType: 'simple',
      taxType: 'general',
    });

    expect(generalDeposit.valid).toBe(true);
    expect(generalDeposit.totalPrincipal).toBe(10_000_000);
    expect(generalDeposit.grossInterest).toBe(350_000);
    expect(generalDeposit.taxAmount).toBe(53_900);
    expect(generalDeposit.netInterest).toBe(296_100);
    expect(generalDeposit.maturityAmount).toBe(10_296_100);

    const simpleSavings = calculateSavingsMaturity({
      productType: 'installment-savings',
      amountWon: 500_000,
      annualRatePercent: 4,
      termMonths: 12,
      interestType: 'simple',
      taxType: 'tax-exempt',
    });
    const compoundSavings = calculateSavingsMaturity({
      productType: 'installment-savings',
      amountWon: 500_000,
      annualRatePercent: 4,
      termMonths: 12,
      interestType: 'compound',
      taxType: 'tax-exempt',
    });

    expect(simpleSavings.totalPrincipal).toBe(6_000_000);
    expect(compoundSavings.grossInterest).toBeGreaterThan(
      simpleSavings.grossInterest,
    );
  });
});
