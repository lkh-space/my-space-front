/**
 * @fileoverview 날짜·D-day 및 한국 법정 공휴일 반영 영업일 계산 순수 엔진 (SCR-066, FN-024).
 * 실행 환경의 로컬 타임존 오프셋으로 인한 날짜 밀림을 방지하기 위해 모든 연산을 UTC 정오/자정 정수 기준으로 처리합니다.
 */

import {
  findKoreanHoliday,
  isHolidayYearSupported,
  type HolidayEntry,
} from './koreanHolidays';

const MS_PER_DAY = 86_400_000;
const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const MAX_RANGE_DAYS = 36_600; // 약 100년
const MAX_OFFSET_BUSINESS_DAYS = 5_000;

export interface DdayCalculationResult {
  valid: boolean;
  error: string | null;
  baseDate: string;
  targetDate: string;
  /** targetDate - baseDate (일 단위 부호 있는 정수) */
  diffDays: number;
  inclusiveDays: number;
  ddayBadge: string;
  summaryText: string;
  weeksAndDaysText: string;
  targetWeekday: string;
  baseWeekday: string;
}

export interface ExcludedDayDetail {
  date: string;
  weekdayLabel: string;
  name: string;
  kind: 'public' | 'custom';
  category?: HolidayEntry['category'];
  isWeekend: boolean;
}

export interface HolidayLookup {
  isYearSupported: (year: number) => boolean;
  findHoliday: (dateStr: string) => HolidayEntry | undefined;
}

export interface BusinessDaysRangeInput {
  startDate: string;
  endDate: string;
  includeStartDate: boolean;
  includeEndDate: boolean;
  excludeWeekends: boolean;
  excludePublicHolidays: boolean;
  customExcludeDates?: readonly string[];
  holidayLookup?: HolidayLookup;
}

export interface BusinessDaysRangeResult {
  valid: boolean;
  error: string | null;
  totalCalendarDays: number;
  businessDays: number;
  weekendDays: number;
  /** 주말과 겹치지 않은 평일 법정 공휴일 수 */
  weekdayPublicHolidays: number;
  /** 평일·공휴일이 아닌 날 중 사용자 지정 휴무일 수 */
  customExcludedDays: number;
  excludedDetails: ExcludedDayDetail[];
  unsupportedYears: number[];
}

export interface DateOffsetInput {
  baseDate: string;
  offsetDays: number;
  unit: 'calendar' | 'business';
  excludeWeekends: boolean;
  excludePublicHolidays: boolean;
  customExcludeDates?: readonly string[];
  holidayLookup?: HolidayLookup;
}

export interface DateOffsetResult {
  valid: boolean;
  error: string | null;
  baseDate: string;
  resultDate: string;
  resultWeekday: string;
  calendarSpanDays: number;
  skippedWeekends: number;
  skippedHolidays: ExcludedDayDetail[];
  unsupportedYears: number[];
}

/**
 * 'YYYY-MM-DD' 문자열을 엄격하게 검증해 UTC 자정 타임스탬프로 변환합니다.
 */
export function parseUtcDateString(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return utcMs;
}

/**
 * UTC 타임스탬프를 'YYYY-MM-DD' 문자열로 포맷합니다.
 */
