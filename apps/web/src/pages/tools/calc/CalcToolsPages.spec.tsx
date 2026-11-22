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
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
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

  it('DateBusinessToolPage는 영업일 탭에서 2026 공휴일과 미지원 연도 경고를 표시해야 한다', () => {
    renderPage(
      <DateBusinessToolPage />,
      '/tools/calculator/date?tab=workdays',
    );

    expect(
      screen.getByRole('heading', { name: '날짜·D-day 계산기' }),
    ).toBeTruthy();
    expect(screen.getByText('대체공휴일(삼일절)')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('시작일'), {
      target: { value: '2030-01-01' },
    });
    fireEvent.change(screen.getByLabelText('종료일'), {
      target: { value: '2030-01-05' },
    });
    expect(screen.getByText('공휴일 미지원 연도: 2030')).toBeTruthy();
  });
});
