import { getJson } from '../../shared/api';
import type { HolidayLookup } from './dateBusinessDaysEngine';
import {
  findKoreanHoliday,
  isHolidayYearSupported,
  type HolidayEntry,
} from './koreanHolidays';

export const MIN_HOLIDAY_YEAR = 1900;
export const MAX_HOLIDAY_YEAR = 9999;

export interface HolidayApiItem {
  date: string;
  name: string;
}

export interface HolidaysApiResponse {
  year: number;
  countryCode: string;
  items: HolidayApiItem[];
  fetchedAt: string;
  stale: boolean;
}

const holidayYearCache = new Map<number, HolidaysApiResponse>();

/**
 * 테스트 및 수동 초기화용 공휴일 캐시 비우기
 */
export function clearHolidaysCache(): void {
  holidayYearCache.clear();
}

export function isValidHolidayApiYear(year: number): boolean {
  return (
    Number.isInteger(year) &&
    year >= MIN_HOLIDAY_YEAR &&
    year <= MAX_HOLIDAY_YEAR
  );
}

/**
 * 공휴일 명칭을 기반으로 UI 배지 구분(법정/대체/임시)을 추론합니다.
 */
export function inferHolidayCategory(name: string): HolidayEntry['category'] {
  if (name.includes('대체')) {
    return 'substitute';
  }
  if (name.includes('임시') || name.includes('선거')) {
    return 'temporary';
  }
  return 'statutory';
}

function normalizeHolidaysResponse(
  year: number,
  raw: unknown,
): HolidaysApiResponse {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: HolidayApiItem[] = rawItems
    .filter(
      (entry): entry is Record<string, unknown> =>
        Boolean(entry) && typeof entry === 'object',
    )
    .map((entry) => ({
      date: typeof entry.date === 'string' ? entry.date : '',
      name: typeof entry.name === 'string' ? entry.name : '',
    }))
    .filter((entry) => Boolean(entry.date) && Boolean(entry.name));

  return {
    year: typeof obj.year === 'number' ? obj.year : year,
    countryCode: typeof obj.countryCode === 'string' ? obj.countryCode : 'KR',
    items,
    fetchedAt: typeof obj.fetchedAt === 'string' ? obj.fetchedAt : '',
    stale: Boolean(obj.stale),
  };
}

/**
 * 백엔드 한국 공휴일 캐시 API(`GET /api/v1/holidays?year=YYYY`)를 조회합니다.
 * - GUEST/OWNER 모두 허용됩니다.
 * - 연도(1900~9999)별로 메모리에 캐시하며, `forceRefresh` 시 서버 재조회를 수행합니다.
 */
export async function fetchKoreanHolidays(
  year: number,
  options: { signal?: AbortSignal; forceRefresh?: boolean } = {},
): Promise<HolidaysApiResponse> {
  if (!isValidHolidayApiYear(year)) {
    throw new Error(
      `조회 가능한 연도는 ${MIN_HOLIDAY_YEAR}~${MAX_HOLIDAY_YEAR}년입니다.`,
    );
  }

  if (!options.forceRefresh) {
    const cached = holidayYearCache.get(year);
    if (cached) {
      return cached;
    }
  }

  const raw = await getJson<unknown>(`/api/v1/holidays?year=${year}`, {
    cache: options.forceRefresh ? 'no-store' : 'default',
    signal: options.signal,
  });
  const normalized = normalizeHolidaysResponse(year, raw);
  holidayYearCache.set(year, normalized);
  return normalized;
}

/**
 * 연도별 서버 공휴일 응답 맵을 영업일 계산 엔진용 `HolidayLookup`으로 변환합니다.
 */
export function createHolidayLookup(
  byYear: Record<number, HolidaysApiResponse>,
  fallbackToBuiltIn = false,
): HolidayLookup {
  const yearEntryMaps = new Map<number, Map<string, HolidayEntry>>();

  for (const [yearKey, response] of Object.entries(byYear)) {
    const yearNum = Number(yearKey);
    const map = new Map<string, HolidayEntry>();
    for (const item of response.items) {
      map.set(item.date, {
        date: item.date,
        name: item.name,
        category: inferHolidayCategory(item.name),
      });
    }
    yearEntryMaps.set(yearNum, map);
  }

  return {
    isYearSupported: (year: number) =>
      yearEntryMaps.has(year) ||
      (fallbackToBuiltIn && isHolidayYearSupported(year)),
    findHoliday: (dateStr: string) => {
      const yearNum = Number.parseInt(dateStr.slice(0, 4), 10);
      const serverMap = yearEntryMaps.get(yearNum);
      if (serverMap) {
        return serverMap.get(dateStr);
      }
      if (fallbackToBuiltIn && isHolidayYearSupported(yearNum)) {
        return findKoreanHoliday(dateStr);
      }
      return undefined;
    },
  };
}
