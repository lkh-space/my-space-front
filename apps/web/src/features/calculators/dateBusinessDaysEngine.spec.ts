import { describe, expect, it } from 'vitest';
import {
  calculateBusinessDaysRange,
  calculateDday,
  calculateTargetDateByOffset,
  parseUtcDateString,
} from './dateBusinessDaysEngine';

describe('dateBusinessDaysEngine', () => {
  it('두 날짜 간 D-day, 포함 일수, 윤년 검증을 UTC 기준으로 정확히 계산해야 한다', () => {
    expect(parseUtcDateString('2026-02-29')).toBeNull();
    expect(parseUtcDateString('2024-02-29')).not.toBeNull();

    const same = calculateDday('2026-03-01', '2026-03-01');
    expect(same.ddayBadge).toBe('D-Day');
    expect(same.inclusiveDays).toBe(1);

    const future = calculateDday('2026-03-01', '2026-03-06');
    expect(future.ddayBadge).toBe('D-5');
    expect(future.inclusiveDays).toBe(6);

    const past = calculateDday('2026-03-10', '2026-03-07');
    expect(past.ddayBadge).toBe('D+3');
  });

  it('2026년 대체공휴일(3/2), 임시공휴일(6/3), 제헌절(7/17)을 영업일 계산에서 제외해야 한다', () => {
    // 2026-03-01(일, 삼일절) ~ 2026-03-06(금): 3/2 월 대체공휴일 제외 -> 화·수·목·금 4영업일
    const marchWeek = calculateBusinessDaysRange({
      startDate: '2026-03-01',
      endDate: '2026-03-06',
      includeStartDate: true,
      includeEndDate: true,
      excludeWeekends: true,
      excludePublicHolidays: true,
    });
    expect(marchWeek.valid).toBe(true);
    expect(marchWeek.totalCalendarDays).toBe(6);
    expect(marchWeek.weekendDays).toBe(1);
    expect(marchWeek.weekdayPublicHolidays).toBe(1);
    expect(marchWeek.businessDays).toBe(4);
    expect(
      marchWeek.excludedDetails.some((d) => d.name.includes('대체공휴일(삼일절)')),
    ).toBe(true);

    // 2026-06-01(월) ~ 2026-06-05(금): 6/3 제9회 전국동시지방선거 임시공휴일 제외 -> 4영업일
    const juneElection = calculateBusinessDaysRange({
      startDate: '2026-06-01',
      endDate: '2026-06-05',
      includeStartDate: true,
      includeEndDate: true,
      excludeWeekends: true,
      excludePublicHolidays: true,
    });
    expect(juneElection.weekdayPublicHolidays).toBe(1);
    expect(juneElection.businessDays).toBe(4);

    // 사용자 지정 휴무일 제외 검증 (2026-07-17 제헌절 포함 구간)
    const julyWithCustom = calculateBusinessDaysRange({
      startDate: '2026-07-13',
      endDate: '2026-07-17',
      includeStartDate: true,
      includeEndDate: true,
      excludeWeekends: true,
      excludePublicHolidays: true,
      customExcludeDates: ['2026-07-14'],
    });
    expect(julyWithCustom.weekdayPublicHolidays).toBe(1);
    expect(julyWithCustom.customExcludedDays).toBe(1);
    expect(julyWithCustom.businessDays).toBe(3);
  });

  it('기준일 + N영업일 이동 시 주말과 공휴일을 건너뛰어야 한다', () => {
    // 2026-02-27(금) + 2영업일: 2/28(토), 3/1(일), 3/2(월 대체공휴일) 건너뛰고 3/3(1일), 3/4(2일)
    const offset = calculateTargetDateByOffset({
      baseDate: '2026-02-27',
      offsetDays: 2,
      unit: 'business',
      excludeWeekends: true,
      excludePublicHolidays: true,
    });

    expect(offset.valid).toBe(true);
    expect(offset.resultDate).toBe('2026-03-04');
    expect(offset.resultWeekday).toBe('수');
    expect(offset.skippedWeekends).toBe(2);
    expect(offset.skippedHolidays).toHaveLength(1);
    expect(offset.skippedHolidays[0]?.date).toBe('2026-03-02');
  });

  it('내장 공휴일 DB(2025~2027년) 범위 밖 연도가 포함되면 unsupportedYears 목록에 보고해야 한다', () => {
    const outOfRange = calculateBusinessDaysRange({
      startDate: '2030-01-01',
      endDate: '2030-01-05',
      includeStartDate: true,
      includeEndDate: true,
      excludeWeekends: true,
      excludePublicHolidays: true,
    });

    expect(outOfRange.valid).toBe(true);
    expect(outOfRange.unsupportedYears).toEqual([2030]);
  });
});
