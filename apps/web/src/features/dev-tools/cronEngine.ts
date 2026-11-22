/**
 * 브라우저 로컬 Cron 표현식 토크나이저·파서·자연어 해석·생성 엔진 (PRD-005 FN-016, SCR-058)
 */

export type CronFieldName =
  | 'second'
  | 'minute'
  | 'hour'
  | 'dayOfMonth'
  | 'month'
  | 'dayOfWeek';

export interface CronFieldSpec {
  name: CronFieldName;
  labelKo: string;
  min: number;
  max: number;
  raw: string;
  isWildcard: boolean;
  values: Set<number>;
}

export interface ParsedCronResult {
  valid: boolean;
  expression: string;
  fieldCount: 5 | 6 | number;
  hasSeconds: boolean;
  fields: CronFieldSpec[];
  descriptionKo: string;
  errorMessage?: string;
  errorFieldIndex?: number;
}

export type CronPresetType =
  | 'interval-minutes'
  | 'hourly-minute'
  | 'monthly-day'
  | 'custom';

export interface CronPresetInput {
  preset: CronPresetType;
  intervalMinutes?: number;
  hourlyMinute?: number;
  monthlyDay?: number;
  monthlyHour?: number;
  monthlyMinute?: number;
  customFields?: {
    minute: string;
    hour: string;
    dayOfMonth: string;
    month: string;
    dayOfWeek: string;
  };
}

export interface ScheduledRun {
  iso: string;
  formatted: string;
  timestampMs: number;
}

const MONTH_ALIASES: Record<string, number> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
};

const WEEKDAY_ALIASES: Record<string, number> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

const WEEKDAY_KO: Record<number, string> = {
  0: '일',
  1: '월',
  2: '화',
  3: '수',
  4: '목',
  5: '금',
  6: '토',
};

const MAX_DAYS_PER_MONTH = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

interface FieldMeta {
  name: CronFieldName;
  labelKo: string;
  min: number;
  max: number;
  aliases?: Record<string, number>;
  normalizeSunday?: boolean;
}

const FIVE_FIELD_META: FieldMeta[] = [
  { name: 'minute', labelKo: '분', min: 0, max: 59 },
  { name: 'hour', labelKo: '시', min: 0, max: 23 },
  { name: 'dayOfMonth', labelKo: '일', min: 1, max: 31 },
  { name: 'month', labelKo: '월', min: 1, max: 12, aliases: MONTH_ALIASES },
  {
    name: 'dayOfWeek',
    labelKo: '요일',
    min: 0,
    max: 7,
    aliases: WEEKDAY_ALIASES,
    normalizeSunday: true,
  },
];

const SIX_FIELD_META: FieldMeta[] = [
  { name: 'second', labelKo: '초', min: 0, max: 59 },
  ...FIVE_FIELD_META,
];

function parseAtomNumber(
  token: string,
  meta: FieldMeta,
): { ok: true; value: number } | { ok: false; error: string } {
  const upper = token.toUpperCase();
  if (meta.aliases && upper in meta.aliases) {
    return { ok: true, value: meta.aliases[upper] };
  }
  if (!/^\d+$/.test(token)) {
    return {
      ok: false,
      error: `${meta.labelKo} 필드의 '${token}' 토큰을 해석할 수 없습니다.`,
    };
  }
  const num = Number.parseInt(token, 10);
  if (num < meta.min || num > meta.max) {
    return {
      ok: false,
      error: `${meta.labelKo} 필드의 값 ${num}이(가) 허용 범위(${meta.min}~${meta.max})를 벗어났습니다.`,
    };
  }
  return { ok: true, value: num };
}

function normalizeValue(val: number, meta: FieldMeta): number {
  if (meta.normalizeSunday && val === 7) {
    return 0;
  }
  return val;
}