export function formatUtcDateString(utcMs: number): string {
  const d = new Date(utcMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getKoreanWeekdayLabel(utcMs: number): string {
  return WEEKDAY_LABELS[new Date(utcMs).getUTCDay()];
}

function normalizeCustomDates(
  customDates?: readonly string[],
): Set<string> {
  const set = new Set<string>();
  if (!customDates) return set;
  for (const raw of customDates) {
    const utcMs = parseUtcDateString(raw);
    if (utcMs !== null) {
      set.add(formatUtcDateString(utcMs));
    }
  }
  return set;
}

/**
 * 기준일과 목표일 사이의 D-day 및 달력 일수를 계산합니다.
 */
export function calculateDday(
  baseDate: string,
  targetDate: string,
): DdayCalculationResult {
  const baseMs = parseUtcDateString(baseDate);
  const targetMs = parseUtcDateString(targetDate);

  if (baseMs === null || targetMs === null) {
    return {
      valid: false,
      error: '유효한 날짜 형식(YYYY-MM-DD)을 입력해주세요.',
      baseDate,
      targetDate,
      diffDays: 0,
      inclusiveDays: 0,
      ddayBadge: '-',
      summaryText: '',
      weeksAndDaysText: '',
      targetWeekday: '',
      baseWeekday: '',
    };
  }

  const diffDays = Math.round((targetMs - baseMs) / MS_PER_DAY);
  const absDays = Math.abs(diffDays);
  const inclusiveDays = absDays + 1;

  let ddayBadge = 'D-Day';
  let summaryText = '기준일과 목표일이 같은 날입니다.';
  if (diffDays > 0) {
    ddayBadge = `D-${diffDays}`;
    summaryText = `목표일까지 ${diffDays.toLocaleString('ko-KR')}일 남았습니다.`;
  } else if (diffDays < 0) {
    ddayBadge = `D+${absDays}`;
    summaryText = `목표일로부터 ${absDays.toLocaleString('ko-KR')}일 지났습니다.`;
  }

  const weeks = Math.floor(absDays / 7);
  const remDays = absDays % 7;
  const weeksAndDaysText =
    absDays === 0
      ? '0일'
      : weeks > 0
        ? remDays > 0
          ? `${weeks}주 ${remDays}일`
          : `${weeks}주`
        : `${remDays}일`;

  return {
    valid: true,
    error: null,
    baseDate: formatUtcDateString(baseMs),
    targetDate: formatUtcDateString(targetMs),
    diffDays,
    inclusiveDays,
    ddayBadge,
    summaryText,
    weeksAndDaysText,
    baseWeekday: getKoreanWeekdayLabel(baseMs),
    targetWeekday: getKoreanWeekdayLabel(targetMs),
  };
}

/**
 * 시작일~종료일 구간의 총 일수, 주말, 한국 법정 공휴일, 사용자 지정 휴무일, 실 영업일 수를 계산합니다.
 */
export function calculateBusinessDaysRange(
  input: BusinessDaysRangeInput,
): BusinessDaysRangeResult {
  const startMs = parseUtcDateString(input.startDate);
  const endMs = parseUtcDateString(input.endDate);

  if (startMs === null || endMs === null) {
    return {
      valid: false,
      error: '시작일과 종료일을 유효한 날짜(YYYY-MM-DD)로 입력해주세요.',
      totalCalendarDays: 0,
      businessDays: 0,
      weekendDays: 0,
      weekdayPublicHolidays: 0,
      customExcludedDays: 0,
      excludedDetails: [],
      unsupportedYears: [],
    };
  }

  if (endMs < startMs) {
    return {
      valid: false,
      error: '종료일은 시작일과 같거나 그 이후여야 합니다.',
      totalCalendarDays: 0,
      businessDays: 0,
      weekendDays: 0,
      weekdayPublicHolidays: 0,
      customExcludedDays: 0,
      excludedDetails: [],
      unsupportedYears: [],
    };
  }

  const effectiveStartMs = input.includeStartDate ? startMs : startMs + MS_PER_DAY;
  const effectiveEndMs = input.includeEndDate ? endMs : endMs - MS_PER_DAY;

  if (effectiveEndMs < effectiveStartMs) {
    return {
      valid: true,
      error: null,
      totalCalendarDays: 0,
      businessDays: 0,
      weekendDays: 0,
      weekdayPublicHolidays: 0,
      customExcludedDays: 0,
      excludedDetails: [],
      unsupportedYears: [],
    };
  }

  const spanDays = Math.round((effectiveEndMs - effectiveStartMs) / MS_PER_DAY) + 1;
  if (spanDays > MAX_RANGE_DAYS) {
    return {
      valid: false,
      error: '조회 구간은 최대 100년(약 36,600일) 이내여야 합니다.',
      totalCalendarDays: 0,
      businessDays: 0,
      weekendDays: 0,
      weekdayPublicHolidays: 0,
      customExcludedDays: 0,
      excludedDetails: [],
      unsupportedYears: [],
    };
  }

  const customSet = normalizeCustomDates(input.customExcludeDates);
  const checkYearSupported =
    input.holidayLookup?.isYearSupported ?? isHolidayYearSupported;
  const lookupHoliday = input.holidayLookup?.findHoliday ?? findKoreanHoliday;
  const excludedDetails: ExcludedDayDetail[] = [];
  const unsupportedYearSet = new Set<number>();

  let businessDays = 0;
  let weekendDays = 0;
  let weekdayPublicHolidays = 0;
  let customExcludedDays = 0;

  for (let ms = effectiveStartMs; ms <= effectiveEndMs; ms += MS_PER_DAY) {
    const dateObj = new Date(ms);
    const year = dateObj.getUTCFullYear();
    const dayOfWeek = dateObj.getUTCDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const dateStr = formatUtcDateString(ms);
    const weekdayLabel = WEEKDAY_LABELS[dayOfWeek];

    if (input.excludePublicHolidays && !checkYearSupported(year)) {
      unsupportedYearSet.add(year);
    }

    const publicHoliday = input.excludePublicHolidays
      ? lookupHoliday(dateStr)
      : undefined;
    const isCustomHoliday = customSet.has(dateStr);

    if (publicHoliday) {
      excludedDetails.push({
        date: dateStr,
        weekdayLabel,
        name: publicHoliday.name,
        kind: 'public',
        category: publicHoliday.category,
        isWeekend,
      });
    } else if (isCustomHoliday) {
      excludedDetails.push({
        date: dateStr,
        weekdayLabel,
        name: '사용자 지정 휴무일',
        kind: 'custom',
        isWeekend,
      });
    }

    if (input.excludeWeekends && isWeekend) {
      weekendDays += 1;
      continue;
    }

    if (publicHoliday) {
      weekdayPublicHolidays += 1;
      continue;
    }

    if (isCustomHoliday) {
      customExcludedDays += 1;
      continue;
    }

    businessDays += 1;
  }

  return {
    valid: true,
    error: null,
    totalCalendarDays: spanDays,
    businessDays,
    weekendDays,
    weekdayPublicHolidays,
    customExcludedDays,
    excludedDetails,
    unsupportedYears: Array.from(unsupportedYearSet).sort((a, b) => a - b),
  };
}

/**
 * 기준일로부터 N일 또는 N영업일 전·후의 날짜를 계산합니다.
 */
export function calculateTargetDateByOffset(
  input: DateOffsetInput,
): DateOffsetResult {
  const baseMs = parseUtcDateString(input.baseDate);
  if (baseMs === null) {
    return {
      valid: false,
      error: '기준일을 유효한 날짜(YYYY-MM-DD)로 입력해주세요.',
      baseDate: input.baseDate,
      resultDate: '',
      resultWeekday: '',
      calendarSpanDays: 0,
      skippedWeekends: 0,
      skippedHolidays: [],
      unsupportedYears: [],
    };
  }

  if (!Number.isInteger(input.offsetDays)) {
    return {
      valid: false,
      error: '이동 일수는 정수여야 합니다.',
      baseDate: formatUtcDateString(baseMs),
      resultDate: '',
      resultWeekday: '',
      calendarSpanDays: 0,
      skippedWeekends: 0,
      skippedHolidays: [],
      unsupportedYears: [],
    };
  }

  if (Math.abs(input.offsetDays) > MAX_OFFSET_BUSINESS_DAYS) {
    return {
      valid: false,
      error: `이동 일수는 ±${MAX_OFFSET_BUSINESS_DAYS.toLocaleString('ko-KR')}일 이내여야 합니다.`,
      baseDate: formatUtcDateString(baseMs),
      resultDate: '',
      resultWeekday: '',
      calendarSpanDays: 0,
      skippedWeekends: 0,
      skippedHolidays: [],
      unsupportedYears: [],
    };
  }

  const normalizedBase = formatUtcDateString(baseMs);

  if (input.unit === 'calendar') {
    const resultMs = baseMs + input.offsetDays * MS_PER_DAY;
    return {
      valid: true,
      error: null,
      baseDate: normalizedBase,
      resultDate: formatUtcDateString(resultMs),
      resultWeekday: getKoreanWeekdayLabel(resultMs),
      calendarSpanDays: input.offsetDays,
      skippedWeekends: 0,
      skippedHolidays: [],
      unsupportedYears: [],
    };
  }

  if (input.offsetDays === 0) {
    return {
      valid: true,
      error: null,
      baseDate: normalizedBase,
      resultDate: normalizedBase,
      resultWeekday: getKoreanWeekdayLabel(baseMs),
      calendarSpanDays: 0,
      skippedWeekends: 0,
      skippedHolidays: [],
      unsupportedYears: [],
    };
  }

  const customSet = normalizeCustomDates(input.customExcludeDates);
  const checkYearSupported =
    input.holidayLookup?.isYearSupported ?? isHolidayYearSupported;
  const lookupHoliday = input.holidayLookup?.findHoliday ?? findKoreanHoliday;
  const direction = input.offsetDays > 0 ? 1 : -1;
  const targetCount = Math.abs(input.offsetDays);

  let countedBusinessDays = 0;
  let skippedWeekends = 0;
  const skippedHolidays: ExcludedDayDetail[] = [];
  const unsupportedYearSet = new Set<number>();

  let currentMs = baseMs;
  let guard = 0;

  while (countedBusinessDays < targetCount && guard < 25_000) {
    guard += 1;
    currentMs += direction * MS_PER_DAY;

    const dateObj = new Date(currentMs);
    const year = dateObj.getUTCFullYear();
    const dayOfWeek = dateObj.getUTCDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const dateStr = formatUtcDateString(currentMs);
    const weekdayLabel = WEEKDAY_LABELS[dayOfWeek];

    if (input.excludePublicHolidays && !checkYearSupported(year)) {
      unsupportedYearSet.add(year);
    }

    if (input.excludeWeekends && isWeekend) {
      skippedWeekends += 1;
      continue;
    }

    const publicHoliday = input.excludePublicHolidays
      ? lookupHoliday(dateStr)
      : undefined;
    if (publicHoliday) {
      skippedHolidays.push({
        date: dateStr,
        weekdayLabel,
        name: publicHoliday.name,
        kind: 'public',
        category: publicHoliday.category,
        isWeekend,
      });
      continue;
    }

    if (customSet.has(dateStr)) {
      skippedHolidays.push({
        date: dateStr,
        weekdayLabel,
        name: '사용자 지정 휴무일',
        kind: 'custom',
        isWeekend,
      });
      continue;
    }

    countedBusinessDays += 1;
  }

  const calendarSpanDays = Math.round((currentMs - baseMs) / MS_PER_DAY);

  return {
    valid: true,
    error: null,
    baseDate: normalizedBase,
    resultDate: formatUtcDateString(currentMs),
    resultWeekday: getKoreanWeekdayLabel(currentMs),
    calendarSpanDays,
    skippedWeekends,
    skippedHolidays,
    unsupportedYears: Array.from(unsupportedYearSet).sort((a, b) => a - b),
  };
}
