import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from 'vitest';
import {
  render,
  screen,
  fireEvent,
  act,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider, CurrentUser } from '../../entities/auth';
import { guestSandboxStore } from '../../entities/sandbox';
import { setAppLanguage } from '../../shared/i18n';
import DashboardPage from './DashboardPage';
import { HOME_REVALIDATE_INTERVAL_MS } from './components/HomeSummarySection';

const ownerUser: CurrentUser = {
  username: 'owner-bob',
  displayName: 'Bob',
  role: 'OWNER',
};

const guestUser: CurrentUser = {
  username: 'guest',
  displayName: 'Guest Reviewer',
  role: 'GUEST',
};

function makeJsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    headers: {
      get: (key: string) =>
        key.toLowerCase() === 'content-type'
          ? status >= 400
            ? 'application/problem+json'
            : 'application/json'
          : null,
    },
    json: async () => payload,
  } as unknown as Response;
}

function renderDashboard(user: CurrentUser | null) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider initialUser={user} initialLoading={false}>
        <DashboardPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('SCR-001 홈 대시보드 실데이터 브리핑 위젯 (DashboardPage)', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    await setAppLanguage('ko');
    guestSandboxStore.setGuestMode(false);
    guestSandboxStore.resetToInitialSeed();
  });

  afterEach(() => {
    vi.useRealTimers();
    global.fetch = originalFetch;
    guestSandboxStore.setGuestMode(false);
    guestSandboxStore.resetToInitialSeed();
    vi.restoreAllMocks();
  });

  it('OWNER 모드에서 카드별 부분 오류 격리 및 sections 쿼리를 이용한 개별 카드 재시도를 수행한다', async () => {
    const partialRetryCalls: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.includes('sections=unreadPriorityFeedCount')) {
        partialRetryCalls.push(url);
        return makeJsonResponse({
          unreadPriorityFeedCount: { status: 'SUCCESS', data: 4 },
          updatedAt: '2026-11-22T10:05:00.000Z',
        });
      }

      if (url.startsWith('/api/v1/home/summary')) {
        return makeJsonResponse({
          upcomingSchedules: {
            status: 'SUCCESS',
            data: [
              {
                id: 'sch-1',
                definition: {
                  scheduleType: 'EXPIRATION',
                  title: 'SSL 인증서 만료',
                  category: '인프라',
                  baseDate: '2026-12-01',
                  daysBefore: [7],
                  isActive: true,
                },
                targetDate: '2026-12-01',
                daysDifference: 9,
                status: 'DUE_SOON',
                version: 1,
              },
            ],
          },
          overdueSchedules: { status: 'SUCCESS', data: [] },
          monthlyTotalKrw: { status: 'SUCCESS', data: 29900 },
          unreadPriorityFeedCount: {
            status: 'ERROR',
            error: {
              status: 503,
              code: 'ERR_COMMON_INTERNAL_SERVER',
              detail: '피드 집계 서비스가 일시적으로 지연되고 있습니다.',
            },
          },
          recentDocuments: {
            status: 'SUCCESS',
            data: [
              {
                id: 'doc-1',
                folderId: null,
                title: '홈랩 네트워크 토폴로지',
                tags: ['infra'],
                currentVersion: 3,
                updatedAt: '2026-11-22T09:00:00.000Z',
              },
            ],
          },
          unreadNotifications: { status: 'SUCCESS', data: [] },
          updatedAt: '2026-11-22T10:00:00.000Z',
        });
      }

      return makeJsonResponse({});
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderDashboard(ownerUser);

    // 정상 카드는 모두 렌더링되고 실패한 관심 피드 카드만 독립 에러 뷰 노출
    expect(await screen.findByText('홈랩 네트워크 토폴로지')).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: /홈랩 네트워크 토폴로지/ })
        .getAttribute('href'),
    ).toBe('/spaces/notes/doc-1');
    expect(screen.getByText('29,900원')).toBeTruthy();
    expect(screen.getByText('SSL 인증서 만료')).toBeTruthy();
    expect(screen.getByText('관심 피드 수 조회 실패')).toBeTruthy();

    // 해당 카드만 부분 재조회 후 기존 정상 카드도 계속 유지됨을 검증
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('4건')).toBeTruthy();
    expect(screen.getByText('홈랩 네트워크 토폴로지')).toBeTruthy();
    expect(screen.getByText('29,900원')).toBeTruthy();
    expect(screen.getByText('SSL 인증서 만료')).toBeTruthy();
    expect(partialRetryCalls).toHaveLength(1);
  });

  it('OWNER 서버 연결 불가(500/네트워크 장애) 시에도 빠른 도구 실행 2×2 및 로컬 유틸리티는 정상 활성 유지된다', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('홈랩 서버 연결 시간 초과')) as unknown as typeof fetch;

    renderDashboard(ownerUser);

    expect(
      await screen.findByText('홈랩 백엔드 서버에 연결할 수 없습니다'),
    ).toBeTruthy();
    expect(screen.queryByText(/홈랜드/)).toBeNull();

    const pdfTile = screen.getByRole('link', { name: /PDF 도구/ });
    expect(pdfTile.getAttribute('href')).toBe('/tools/documents/pdf/merge');
    expect(screen.getByRole('link', { name: /이미지 압축/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Cron 생성기/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /급여 계산기/ })).toBeTruthy();
  });

  it('GUEST 모드에서는 /api/v1/home/summary를 호출하지 않고 GuestSandboxStore 기반 브리핑을 표시한다', async () => {
    guestSandboxStore.setGuestMode(true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/samples/home')) {
        return makeJsonResponse({ status: 404 }, 404);
      }
      throw new Error(`예상치 못한 개인 홈 API 호출: ${url}`);
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderDashboard(guestUser);

    expect(await screen.findByText('체험 샌드박스 데이터')).toBeTruthy();
    expect(
      screen.getByText('my-space 체험 워크스페이스 안내'),
    ).toBeTruthy();
    expect(screen.getByText('9,900원')).toBeTruthy();

    const homeCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/api/v1/home/summary'),
    );
    expect(homeCalls).toHaveLength(0);
  });

  it('OWNER 활성 탭에서는 5분 주기로 스켈레톤 없이 사일런트 백그라운드 재검증을 수행한다', async () => {
    vi.useFakeTimers();

    const makeOwnerSummary = (title: string, updatedAt: string) => ({
      upcomingSchedules: { status: 'SUCCESS', data: [] },
      overdueSchedules: { status: 'SUCCESS', data: [] },
      monthlyTotalKrw: { status: 'SUCCESS', data: 12000 },
      unreadPriorityFeedCount: { status: 'SUCCESS', data: 2 },
      recentDocuments: {
        status: 'SUCCESS',
        data: [
          {
            id: 'doc-1',
            folderId: null,
            title,
            tags: ['infra'],
            currentVersion: 1,
            updatedAt,
          },
        ],
      },
      unreadNotifications: { status: 'SUCCESS', data: [] },
      updatedAt,
    });

    let callCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/home/summary')) {
        callCount += 1;
        return makeJsonResponse(
          callCount === 1
            ? makeOwnerSummary('초기 노트', '2026-11-26T10:00:00.000Z')
            : makeOwnerSummary('5분 후 갱신된 노트', '2026-11-26T10:05:00.000Z'),
        );
      }
      return makeJsonResponse({});
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderDashboard(ownerUser);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText('초기 노트')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(HOME_REVALIDATE_INTERVAL_MS);
    });

    expect(
      screen.queryByRole('status', { name: '홈 브리핑 불러오는 중' }),
    ).toBeNull();
    expect(screen.getByText('5분 후 갱신된 노트')).toBeTruthy();

    const homeCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/api/v1/home/summary'),
    );
    expect(homeCalls).toHaveLength(2);
  });

  it('비활성 탭(hidden) 및 GUEST 모드에서는 5분 주기 백그라운드 재검증을 실행하지 않는다', async () => {
    vi.useFakeTimers();

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/home/summary')) {
        return makeJsonResponse({
          upcomingSchedules: { status: 'SUCCESS', data: [] },
          overdueSchedules: { status: 'SUCCESS', data: [] },
          monthlyTotalKrw: { status: 'SUCCESS', data: 12000 },
          unreadPriorityFeedCount: { status: 'SUCCESS', data: 0 },
          recentDocuments: { status: 'SUCCESS', data: [] },
          unreadNotifications: { status: 'SUCCESS', data: [] },
          updatedAt: '2026-11-26T10:00:00.000Z',
        });
      }
      if (url.startsWith('/api/v1/samples/home')) {
        return makeJsonResponse({ status: 404 }, 404);
      }
      return makeJsonResponse({});
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const originalDescriptor = Object.getOwnPropertyDescriptor(
      document,
      'visibilityState',
    );
    const { unmount } = renderDashboard(ownerUser);

    try {
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'hidden',
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(HOME_REVALIDATE_INTERVAL_MS);
      });

      const ownerHomeCalls = fetchMock.mock.calls.filter(([url]) =>
        String(url).includes('/api/v1/home/summary'),
      );
      expect(ownerHomeCalls).toHaveLength(1);
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(document, 'visibilityState', originalDescriptor);
      } else {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value: 'visible',
        });
      }
      unmount();
    }

    guestSandboxStore.setGuestMode(true);
    renderDashboard(guestUser);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(HOME_REVALIDATE_INTERVAL_MS);
    });

    const allHomeSummaryCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/api/v1/home/summary'),
    );
    const sampleHomeCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/api/v1/samples/home'),
    );
    expect(allHomeSummaryCalls).toHaveLength(1);
    expect(sampleHomeCalls).toHaveLength(1);
  });
});
