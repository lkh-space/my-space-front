import type {
  BillingCycleUnit,
  ScheduleItem,
  ScheduleStatus,
  ScheduleWrite,
} from './types';

export interface IsoDateParts {
  year: number;
  month: number;
  day: number;
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/**
 * 로컬 캘린더 날짜 기준 오늘 날짜(`YYYY-MM-DD`)를 반환합니다.
 */
export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * `YYYY-MM-DD` 문자열을 파싱하고 실존하는 달력 날짜인지 검증합니다.
 */
export function parseIsoDateParts(iso: string): IsoDateParts | null {
  const match = ISO_DATE_PATTERN.exec(iso.trim());
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) {
    return null;
  }

  const maxDay = getDaysInMonth(year, month);
  if (day > maxDay) {
    return null;
  }

  return { year, month, day };
}

export function formatIsoDateParts(
  year: number,
  month: number,
  day: number,
): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month1Based: number): number {
  switch (month1Based) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

function toUtcEpochMs(parts: IsoDateParts): number {
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

/**
 * 두 ISO 날짜 간 달력 일수 차이(`targetIso - baseIso`)를 타임존 오차 없이 계산합니다.
 */
export function diffCalendarDays(targetIso: string, baseIso: string): number {
  const target = parseIsoDateParts(targetIso);
  const base = parseIsoDateParts(baseIso);
  if (!target || !base) {
    return 0;
  }
  return Math.round((toUtcEpochMs(target) - toUtcEpochMs(base)) / MS_PER_DAY);
}

/**
 * 기준일(`iso`)에 N개월을 더하되, 말일 초과 시 해당 월 말일로 보정합니다.
 */
export function addMonthsToIsoDate(iso: string, months: number): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) {
    return iso;
  }
  const totalMonths = parts.year * 12 + (parts.month - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDay = getDaysInMonth(targetYear, targetMonth);
  const clampedDay = Math.min(parts.day, maxDay);
  return formatIsoDateParts(targetYear, targetMonth, clampedDay);
}

/**
 * FN-006 정기결제 다음 결제일을 계산합니다.
 * - `MONTH`: 원 결제일(`baseDate`의 day)을 보존하며 `interval`개월씩 전진하고, 짧은 달에는 말일로 보정합니다.
 * - `WEEK`: 7 * interval일 단위로 전진합니다.
 * - `YEAR`: 매년(1년 단위) 전진하며 2/29 → 평년 2/28로 보정합니다.
 */
export function computeNextRecurringDate(
  baseDate: string,
  cycleUnit: BillingCycleUnit,
  cycleInterval: number,
  todayIso: string = getTodayIsoDate(),
): { targetDate: string; isMonthEndClamped: boolean } {
  const baseParts = parseIsoDateParts(baseDate);
  const todayParts = parseIsoDateParts(todayIso);
  if (!baseParts || !todayParts) {
    return { targetDate: baseDate, isMonthEndClamped: false };
  }

  const safeInterval = Math.max(1, Math.floor(cycleInterval));

  if (cycleUnit === 'WEEK') {
    const stepMs = safeInterval * 7 * MS_PER_DAY;
    let currentMs = toUtcEpochMs(baseParts);
    const todayMs = toUtcEpochMs(todayParts);
    let safety = 0;
    while (currentMs < todayMs && safety < 2000) {
      currentMs += stepMs;
      safety += 1;
    }
    const d = new Date(currentMs);
    return {
      targetDate: formatIsoDateParts(
        d.getUTCFullYear(),
        d.getUTCMonth() + 1,
        d.getUTCDate(),
      ),
      isMonthEndClamped: false,
    };
  }

  if (cycleUnit === 'YEAR') {
    let year = baseParts.year;
    let candidateDay = Math.min(
      baseParts.day,
      getDaysInMonth(year, baseParts.month),
    );
    let candidate = formatIsoDateParts(year, baseParts.month, candidateDay);
    let safety = 0;
    while (diffCalendarDays(candidate, todayIso) < 0 && safety < 200) {
      year += safeInterval;
      candidateDay = Math.min(
        baseParts.day,
        getDaysInMonth(year, baseParts.month),
      );
      candidate = formatIsoDateParts(year, baseParts.month, candidateDay);
      safety += 1;
    }
    return {
      targetDate: candidate,
      isMonthEndClamped: candidateDay !== baseParts.day,
    };
  }

  // MONTH: 원 결제일 보존 + 말일 보정 (예: 1/31 -> 2/28 -> 3/31 복원)
  const originalDay = baseParts.day;
  let step = 0;
  let candidate = formatIsoDateParts(
    baseParts.year,
    baseParts.month,
    originalDay,
  );
  let clamped = false;

  while (diffCalendarDays(candidate, todayIso) < 0 && step < 1200) {
    step += safeInterval;
    const totalMonths = baseParts.year * 12 + (baseParts.month - 1) + step;
    const year = Math.floor(totalMonths / 12);
    const month = (totalMonths % 12) + 1;
    const maxDay = getDaysInMonth(year, month);
    const day = Math.min(originalDay, maxDay);
    clamped = day !== originalDay;
    candidate = formatIsoDateParts(year, month, day);
  }

  return {
    targetDate: candidate,
    isMonthEndClamped: clamped,
  };
}

/**
 * 주기에 따른 월 환산 금액(KRW)을 계산합니다 (`FN-006`).
 */
export function calculateMonthlyEquivalentKrw(
  amountKrw: number,
  cycleUnit: BillingCycleUnit,
  cycleInterval: number,
): number {
  const safeAmount = Math.max(0, amountKrw);
  const safeInterval = Math.max(1, Math.floor(cycleInterval));

  switch (cycleUnit) {
    case 'MONTH':
      return Math.round(safeAmount / safeInterval);
    case 'YEAR':
      return Math.round(safeAmount / (12 * safeInterval));
    case 'WEEK':
      return Math.round((safeAmount * 52) / (12 * safeInterval));
  }
}

/**
 * 활성 상태(`isActive === true`)인 정기 결제의 월 환산 총합을 계산합니다.
 */
export function calculateActiveMonthlyTotalKrw(items: ScheduleItem[]): number {
  return items.reduce((sum, item) => {
    const def = item.definition;
    if (def.scheduleType !== 'RECURRING_PAYMENT' || !def.isActive) {
      return sum;
    }
    return (
      sum +
      calculateMonthlyEquivalentKrw(
        def.amountKrw,
        def.cycleUnit,
        def.cycleInterval,
      )
    );
  }, 0);
}

/**
 * FN-008 D-day 다음 도래일 계산 (매년 반복 시 윤년 2/29 → 평년 2/28 보정 포함).
 */
export function computeSingleDateOccurrence(
  baseDate: string,
  annualRepeat: boolean,
  todayIso: string = getTodayIsoDate(),
): { targetDate: string; isLeapYearAdjusted: boolean } {
  const baseParts = parseIsoDateParts(baseDate);
  const todayParts = parseIsoDateParts(todayIso);
  if (!baseParts || !todayParts) {
    return { targetDate: baseDate, isLeapYearAdjusted: false };
  }

  if (!annualRepeat) {
    return { targetDate: baseDate, isLeapYearAdjusted: false };
  }

  let year = Math.max(baseParts.year, todayParts.year);
  let maxDay = getDaysInMonth(year, baseParts.month);
  let day = Math.min(baseParts.day, maxDay);
  let candidate = formatIsoDateParts(year, baseParts.month, day);

  if (diffCalendarDays(candidate, todayIso) < 0) {
    year += 1;
    maxDay = getDaysInMonth(year, baseParts.month);
    day = Math.min(baseParts.day, maxDay);
    candidate = formatIsoDateParts(year, baseParts.month, day);
  }

  return {
    targetDate: candidate,
    isLeapYearAdjusted: day !== baseParts.day,
  };
}

/**
 * 일정 정의(`ScheduleWrite`)로부터 targetDate, daysDifference, status 및 달력 보정 여부를 계산합니다.
 */
export function computeScheduleDerivedState(
  definition: ScheduleWrite,
  todayIso: string = getTodayIsoDate(),
): {
  targetDate: string;
  daysDifference: number;
  status: ScheduleStatus;
  isMonthEndClamped: boolean;
  isLeapYearAdjusted: boolean;
} {
  let targetDate = definition.baseDate;
  let isMonthEndClamped = false;
  let isLeapYearAdjusted = false;

  if (definition.scheduleType === 'RECURRING_PAYMENT') {
    const recurring = computeNextRecurringDate(
      definition.baseDate,
      definition.cycleUnit,
      definition.cycleInterval,
      todayIso,
    );
    targetDate = recurring.targetDate;
    isMonthEndClamped = recurring.isMonthEndClamped;
  } else if (definition.scheduleType === 'SINGLE_DATE') {
    const single = computeSingleDateOccurrence(
      definition.baseDate,
      definition.annualRepeat,
      todayIso,
    );
    targetDate = single.targetDate;
    isLeapYearAdjusted = single.isLeapYearAdjusted;
  }

  const daysDifference = diffCalendarDays(targetDate, todayIso);

  let status: ScheduleStatus;
  if (!definition.isActive) {
    status = 'PAUSED';
  } else if (daysDifference < 0) {
    status =
      definition.scheduleType === 'EXPIRATION' ? 'EXPIRED' : 'ELAPSED';
  } else if (daysDifference === 0) {
    status = 'DUE';
  } else if (daysDifference <= 14) {
    status = 'DUE_SOON';
  } else {
    status = 'ACTIVE';
  }

  return {
    targetDate,
    daysDifference,
    status,
    isMonthEndClamped,
    isLeapYearAdjusted,
  };
}

/**
 * FN-007 고정 만료 갱신 시 새 만료일이 현재 만료일 이후인지 검증합니다.
 */
export function validateRenewalDate(
  currentBaseDate: string,
  newDate: string,
): string | null {
  if (!newDate.trim()) {
    return '새 만료일을 입력해 주세요.';
  }
  if (!parseIsoDateParts(newDate)) {
    return '올바른 날짜 형식(YYYY-MM-DD)으로 입력해 주세요.';
  }
  if (
    parseIsoDateParts(currentBaseDate) &&
    diffCalendarDays(newDate, currentBaseDate) <= 0
  ) {
    return `새 만료일은 기존 만료일(${currentBaseDate})보다 이후 날짜여야 합니다.`;
  }
  return null;
}

/**
 * 쉼표로 구분된 사전 알림 일수 문자열(`"30, 7, 1"`)을 중복 없는 내림차순 배열로 파싱합니다.
 */
export function parseDaysBeforeInput(raw: string): {
  values: number[];
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { values: [], error: null };
  }

  const tokens = trimmed
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  const unique = new Set<number>();
  for (const token of tokens) {
    if (!/^\d+$/.test(token)) {
      return {
        values: [],
        error: '사전 알림 일수는 0 이상의 정수를 쉼표(,)로 구분해 입력해 주세요.',
      };
    }
    const parsed = Number(token);
    if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 3650) {
      return {
        values: [],
        error: '사전 알림 일수는 0~3650 범위의 정수만 입력할 수 있습니다.',
      };
    }
    unique.add(parsed);
  }

  return {
    values: Array.from(unique).sort((a, b) => b - a),
    error: null,
  };
}

/**
 * D-day 차이 일수(`daysDifference = targetDate - today`)를 표시 문자열로 포맷합니다.
 */
export function formatDaysDifference(daysDifference: number): string {
  if (!Number.isFinite(daysDifference) || daysDifference === 0) {
    return 'D-Day';
  }
  if (daysDifference > 0) {
    return `D-${Math.trunc(daysDifference)}`;
  }
  return `D+${Math.abs(Math.trunc(daysDifference))}`;
}

export function formatKrw(amountKrw: number): string {
  const safeAmount = Math.max(0, Math.round(amountKrw));
  return `${safeAmount.toLocaleString('ko-KR')}원`;
}

export function formatCycleLabel(
  unit: BillingCycleUnit,
  interval: number,
): string {
  const safeInterval = Math.max(1, Math.floor(interval));
  switch (unit) {
    case 'WEEK':
      return safeInterval === 1 ? '매주' : `${safeInterval}주마다`;
    case 'MONTH':
      return safeInterval === 1 ? '매월' : `${safeInterval}개월마다`;
    case 'YEAR':
      return safeInterval === 1 ? '매년' : `${safeInterval}년마다`;
  }
}