function parseField(
  raw: string,
  meta: FieldMeta,
): { ok: true; spec: CronFieldSpec } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: `${meta.labelKo} 필드가 비어 있습니다.` };
  }

  const values = new Set<number>();
  const parts = trimmed.split(',');

  for (const part of parts) {
    if (!part) {
      return {
        ok: false,
        error: `${meta.labelKo} 필드에 잘못된 쉼표(,) 구분자가 있습니다.`,
      };
    }

    const slashSegments = part.split('/');
    if (slashSegments.length > 2) {
      return {
        ok: false,
        error: `${meta.labelKo} 필드의 간격 문법('/')이 올바르지 않습니다.`,
      };
    }

    const rangeExpr = slashSegments[0];
    const stepStr = slashSegments[1];
    let step = 1;

    if (stepStr !== undefined) {
      if (!/^\d+$/.test(stepStr)) {
        return {
          ok: false,
          error: `${meta.labelKo} 필드의 간격 값 '${stepStr}'은(는) 양의 정수여야 합니다.`,
        };
      }
      step = Number.parseInt(stepStr, 10);
      if (step <= 0) {
        return {
          ok: false,
          error: `${meta.labelKo} 필드의 간격 값은 1 이상이어야 합니다.`,
        };
      }
    }

    let rangeStart = meta.min;
    let rangeEnd = meta.normalizeSunday ? 6 : meta.max;

    if (rangeExpr === '*') {
      // keep full range
    } else if (rangeExpr.includes('-')) {
      const dashSegments = rangeExpr.split('-');
      if (dashSegments.length !== 2 || !dashSegments[0] || !dashSegments[1]) {
        return {
          ok: false,
          error: `${meta.labelKo} 필드의 범위 문법 '${rangeExpr}'이 올바르지 않습니다.`,
        };
      }
      const startParsed = parseAtomNumber(dashSegments[0], meta);
      if (!startParsed.ok) return startParsed;
      const endParsed = parseAtomNumber(dashSegments[1], meta);
      if (!endParsed.ok) return endParsed;

      if (startParsed.value > endParsed.value) {
        return {
          ok: false,
          error: `${meta.labelKo} 필드의 시작 값(${startParsed.value})이 끝 값(${endParsed.value})보다 클 수 없습니다.`,
        };
      }
      rangeStart = startParsed.value;
      rangeEnd = endParsed.value;
    } else {
      const singleParsed = parseAtomNumber(rangeExpr, meta);
      if (!singleParsed.ok) return singleParsed;
      rangeStart = singleParsed.value;
      rangeEnd = stepStr !== undefined ? (meta.normalizeSunday ? 6 : meta.max) : singleParsed.value;
    }

    for (let current = rangeStart; current <= rangeEnd; current += step) {
      values.add(normalizeValue(current, meta));
    }
  }

  return {
    ok: true,
    spec: {
      name: meta.name,
      labelKo: meta.labelKo,
      min: meta.min,
      max: meta.max,
      raw: trimmed,
      isWildcard: trimmed === '*',
      values,
    },
  };
}

function formatHourMinuteKo(hour: number, minute: number, second?: number): string {
  const period = hour < 12 ? '오전' : '오후';
  const hour12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  const minText = `${minute}분`;
  const secText = second !== undefined && second !== 0 ? ` ${second}초` : '';
  if (hour === 0 && minute === 0 && (second === undefined || second === 0)) {
    return '자정(00:00)';
  }
  return `${period} ${hour12}시 ${minText}${secText}`;
}

function describeNumberList(values: number[], suffix: string): string {
  return values.map((v) => `${v}${suffix}`).join(', ');
}

