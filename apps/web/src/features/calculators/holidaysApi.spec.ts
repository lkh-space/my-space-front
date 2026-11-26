import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../shared/api';
import {
  clearHolidaysCache,
  createHolidayLookup,
  fetchKoreanHolidays,
  inferHolidayCategory,
} from './holidaysApi';

describe('holidaysApi', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    clearHolidaysCache();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    clearHolidaysCache();
  });

  it('GET /api/v1/holidays?year=YYYY 응답을 정규화하고 연도별로 캐싱해야 한다', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        year: 2026,
        countryCode: 'KR',
        items: [
          { date: '2026-03-01', name: '삼일절' },
          { date: '2026-03-02', name: '대체공휴일(삼일절)' },
        ],
        fetchedAt: '2026-11-26T00:00:00Z',
        stale: false,
      }),
    } as unknown as Response);
    global.fetch = fetchMock;

    const first = await fetchKoreanHolidays(2026);
    const second = await fetchKoreanHolidays(2026);

    expect(first).toEqual(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/holidays?year=2026',
      expect.objectContaining({
        method: 'GET',
        credentials: 'same-origin',
      }),
    );

    await fetchKoreanHolidays(2026, { forceRefresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('연도 범위(1900~9999) 밖이거나 503 ERR_HOLIDAY_UNAVAILABLE 응답 시 예외를 전파해야 한다', async () => {
    await expect(fetchKoreanHolidays(1899)).rejects.toThrow(
      '1900~9999년',
    );

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
      headers: new Headers({
        'content-type': 'application/problem+json',
        'retry-after': '30',
      }),
      json: async () => ({
        status: 503,
        code: 'ERR_HOLIDAY_UNAVAILABLE',
        detail: '공휴일 원격 공급자를 사용할 수 없습니다.',
      }),
    } as unknown as Response);

    try {
      await fetchKoreanHolidays(2030);
      expect.unreachable('ApiError가 발생해야 합니다');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiError = err as ApiError;
      expect(apiError.code).toBe('ERR_HOLIDAY_UNAVAILABLE');
      expect(apiError.statusCode).toBe(503);
      expect(apiError.retryAfterSeconds).toBe(30);
    }
  });

  it('createHolidayLookup은 서버 응답 공휴일과 카테고리 추론 및 내장 폴백을 지원해야 한다', () => {
    expect(inferHolidayCategory('대체공휴일(삼일절)')).toBe('substitute');
    expect(inferHolidayCategory('임시공휴일')).toBe('temporary');
    expect(inferHolidayCategory('개천절')).toBe('statutory');

    const lookup = createHolidayLookup(
      {
        2030: {
          year: 2030,
          countryCode: 'KR',
          items: [{ date: '2030-01-01', name: '신정' }],
          fetchedAt: '2026-11-26T00:00:00Z',
          stale: true,
        },
      },
      true,
    );

    expect(lookup.isYearSupported(2030)).toBe(true);
    expect(lookup.findHoliday('2030-01-01')).toEqual({
      date: '2030-01-01',
      name: '신정',
      category: 'statutory',
    });
    expect(lookup.isYearSupported(2026)).toBe(true);
    expect(lookup.findHoliday('2026-03-02')?.name).toBe('대체공휴일(삼일절)');
  });
});
