/**
 * 브라우저 로컬 Unix Timestamp ↔ 타임존 날짜·시각 양방향 변환 엔진 (PRD-005 FN-019, SCR-061)
 */

export type TimestampUnitMode = 'auto' | 'seconds' | 'milliseconds';

export interface TimezoneOption {
  id: string;
  labelKo: string;
}

export const SUPPORTED_TIMEZONES: TimezoneOption[] = [
  { id: 'Asia/Seoul', labelKo: 'Asia/Seoul (KST, UTC+9)' },
  { id: 'UTC', labelKo: 'UTC (협정 세계시)' },
  { id: 'America/New_York', labelKo: 'America/New_York (ET)' },
  { id: 'Europe/London', labelKo: 'Europe/London (GMT/BST)' },
  { id: 'Asia/Tokyo', labelKo: 'Asia/Tokyo (JST, UTC+9)' },
];

export interface TimestampToDateResult {
  valid: boolean;
  errorMessage?: string;
  detectedUnit?: 'seconds' | 'milliseconds';
  unixSeconds?: number;
  unixMilliseconds?: number;
  isoUtc?: string;
  formattedKst?: string;
  formattedTargetTz?: string;
  relativeKo?: string;
}

export interface DateToTimestampResult {
  valid: boolean;
  errorMessage?: string;
  unixSeconds?: number;
  unixMilliseconds?: number;
  isoUtc?: string;
}

const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;
const WEEKDAY_INDEX: Record<string, number> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

function getWallClockInTimezone(ms: number, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  const weekdayIdx =
    WEEKDAY_INDEX[(map.weekday || 'SUN').slice(0, 3).toUpperCase()] ?? 0;
  return {
    year: Number.parseInt(map.year, 10),
    month: Number.parseInt(map.month, 10),
    day: Number.parseInt(map.day, 10),
    hour: Number.parseInt(map.hour, 10) % 24,
    minute: Number.parseInt(map.minute, 10),
    second: Number.parseInt(map.second, 10),
    weekdayIdx,
  };
}

export function formatTimestampInTimezone(
  ms: number,
  timeZone: string,
): string {
  const p = getWallClockInTimezone(ms, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  const dayKo = WEEKDAY_KO[p.weekdayIdx] ?? '일';
  return `${p.year}-${pad(p.month)}-${pad(p.day)} (${dayKo}) ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}

/**
 * 10자리 이하 초 / 11자리 초과 밀리초 단위를 자동 판별합니다.
 */
export function detectTimestampUnit(raw: string): 'seconds' | 'milliseconds' {
  const digits = raw.trim().replace(/^-/, '');
  return digits.length >= 12 ? 'milliseconds' : 'seconds';
}

/**
 * 기준 시각 대비 한국어 상대 시간 문자열을 계산합니다.
 */
export function formatRelativeTimeKo(
  targetMs: number,
  nowMs = Date.now(),
): string {
  const diffSec = Math.round((nowMs - targetMs) / 1000);
  if (Math.abs(diffSec) < 5) {
    return '방금 전';
  }
  const isPast = diffSec > 0;
  const abs = Math.abs(diffSec);
  const suffix = isPast ? '전' : '후';

  if (abs < 60) return `${abs}초 ${suffix}`;
  const mins = Math.floor(abs / 60);
  if (mins < 60) return `${mins}분 ${suffix}`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}시간 ${suffix}`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}일 ${suffix}`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}개월 ${suffix}`;
  const years = Math.floor(days / 365);
  return `${years}년 ${suffix}`;
}

/**
 * Unix 타임스탬프 숫자를 KST/UTC/선택 타임존 및 ISO 8601로 변환합니다.
 */
export function convertTimestampToDates(
  raw: string,
  unitMode: TimestampUnitMode,
  timeZone: string,
  nowMs = Date.now(),
): TimestampToDateResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      errorMessage: '유효한 타임스탬프 숫자를 입력해주세요.',
    };
  }

  if (!/^-?\d+$/.test(trimmed)) {
    return {
      valid: false,
      errorMessage: '타임스탬프는 정수 숫자만 입력할 수 있습니다.',
    };
  }

  const num = Number(trimmed);
  if (!Number.isSafeInteger(num)) {
    return {
      valid: false,
      errorMessage: '표현 가능한 정수 범위를 초과한 타임스탬프입니다.',
    };
  }

  const detectedUnit =
    unitMode === 'auto' ? detectTimestampUnit(trimmed) : unitMode;
  const ms = detectedUnit === 'seconds' ? num * 1000 : num;

  // JavaScript Date 유효 범위 (+- 8.64e15 ms) 및 합리적 연도(1900~2200) 검증
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) {
    return {
      valid: false,
      errorMessage: 'Date 표현 범위를 벗어난 타임스탬프입니다.',
    };
  }

  const dateObj = new Date(ms);
  if (Number.isNaN(dateObj.getTime())) {
    return {
      valid: false,
      errorMessage: '날짜 객체로 변환할 수 없는 타임스탬프입니다.',
    };
  }

  return {
    valid: true,
    detectedUnit,
    unixSeconds: Math.floor(ms / 1000),
    unixMilliseconds: ms,
    isoUtc: dateObj.toISOString(),
    formattedKst: formatTimestampInTimezone(ms, 'Asia/Seoul'),
    formattedTargetTz: formatTimestampInTimezone(ms, timeZone),
    relativeKo: formatRelativeTimeKo(ms, nowMs),
  };
}

/**
 * 날짜·시각 문자열(YYYY-MM-DD HH:mm:ss 또는 YYYY-MM-DDTHH:mm)을 선택 타임존 기준으로 Unix 타임스탬프로 변환합니다.
 */
export function convertDateTimeToTimestamp(
  dateTimeInput: string,
  timeZone: string,
): DateToTimestampResult {
  const trimmed = dateTimeInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      errorMessage: '날짜와 시각을 입력해주세요 (예: 2026-11-22 15:30:00).',
    };
  }

  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      trimmed,
    );
  if (!match) {
    return {
      valid: false,
      errorMessage:
        '올바른 날짜 형식을 입력해주세요 (YYYY-MM-DD HH:mm:ss 또는 YYYY-MM-DDTHH:mm).',
    };
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const hour = match[4] ? Number.parseInt(match[4], 10) : 0;
  const minute = match[5] ? Number.parseInt(match[5], 10) : 0;
  const second = match[6] ? Number.parseInt(match[6], 10) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return {
      valid: false,
      errorMessage: '존재하지 않는 월·일 또는 시·분·초 범위입니다.',
    };
  }

  const utcProbe = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    utcProbe.getUTCFullYear() !== year ||
    utcProbe.getUTCMonth() + 1 !== month ||
    utcProbe.getUTCDate() !== day
  ) {
    return {
      valid: false,
      errorMessage: '달력에 존재하지 않는 날짜입니다.',
    };
  }

  const targetGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const p1 = getWallClockInTimezone(targetGuess, timeZone);
  const tz1AsUtc = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second);
  const adjusted1 = targetGuess - (tz1AsUtc - targetGuess);

  const p2 = getWallClockInTimezone(adjusted1, timeZone);
  const tz2AsUtc = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second);
  const finalMs = adjusted1 - (tz2AsUtc - targetGuess);

  return {
    valid: true,
    unixSeconds: Math.floor(finalMs / 1000),
    unixMilliseconds: finalMs,
    isoUtc: new Date(finalMs).toISOString(),
  };
}