function buildDescriptionKo(fields: CronFieldSpec[], hasSeconds: boolean): string {
  const getField = (name: CronFieldName) => fields.find((f) => f.name === name);
  const secF = hasSeconds ? getField('second') : undefined;
  const minF = getField('minute');
  const hourF = getField('hour');
  const domF = getField('dayOfMonth');
  const monthF = getField('month');
  const dowF = getField('dayOfWeek');

  if (!minF || !hourF || !domF || !monthF || !dowF) {
    return '';
  }

  const parts: string[] = [];

  // 월
  if (!monthF.isWildcard) {
    const months = Array.from(monthF.values).sort((a, b) => a - b);
    parts.push(`매년 ${describeNumberList(months, '월')}`);
  }

  // 요일 / 일
  if (!domF.isWildcard && !dowF.isWildcard) {
    const days = Array.from(domF.values).sort((a, b) => a - b);
    const dows = Array.from(dowF.values)
      .sort((a, b) => a - b)
      .map((d) => `${WEEKDAY_KO[d]}요일`);
    parts.push(
      `매월 ${describeNumberList(days, '일')} 또는 매주 ${dows.join(', ')}`,
    );
  } else if (!domF.isWildcard) {
    const days = Array.from(domF.values).sort((a, b) => a - b);
    parts.push(`${monthF.isWildcard ? '매월 ' : ''}${describeNumberList(days, '일')}`);
  } else if (!dowF.isWildcard) {
    const dows = Array.from(dowF.values).sort((a, b) => a - b);
    if (dows.length === 5 && dows.join(',') === '1,2,3,4,5') {
      parts.push('매주 월요일부터 금요일');
    } else if (dows.length === 2 && dows.join(',') === '0,6') {
      parts.push('매주 토요일과 일요일');
    } else {
      parts.push(`매주 ${dows.map((d) => `${WEEKDAY_KO[d]}요일`).join(', ')}`);
    }
  } else if (monthF.isWildcard && hourF.values.size < 24) {
    parts.push('매일');
  }

  // 시 / 분 / 초
  const sortedHours = Array.from(hourF.values).sort((a, b) => a - b);
  const sortedMins = Array.from(minF.values).sort((a, b) => a - b);
  const sortedSecs = secF
    ? Array.from(secF.values).sort((a, b) => a - b)
    : [0];

  if (
    sortedHours.length === 1 &&
    sortedMins.length === 1 &&
    sortedSecs.length === 1
  ) {
    parts.push(
      `${formatHourMinuteKo(
        sortedHours[0],
        sortedMins[0],
        hasSeconds ? sortedSecs[0] : undefined,
      )}에 실행`,
    );
  } else if (hourF.raw.startsWith('*/')) {
    const step = hourF.raw.slice(2);
    parts.push(
      `${step}시간마다 ${sortedMins.length === 1 ? `${sortedMins[0]}분에 ` : ''}실행`,
    );
  } else if (hourF.isWildcard && minF.raw.startsWith('*/')) {
    const step = minF.raw.slice(2);
    parts.push(`${step}분마다 실행`);
  } else if (hourF.isWildcard && sortedMins.length === 1) {
    parts.push(`매시간 ${sortedMins[0]}분에 실행`);
  } else if (hourF.isWildcard && minF.isWildcard) {
    if (secF && secF.raw.startsWith('*/')) {
      parts.push(`${secF.raw.slice(2)}초마다 실행`);
    } else {
      parts.push(hasSeconds ? '매초 실행' : '매분 실행');
    }
  } else {
    const hourText = hourF.isWildcard
      ? '매시'
      : `${describeNumberList(sortedHours, '시')}`;
    const minText = minF.isWildcard
      ? '매분'
      : `${describeNumberList(sortedMins, '분')}`;
    parts.push(`${hourText} ${minText} 실행`);
  }

  return parts.join(' ').trim();
}

/**
 * Cron 표현식을 파싱·검증하고 한국어 자연어 설명을 생성합니다.
 */
