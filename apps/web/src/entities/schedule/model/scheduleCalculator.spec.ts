import { describe, it, expect } from 'vitest';
import {
  addMonthsToIsoDate,
  calculateActiveMonthlyTotalKrw,
  calculateMonthlyEquivalentKrw,
  computeNextRecurringDate,
  computeScheduleDerivedState,
  computeSingleDateOccurrence,
  diffCalendarDays,
  formatCycleLabel,
  formatDaysDifference,
  formatKrw,
  parseDaysBeforeInput,
  validateRenewalDate,
} from './scheduleCalculator';
import type { ScheduleItem } from './types';

describe('scheduleCalculator (FN-006, FN-007, FN-008)', () => {
  describe('정기결제 다음 결제일 및 말일 보정 (FN-006)', () => {
    it('31일 기준 매월 결제는 평년 2월에는 2/28로 보정되고 3월에는 다시 3/31로 복원된다', () => {
      const febNext = computeNextRecurringDate(
        '2026-01-31',
        'MONTH',
        1,
        '2026-02-01',
      );
      expect(febNext).toEqual({
        targetDate: '2026-02-28',
        isMonthEndClamped: true,
      });

      const marNext = computeNextRecurringDate(
        '2026-01-31',
        'MONTH',
        1,
        '2026-03-01',
      );
      expect(marNext).toEqual({
        targetDate: '2026-03-31',
        isMonthEndClamped: false,
      });
    });

    it('윤년 2월에는 2/29로 보정되고 주간/연간 주기도 정상 전진한다', () => {
      const leapFeb = computeNextRecurringDate(
        '2024-01-31',
        'MONTH',
        1,
        '2024-02-10',
      );
      expect(leapFeb).toEqual({
        targetDate: '2024-02-29',
        isMonthEndClamped: true,
      });

      const weekly = computeNextRecurringDate(
        '2026-11-01',
        'WEEK',
        1,
        '2026-11-10',
      );
      expect(weekly.targetDate).toBe('2026-11-15');

      const yearly = computeNextRecurringDate(
        '2024-02-29',
        'YEAR',
        1,
        '2026-03-01',
      );
      expect(yearly).toEqual({
        targetDate: '2027-02-28',
        isMonthEndClamped: true,
      });
    });

    it('주간·월간·분기·연간 결제의 월 환산 합계를 계산하고 일시중지(PAUSED) 항목은 제외한다', () => {
      expect(calculateMonthlyEquivalentKrw(14900, 'MONTH', 1)).toBe(14900);
      expect(calculateMonthlyEquivalentKrw(30000, 'MONTH', 3)).toBe(10000);
      expect(calculateMonthlyEquivalentKrw(120000, 'YEAR', 1)).toBe(10000);
      expect(calculateMonthlyEquivalentKrw(10000, 'WEEK', 1)).toBe(43333);

      const items: ScheduleItem[] = [
        {
          id: '1',
          definition: {
            scheduleType: 'RECURRING_PAYMENT',
            title: '활성 월간',
            category: 'SaaS',
            baseDate: '2026-11-05',
            daysBefore: [3],
            isActive: true,
            amountKrw: 9900,
            cycleUnit: 'MONTH',
            cycleInterval: 1,
          },
          targetDate: '2026-12-05',
          daysDifference: 13,
          status: 'DUE_SOON',
          version: 1,
        },
        {
          id: '2',
          definition: {
            scheduleType: 'RECURRING_PAYMENT',
            title: '연간 활성',
            category: '도메인',
            baseDate: '2026-05-01',
            daysBefore: [7],
            isActive: true,
            amountKrw: 120000,
            cycleUnit: 'YEAR',
            cycleInterval: 1,
          },
          targetDate: '2027-05-01',
          daysDifference: 160,
          status: 'ACTIVE',
          version: 1,
        },
        {
          id: '3',
          definition: {
            scheduleType: 'RECURRING_PAYMENT',
            title: '일시중지 구독',
            category: 'OTT',
            baseDate: '2026-11-01',
            daysBefore: [1],
            isActive: false,
            amountKrw: 17000,
            cycleUnit: 'MONTH',
            cycleInterval: 1,
          },
          targetDate: '2026-12-01',
          daysDifference: 9,
          status: 'PAUSED',
          version: 1,
        },
      ];

      expect(calculateActiveMonthlyTotalKrw(items)).toBe(19900);
    });
  });

  describe('고정 만료 및 갱신 검증 (FN-007)', () => {
    it('새 만료일이 기존 만료일보다 같거나 이전이면 오류를 반환하고, 이후 날짜만 허용한다', () => {
      expect(validateRenewalDate('2026-12-01', '')).not.toBeNull();
      expect(validateRenewalDate('2026-12-01', '2026-11-30')).toContain(
        '이후 날짜',
      );
      expect(validateRenewalDate('2026-12-01', '2026-12-01')).toContain(
        '이후 날짜',
      );
      expect(validateRenewalDate('2026-12-01', '2027-12-01')).toBeNull();
      expect(addMonthsToIsoDate('2026-11-30', 3)).toBe('2027-02-28');
    });

    it('만료일이 지나면 EXPIRED, 당일이면 DUE, 14일 이내면 DUE_SOON, 그 이후면 ACTIVE 상태를 반환한다', () => {
      expect(
        computeScheduleDerivedState(
          {
            scheduleType: 'EXPIRATION',
            title: '인증서',
            category: '인프라',
            baseDate: '2026-11-20',
            daysBefore: [7, 1],
            isActive: true,
          },
          '2026-11-22',
        ).status,
      ).toBe('EXPIRED');

      expect(
        computeScheduleDerivedState(
          {
            scheduleType: 'EXPIRATION',
            title: '인증서',
            category: '인프라',
            baseDate: '2026-11-22',
            daysBefore: [7, 1],
            isActive: true,
          },
          '2026-11-22',
        ).status,
      ).toBe('DUE');

      expect(
        computeScheduleDerivedState(
          {
            scheduleType: 'EXPIRATION',
            title: '인증서',
            category: '인프라',
            baseDate: '2026-12-01',
            daysBefore: [7, 1],
            isActive: true,
          },
          '2026-11-22',
        ),
      ).toMatchObject({
        daysDifference: 9,
        status: 'DUE_SOON',
      });
    });
  });

  describe('D-day 및 윤년 2/29 보정 (FN-008)', () => {
    it('매년 반복되는 2월 29일 기념일은 평년에 2월 28일로 보정하고 보정 플래그를 표시한다', () => {
      const nonLeap = computeSingleDateOccurrence(
        '2024-02-29',
        true,
        '2026-01-10',
      );
      expect(nonLeap).toEqual({
        targetDate: '2026-02-28',
        isLeapYearAdjusted: true,
      });

      const leapYearNext = computeSingleDateOccurrence(
        '2024-02-29',
        true,
        '2027-05-01',
      );
      expect(leapYearNext).toEqual({
        targetDate: '2028-02-29',
        isLeapYearAdjusted: false,
      });
    });

    it('단발 D-day가 과거 날짜면 ELAPSED 상태와 D+N 포맷을 반환한다', () => {
      const derived = computeScheduleDerivedState(
        {
          scheduleType: 'SINGLE_DATE',
          title: 'v1 출시일',
          category: '회고',
          baseDate: '2026-11-10',
          daysBefore: [0],
          isActive: true,
          annualRepeat: false,
        },
        '2026-11-22',
      );

      expect(derived.status).toBe('ELAPSED');
      expect(derived.daysDifference).toBe(-12);
      expect(formatDaysDifference(derived.daysDifference)).toBe('D+12');
    });
  });

  describe('입력 파싱 및 표시 포맷터', () => {
    it('사전 알림 일수 문자열을 검증·중복 제거·내림차순 정렬하고 잘못된 입력을 거부한다', () => {
      expect(parseDaysBeforeInput('1, 30, 7, 1')).toEqual({
        values: [30, 7, 1],
        error: null,
      });
      expect(parseDaysBeforeInput('')).toEqual({ values: [], error: null });
      expect(parseDaysBeforeInput('30, abc').error).toBeTruthy();
    });

    it('일수 차이, KRW, 주기 라벨을 올바르게 포맷한다', () => {
      expect(diffCalendarDays('2026-12-01', '2026-11-22')).toBe(9);
      expect(formatDaysDifference(0)).toBe('D-Day');
      expect(formatDaysDifference(5)).toBe('D-5');
      expect(formatDaysDifference(-3)).toBe('D+3');
      expect(formatKrw(14900)).toBe('14,900원');
      expect(formatCycleLabel('MONTH', 1)).toBe('매월');
      expect(formatCycleLabel('MONTH', 3)).toBe('3개월마다');
      expect(formatCycleLabel('YEAR', 1)).toBe('매년');
      expect(formatCycleLabel('WEEK', 1)).toBe('매주');
    });
  });
});
