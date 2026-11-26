import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthProvider } from '../../../entities/auth';
import { VersionBadge } from './VersionBadge';

describe('VersionBadge Component', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('모든 서버가 정상일 때 대표 버전 텍스트와 online 상태 점이 노출되어야 한다', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/version')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            name: url.includes('/api/v1') ? 'my-space-backend' : 'my-space-frontend',
            version: '0.0.1',
            gitBranch: 'main',
            gitCommit: '586e4d3',
            buildTime: '2026-10-04T08:02:37Z',
            env: 'production',
          }),
        });
      }
      return Promise.reject(new Error('Unknown url'));
    });

    render(<VersionBadge />);

    // 초기 혹은 완료 후 v0.0.1 표시 확인
    await waitFor(() => {
      expect(screen.getByText('v0.0.1')).toBeTruthy();
    });

    const chip = screen.getByRole('button', { name: /시스템 버전 확인/ });
    expect(chip.className).toContain('status-online');
  });

  it('백엔드 서버 응답 실패 시 헤더 칩에 "error"와 error 상태가 노출되어야 한다', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/version') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            name: 'my-space-frontend',
            version: '0.0.1',
            gitBranch: 'main',
            gitCommit: '586e4d3',
          }),
        });
      }
      // 백엔드는 502 에러
      return Promise.resolve({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
      });
    });

    render(<VersionBadge />);

    await waitFor(() => {
      expect(screen.getByText('error')).toBeTruthy();
    });

    const chip = screen.getByRole('button', { name: /시스템 버전 확인/ });
    expect(chip.className).toContain('status-error');
  });

  it('칩 클릭 시 상세 드롭다운 팝오버가 열리고 닫기 버튼으로 닫혀야 한다', async () => {
    global.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          name: 'my-space-frontend',
          version: '0.0.1',
          gitBranch: 'feat/version',
          gitCommit: 'abc1234',
        }),
      }),
    );

    render(<VersionBadge />);

    await waitFor(() => {
      expect(screen.getByText('v0.0.1')).toBeTruthy();
    });

    const chip = screen.getByRole('button', { name: /시스템 버전 확인/ });
    fireEvent.click(chip);

    // 팝오버 다이얼로그 열림
    const dialog = screen.getByRole('dialog', { name: '시스템 버전 및 서버 상태' });
    expect(dialog).toBeTruthy();
    expect(screen.getByText('System Version & Health')).toBeTruthy();
    expect(screen.getAllByText('feat/version').length).toBeGreaterThanOrEqual(1);

    // 닫기 버튼 클릭
    const closeBtn = screen.getByRole('button', { name: '팝오버 닫기' });
    fireEvent.click(closeBtn);

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('팝오버에 Backend API Service와 AI Service가 모두 렌더링되어야 한다', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/version') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            name: 'my-space-frontend',
            version: '0.1.0',
          }),
        });
      }
      if (url === '/api/v1/ai/version') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            version: '0.1.0',
            gitSha: '0ea8c59',
          }),
        });
      }
      if (url === '/api/v1/version') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            version: '0.1.0',
            gitSha: '586e4d3',
          }),
        });
      }
      return Promise.reject(new Error('Unknown url'));
    });

    render(<VersionBadge />);

    await waitFor(() => {
      expect(screen.getByText('v0.1.0')).toBeTruthy();
    });

    const chip = screen.getByRole('button', { name: /시스템 버전 확인/ });
    fireEvent.click(chip);

    expect(screen.getByText('Backend API Service')).toBeTruthy();
    expect(screen.getByText('AI Service')).toBeTruthy();
    expect(screen.getByText('/api/v1/ai/version')).toBeTruthy();
  });

  it('GUEST 세션에서는 OWNER 전용 백엔드 /version 엔드포인트를 호출하지 않아야 한다', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        name: 'my-space-frontend',
        version: '0.2.0',
      }),
    });
    global.fetch = fetchMock;

    render(
      <AuthProvider
        initialUser={{
          username: 'demo',
          displayName: '체험 사용자',
          role: 'GUEST',
        }}
        initialLoading={false}
        enableSessionSync={false}
      >
        <VersionBadge />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('v0.2.0')).toBeTruthy();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/version', expect.anything());

    fireEvent.click(screen.getByRole('button', { name: /시스템 버전 확인/ }));
    expect(
      screen.getByText(
        '백엔드 서비스 버전 정보는 OWNER 로그인 후 확인할 수 있습니다.',
      ),
    ).toBeTruthy();
  });
});