export function parseCronExpression(expr: string): ParsedCronResult {
  const normalized = expr.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return {
      valid: false,
      expression: expr,
      fieldCount: 0,
      hasSeconds: false,
      fields: [],
      descriptionKo: '',
      errorMessage: 'Cron 표현식을 입력해주세요 (5개 또는 6개 필드 필요).',
      errorFieldIndex: 0,
    };
  }

  const tokens = normalized.split(' ');
  if (tokens.length !== 5 && tokens.length !== 6) {
    return {
      valid: false,
      expression: normalized,
      fieldCount: tokens.length,
      hasSeconds: tokens.length === 6,
      fields: [],
      descriptionKo: '',
      errorMessage: `유효하지 않은 Cron 식입니다 (5개 또는 6개 필드 필요, 현재 ${tokens.length}개).`,
      errorFieldIndex: Math.min(tokens.length, 5),
    };
  }

  const hasSeconds = tokens.length === 6;
  const metas = hasSeconds ? SIX_FIELD_META : FIVE_FIELD_META;
  const parsedFields: CronFieldSpec[] = [];

  for (let i = 0; i < metas.length; i += 1) {
    const res = parseField(tokens[i], metas[i]);
    if (!res.ok) {
      return {
        valid: false,
        expression: normalized,
        fieldCount: tokens.length,
        hasSeconds,
        fields: parsedFields,
        descriptionKo: '',
        errorMessage: res.error,
        errorFieldIndex: i,
      };
    }
    parsedFields.push(res.spec);
  }

  // 정적 불가능 날짜 조합 검사 (예: 2월 31일, 4월 31일 등)
  const domField = parsedFields.find((f) => f.name === 'dayOfMonth');
  const monthField = parsedFields.find((f) => f.name === 'month');
  const dowField = parsedFields.find((f) => f.name === 'dayOfWeek');
  const domIndex = parsedFields.findIndex((f) => f.name === 'dayOfMonth');

  if (
    domField &&
    monthField &&
    dowField &&
    !domField.isWildcard &&
    dowField.isWildcard
  ) {
    let hasPossibleDate = false;
    for (const month of monthField.values) {
      const maxDay = MAX_DAYS_PER_MONTH[month] ?? 31;
      for (const day of domField.values) {
        if (day <= maxDay) {
          hasPossibleDate = true;
          break;
        }
      }
      if (hasPossibleDate) break;
    }

    if (!hasPossibleDate) {
      return {
        valid: false,
        expression: normalized,
        fieldCount: tokens.length,
        hasSeconds,
        fields: parsedFields,
        descriptionKo: '',
        errorMessage:
          '선택한 월에 존재하지 않는 날짜(일)입니다. 달력 일수를 확인해주세요.',
        errorFieldIndex: domIndex,
      };
    }
  }

  return {
    valid: true,
    expression: normalized,
    fieldCount: hasSeconds ? 6 : 5,
    hasSeconds,
    fields: parsedFields,
    descriptionKo: buildDescriptionKo(parsedFields, hasSeconds),
  };
}

interface WallClockParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
}

function getTzParts(ms: number, timeZone: string): WallClockParts {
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
  const partMap: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') {
      partMap[part.type] = part.value;
    }
  }
  const weekdayUpper = (partMap.weekday || 'SUN').slice(0, 3).toUpperCase();
  return {
    year: Number.parseInt(partMap.year, 10),
    month: Number.parseInt(partMap.month, 10),
    day: Number.parseInt(partMap.day, 10),
    hour: Number.parseInt(partMap.hour, 10) % 24,
    minute: Number.parseInt(partMap.minute, 10),
    second: Number.parseInt(partMap.second, 10),
    weekday: WEEKDAY_ALIASES[weekdayUpper] ?? 0,
  };
}

function wallClockToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): number {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const firstPass = getTzParts(utcGuess, timeZone);
  const firstTzAsUtc = Date.UTC(
    firstPass.year,
    firstPass.month - 1,
    firstPass.day,
    firstPass.hour,
    firstPass.minute,
    firstPass.second,
  );
  const adjusted = utcGuess - (firstTzAsUtc - utcGuess);
  const secondPass = getTzParts(adjusted, timeZone);
  const secondTzAsUtc = Date.UTC(
    secondPass.year,
    secondPass.month - 1,
    secondPass.day,
    secondPass.hour,
    secondPass.minute,
    secondPass.second,
  );
  return adjusted - (secondTzAsUtc - utcGuess);
}

