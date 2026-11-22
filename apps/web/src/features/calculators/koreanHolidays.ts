/**
 * @fileoverview 대한민국 연도별 법정 공휴일·대체공휴일 정적 데이터베이스 (2025~2027).
 * 오프라인 환경에서 외부 API 의존 없이 영업일 계산을 지원하며, 미지원 연도 조회 시 경고를 표시하기 위한 메타데이터를 제공합니다.
 */

export interface HolidayEntry {
  date: string;
  name: string;
  category: 'statutory' | 'substitute' | 'temporary';
}

export const SUPPORTED_HOLIDAY_YEARS = [2025, 2026, 2027] as const;
export type SupportedHolidayYear = (typeof SUPPORTED_HOLIDAY_YEARS)[number];

export const KOREAN_HOLIDAYS_BY_YEAR: Record<
  SupportedHolidayYear,
  readonly HolidayEntry[]
> = {
  2025: [
    { date: '2025-01-01', name: '신정', category: 'statutory' },
    { date: '2025-01-27', name: '설날 연휴 (임시공휴일)', category: 'temporary' },
    { date: '2025-01-28', name: '설날 연휴', category: 'statutory' },
    { date: '2025-01-29', name: '설날', category: 'statutory' },
    { date: '2025-01-30', name: '설날 연휴', category: 'statutory' },
    { date: '2025-03-01', name: '삼일절', category: 'statutory' },
    { date: '2025-03-03', name: '대체공휴일(삼일절)', category: 'substitute' },
    { date: '2025-05-05', name: '어린이날·부처님오신날', category: 'statutory' },
    { date: '2025-05-06', name: '대체공휴일(부처님오신날)', category: 'substitute' },
    { date: '2025-06-03', name: '제21대 대통령 선거 (임시공휴일)', category: 'temporary' },
    { date: '2025-06-06', name: '현충일', category: 'statutory' },
    { date: '2025-08-15', name: '광복절', category: 'statutory' },
    { date: '2025-10-03', name: '개천절', category: 'statutory' },
    { date: '2025-10-05', name: '추석 연휴', category: 'statutory' },
    { date: '2025-10-06', name: '추석', category: 'statutory' },
    { date: '2025-10-07', name: '추석 연휴', category: 'statutory' },
    { date: '2025-10-08', name: '대체공휴일(추석)', category: 'substitute' },
    { date: '2025-10-09', name: '한글날', category: 'statutory' },
    { date: '2025-12-25', name: '기독탄신일(성탄절)', category: 'statutory' },
  ],
  2026: [
    { date: '2026-01-01', name: '신정', category: 'statutory' },
    { date: '2026-02-16', name: '설날 연휴', category: 'statutory' },
    { date: '2026-02-17', name: '설날', category: 'statutory' },
    { date: '2026-02-18', name: '설날 연휴', category: 'statutory' },
    { date: '2026-03-01', name: '삼일절', category: 'statutory' },
    { date: '2026-03-02', name: '대체공휴일(삼일절)', category: 'substitute' },
    { date: '2026-05-05', name: '어린이날', category: 'statutory' },
    { date: '2026-05-24', name: '부처님오신날', category: 'statutory' },
    { date: '2026-05-25', name: '대체공휴일(부처님오신날)', category: 'substitute' },
    { date: '2026-06-03', name: '제9회 전국동시지방선거 (임시공휴일)', category: 'temporary' },
    { date: '2026-06-06', name: '현충일', category: 'statutory' },
    { date: '2026-07-17', name: '제헌절', category: 'statutory' },
    { date: '2026-08-15', name: '광복절', category: 'statutory' },
    { date: '2026-08-17', name: '대체공휴일(광복절)', category: 'substitute' },
    { date: '2026-09-24', name: '추석 연휴', category: 'statutory' },
    { date: '2026-09-25', name: '추석', category: 'statutory' },
    { date: '2026-09-26', name: '추석 연휴', category: 'statutory' },
    { date: '2026-10-03', name: '개천절', category: 'statutory' },
    { date: '2026-10-05', name: '대체공휴일(개천절)', category: 'substitute' },
    { date: '2026-10-09', name: '한글날', category: 'statutory' },
    { date: '2026-12-25', name: '기독탄신일(성탄절)', category: 'statutory' },
  ],
  2027: [
    { date: '2027-01-01', name: '신정', category: 'statutory' },
    { date: '2027-02-06', name: '설날 연휴', category: 'statutory' },
    { date: '2027-02-07', name: '설날', category: 'statutory' },
    { date: '2027-02-08', name: '설날 연휴', category: 'statutory' },
    { date: '2027-02-09', name: '대체공휴일(설날)', category: 'substitute' },
    { date: '2027-03-01', name: '삼일절', category: 'statutory' },
    { date: '2027-05-05', name: '어린이날', category: 'statutory' },
    { date: '2027-05-13', name: '부처님오신날', category: 'statutory' },
    { date: '2027-06-06', name: '현충일', category: 'statutory' },
    { date: '2027-07-17', name: '제헌절', category: 'statutory' },
    { date: '2027-08-15', name: '광복절', category: 'statutory' },
    { date: '2027-08-16', name: '대체공휴일(광복절)', category: 'substitute' },
    { date: '2027-09-14', name: '추석 연휴', category: 'statutory' },
    { date: '2027-09-15', name: '추석', category: 'statutory' },
    { date: '2027-09-16', name: '추석 연휴', category: 'statutory' },
    { date: '2027-10-03', name: '개천절', category: 'statutory' },
    { date: '2027-10-04', name: '대체공휴일(개천절)', category: 'substitute' },
    { date: '2027-10-09', name: '한글날', category: 'statutory' },
    { date: '2027-10-11', name: '대체공휴일(한글날)', category: 'substitute' },
    { date: '2027-12-25', name: '기독탄신일(성탄절)', category: 'statutory' },
  ],
};

const HOLIDAY_MAP = new Map<string, HolidayEntry>();
for (const year of SUPPORTED_HOLIDAY_YEARS) {
  for (const entry of KOREAN_HOLIDAYS_BY_YEAR[year]) {
    HOLIDAY_MAP.set(entry.date, entry);
  }
}

export function isHolidayYearSupported(year: number): boolean {
  return (SUPPORTED_HOLIDAY_YEARS as readonly number[]).includes(year);
}

export function findKoreanHoliday(dateStr: string): HolidayEntry | undefined {
  return HOLIDAY_MAP.get(dateStr);
}
