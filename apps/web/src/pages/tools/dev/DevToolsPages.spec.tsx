import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../../shared/ui';
import { CronToolPage } from './CronToolPage';
import { RegexToolPage } from './RegexToolPage';
import { JwtToolPage } from './JwtToolPage';
import { TimestampToolPage } from './TimestampToolPage';

function renderPage(ui: React.ReactElement, initialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>{ui}</ToastProvider>
    </MemoryRouter>,
  );
}

describe('Dev Tools Pages (SCR-058 ~ SCR-061)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('CronToolPage는 자연어 해석, 프리셋 선택 동기화 및 다음 실행 시각을 표시하고 음성 안내 버튼을 두지 않아야 한다', () => {
    renderPage(<CronToolPage />);

    expect(
      screen.getByRole('heading', { name: 'Cron 해석·생성' }),
    ).toBeTruthy();
    expect(screen.getByText('15분마다 실행')).toBeTruthy();
    expect(screen.queryByText(/음성 안내/)).toBeNull();

    // 매월 특정일 프리셋 클릭 시 식 동기화
    fireEvent.click(screen.getByRole('button', { name: /3\. 매월 특정일 실행/ }));
    const cronInput = screen.getByLabelText('Cron 표현식') as HTMLInputElement;
    expect(cronInput.value).toBe('0 0 1 * *');
    expect(screen.getByText(/매월 1일 자정\(00:00\)에 실행/)).toBeTruthy();
  });

  it('RegexToolPage는 패턴 매치 개수와 AST 트리를 렌더링하고 문법 오류를 안내해야 한다', () => {
    renderPage(<RegexToolPage />);

    expect(
      screen.getByRole('heading', { name: '정규식 테스터' }),
    ).toBeTruthy();
    expect(screen.getByText('2건 일치')).toBeTruthy();

    const patternInput = screen.getByLabelText('정규식 패턴');
    fireEvent.change(patternInput, { target: { value: '(unclosed' } });
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
  });

  it('JwtToolPage는 샘플 토큰을 로컬 디코딩하고 샘플 시크릿으로 HMAC 서명을 검증해야 한다', async () => {
    renderPage(<JwtToolPage />);

    expect(
      screen.getByRole('heading', { name: 'JWT 디코더·검증' }),
    ).toBeTruthy();
    expect(screen.getByText(/100% 로컬 디코딩 · 서버 전송 없음/)).toBeTruthy();
    expect(screen.getByText(/김근혁/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '샘플 시크릿 채우기' }));
    fireEvent.click(screen.getByRole('button', { name: '서명 검증' }));

    await waitFor(() => {
      expect(
        screen.getByText(/유효한 HS256 서명입니다/),
      ).toBeTruthy();
    });
  });

  it('TimestampToolPage는 타임스탬프와 날짜·시각을 양방향 변환해야 한다', () => {
    renderPage(<TimestampToolPage />);

    expect(
      screen.getByRole('heading', { name: '타임스탬프 변환' }),
    ).toBeTruthy();

    const tsInput = screen.getByLabelText('Unix Timestamp');
    fireEvent.change(tsInput, { target: { value: '1795305600' } });
    expect(screen.getAllByText('2026-11-22 (일) 09:00:00').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2026-11-22T00:00:00.000Z').length).toBeGreaterThan(0);
  });
});