function formatScheduledRun(ms: number, timeZone: string): string {
  const parts = getTzParts(ms, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  const dayKo = WEEKDAY_KO[parts.weekday] ?? '일';
  const tzLabel = timeZone === 'Asia/Seoul' ? 'KST' : timeZone;
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)} (${dayKo}) ${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)} ${tzLabel}`;
}

/**
 * 지정된 타임존 기준으로 다음 N회 실행 예정 시각 목록을 계산합니다.
 */
export function getNextCronRuns(
  parsed: ParsedCronResult,
  count = 5,
  timeZone = 'Asia/Seoul',
  fromDate = new Date(),
): ScheduledRun[] {
  if (!parsed.valid || count <= 0) {
    return [];
  }

  const secF = parsed.fields.find((f) => f.name === 'second');
  const minF = parsed.fields.find((f) => f.name === 'minute');
  const hourF = parsed.fields.find((f) => f.name === 'hour');
  const domF = parsed.fields.find((f) => f.name === 'dayOfMonth');
  const monthF = parsed.fields.find((f) => f.name === 'month');
  const dowF = parsed.fields.find((f) => f.name === 'dayOfWeek');

  if (!minF || !hourF || !domF || !monthF || !dowF) {
    return [];
  }

  const runs: ScheduledRun[] = [];
  const stepMs = parsed.hasSeconds ? 1000 : 60_000;
  let cursorMs =
    Math.floor(fromDate.getTime() / stepMs) * stepMs + stepMs;

  const maxIterations = 600_000;
  const maxYear = fromDate.getUTCFullYear() + 8;

  for (let iter = 0; iter < maxIterations && runs.length < count; iter += 1) {
    const current = getTzParts(cursorMs, timeZone);
    if (current.year > maxYear) {
      break;
    }

    if (!monthF.values.has(current.month)) {
      const nextMonth = current.month === 12 ? 1 : current.month + 1;
      const nextYear = current.month === 12 ? current.year + 1 : current.year;
      cursorMs = wallClockToUtcMs(nextYear, nextMonth, 1, 0, 0, 0, timeZone);
      continue;
    }

    const domMatches = domF.values.has(current.day);
    const dowMatches = dowF.values.has(current.weekday);
    const dayMatches =
      !domF.isWildcard && !dowF.isWildcard
        ? domMatches || dowMatches
        : domMatches && dowMatches;

    if (!dayMatches) {
      cursorMs = wallClockToUtcMs(
        current.year,
        current.month,
        current.day + 1,
        0,
        0,
        0,
        timeZone,
      );
      continue;
    }

    if (!hourF.values.has(current.hour)) {
      cursorMs = wallClockToUtcMs(
        current.year,
        current.month,
        current.day,
        current.hour + 1,
        0,
        0,
        timeZone,
      );
      continue;
    }

    if (!minF.values.has(current.minute)) {
      cursorMs = wallClockToUtcMs(
        current.year,
        current.month,
        current.day,
        current.hour,
        current.minute + 1,
        0,
        timeZone,
      );
      continue;
    }

    if (secF && !secF.values.has(current.second)) {
      cursorMs += 1000;
      continue;
    }

    runs.push({
      iso: new Date(cursorMs).toISOString(),
      formatted: formatScheduledRun(cursorMs, timeZone),
      timestampMs: cursorMs,
    });

    cursorMs += stepMs;
  }

  return runs;
}

/**
 * 4종 빌더 프리셋 입력으로부터 표준 5필드 Cron 표현식을 생성합니다.
 */
export function buildCronFromPreset(input: CronPresetInput): string {
  switch (input.preset) {
    case 'interval-minutes': {
      const interval = Math.max(1, Math.min(59, input.intervalMinutes ?? 15));
      return interval === 1 ? '* * * * *' : `*/${interval} * * * *`;
    }
    case 'hourly-minute': {
      const minute = Math.max(0, Math.min(59, input.hourlyMinute ?? 30));
      return `${minute} * * * *`;
    }
    case 'monthly-day': {
      const day = Math.max(1, Math.min(31, input.monthlyDay ?? 1));
      const hour = Math.max(0, Math.min(23, input.monthlyHour ?? 0));
      const minute = Math.max(0, Math.min(59, input.monthlyMinute ?? 0));
      return `${minute} ${hour} ${day} * *`;
    }
    case 'custom': {
      const custom = input.customFields;
      if (!custom) return '0 9 * * 1-5';
      return `${custom.minute || '*'} ${custom.hour || '*'} ${custom.dayOfMonth || '*'} ${custom.month || '*'} ${custom.dayOfWeek || '*'}`;
    }
  }
}
