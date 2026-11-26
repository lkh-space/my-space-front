import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../../shared/ui';
import { clearHolidaysCache } from '../../../features/calculators';
import { DutchpayToolPage } from './DutchpayToolPage';
import { SalaryToolPage } from './SalaryToolPage';
import { LoanToolPage } from './LoanToolPage';
import { UnitPriceToolPage } from './UnitPriceToolPage';
import { DateBusinessToolPage } from './DateBusinessToolPage';

function renderPage(ui: React.ReactElement, initialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>{ui}</ToastProvider>
    </MemoryRouter>,
  );
}

describe('Calculator Tools Pages (SCR-062 ~ SCR-066)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    clearHolidaysCache();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    clearHolidaysCache();
    cleanup();
  });

  it('DutchpayToolPage는 최소 송금 정산 플랜을 표시하고 정산서 복사를 지원해야 한다', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    renderPage(<DutchpayToolPage />);

    expect(
      screen.getByRole('heading', { name: '더치페이 계산기' }),
    ).toBeTruthy();
    expect(screen.getByText('최소 송금 정산 플랜')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '정산서 복사' }));

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
    expect(writeTextMock.mock.calls[0]?.[0]).toContain('[더치페이 정산 내역]');
  });

  it('SalaryToolPage는 2026년 기본 요율·산식 출처 카드를 표시하고 2025년 전환을 지원해야 한다', () => {
    renderPage(<SalaryToolPage />, '/tools/calculator/salary?year=2026');

    expect(
      screen.getByRole('heading', { name: '급여·실수령액 계산기' }),
    ).toBeTruthy();
    expect(screen.getByText('적용 요율 및 산식 출처')).toBeTruthy();
    expect(screen.getByText(/근로자 4.75%/)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: '2025년 기준' }));
    expect(screen.getByText(/근로자 4.5%/)).toBeTruthy();
  });

  it('LoanToolPage는 대출/예적금 모드 전환과 거치기간 초과 오류 경고를 표시해야 한다', () => {
    renderPage(<LoanToolPage />, '/tools/calculator/loan?type=loan');

    expect(
      screen.getByRole('heading', { name: '대출·예적금 계산기' }),
    ).toBeTruthy();
    expect(screen.getByText('상환 요약 및 월별 스케줄')).toBeTruthy();

    const graceInput = screen.getByLabelText('거치 기간 (이자만 납부)');
    fireEvent.change(graceInput, { target: { value: '40' } });
    expect(
      screen.getByText('거치 기간은 총 대출 기간보다 짧아야 합니다.'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: '예·적금 만기 계산' }));
    expect(screen.getByText('예상 만기 수령 내역')).toBeTruthy();
  });

  it('UnitPriceToolPage는 상품 추가 폼으로 행을 추가하고 혼합 단위 시 경고를 표시해야 한다', () => {
    renderPage(<UnitPriceToolPage />);

    expect(
      screen.getByRole('heading', { name: '단가 비교 계산기' }),
    ).toBeTruthy();

    // 무게(g) 단위 상품을 추가해 부피(ml/L)와 혼합
    fireEvent.change(screen.getByLabelText('상품명'), {
      target: { value: '원두 1kg' },
    });
    fireEvent.change(screen.getByLabelText('판매 가격'), {
      target: { value: '18000' },
    });
    fireEvent.change(screen.getByLabelText('단위 용량'), {
      target: { value: '1000' },
    });
    fireEvent.change(screen.getByLabelText('단위'), {
      target: { value: 'g' },
    });
    fireEvent.click(screen.getByRole('button', { name: '+ 상품 추가' }));

    expect(screen.getByText('혼합 단위 안내')).toBeTruthy();
    expect(screen.getByText(/무게 \(100g당\)/)).toBeTruthy();
  });

  it('DateBusinessToolPage는 서버 공휴일 API로 2026년 및 2030년 공휴일을 조회하고 반영해야 한다', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('year=2026')) {
        return Promise.resolve({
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
      }
      if (url.includes('year=2030')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            year: 2030,
            countryCode: 'KR',
            items: [{ date: '2030-01-01', name: '신정' }],
            fetchedAt: '2026-11-26T00:00:00Z',
            stale: true,
          }),
        } as unknown as Response);
      }
      return Promise.reject(new Error('Unexpected URL'));
    });

    renderPage(
      <DateBusinessToolPage />,
      '/tools/calculator/date?tab=workdays',
    );

    expect(
      screen.getByRole('heading', { name: '날짜·D-day 계산기' }),
    ).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText('대체공휴일(삼일절)')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('시작일'), {
      target: { value: '2030-01-01' },
    });
    fireEvent.change(screen.getByLabelText('종료일'), {
      target: { value: '2030-01-05' },
    });

    await waitFor(() => {
      expect(screen.getByText('신정')).toBeTruthy();
      expect(screen.getByText('공휴일 캐시 기준 계산 안내')).toBeTruthy();
    });
    expect(screen.getByText('캐시 기준')).toBeTruthy();
  });

  it('DateBusinessToolPage는 503 ERR_HOLIDAY_UNAVAILABLE 응답 시 정확한 영업일 결과를 보류하고 재시도를 제공해야 한다', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
        headers: new Headers({
          'content-type': 'application/problem+json',
          'retry-after': '20',
        }),
        json: async () => ({
          status: 503,
          code: 'ERR_HOLIDAY_UNAVAILABLE',
          detail: '한국천문연구원 공휴일 API가 일시 중단되었습니다.',
        }),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          year: 2026,
          countryCode: 'KR',
          items: [
            { date: '2026-03-01', name: '삼일절' },
            { date: '2026-03-02', name: '대체공휴일(삼일절)' },
          ],
          fetchedAt: '2026-11-26T00:05:00Z',
          stale: false,
        }),
      } as unknown as Response);
    global.fetch = fetchMock;

    renderPage(
      <DateBusinessToolPage />,
      '/tools/calculator/date?tab=workdays',
    );

    await waitFor(() => {
      expect(
        screen.getByText(
          '공휴일 데이터를 불러올 수 없어 정확한 영업일 계산을 보류했습니다',
        ),
      ).toBeTruthy();
    });
    expect(screen.queryByText('실 영업일 수')).toBeNull();
    expect(screen.getByText(/20초 후 다시 시도해 주세요/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '다시 조회' }));

    await waitFor(() => {
      expect(screen.getByText('실 영업일 수')).toBeTruthy();
      expect(screen.getByText('대체공휴일(삼일절)')).toBeTruthy();
    });
  });
});
