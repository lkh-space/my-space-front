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
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider, CurrentUser } from '../../entities/auth';
import { guestSandboxStore } from '../../entities/sandbox';
import { ToastProvider } from '../../shared/ui';
import NotificationsPage from './NotificationsPage';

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
        key.toLowerCase() === 'content-type' ? 'application/json' : null,
    },
    json: async () => payload,
  } as unknown as Response;
}

function renderNotificationsPage(
  user: CurrentUser,
  initialEntries: string[] = ['/notifications'],
) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider initialUser={user} initialLoading={false}>
        <ToastProvider>
          <Routes>
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route
              path="/spaces/schedules"
              element={<div>일정 관리 목적지</div>}
            />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('SCR-002 알림함 (NotificationsPage)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    guestSandboxStore.setGuestMode(false);
    guestSandboxStore.resetToInitialSeed();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    guestSandboxStore.setGuestMode(false);
    guestSandboxStore.resetToInitialSeed();
    vi.restoreAllMocks();
  });

  it('OWNER 모드에서 알림 목록·Catch-up 배지·필터·개별 읽음·커서 더 불러오기·모두 읽음을 처리한다', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.startsWith('/api/v1/catchup/audit')) {
        return makeJsonResponse({
          items: [
            {
              id: 'cu-1',
              taskKey: 'schedule_notifications',
              fromAt: '2026-11-21T00:00:00.000Z',
              toAt: '2026-11-22T09:00:00.000Z',
              status: 'COMPLETED',
              processedCount: 2,
            },
          ],
          meta: { currentPage: 1, limit: 3, totalCount: 1, totalPages: 1 },
        });
      }

      if (url.startsWith('/api/v1/notifications/read-all') && method === 'POST') {
        return makeJsonResponse({ count: 1 });
      }

      if (url.includes('/api/v1/notifications/noti-1/read') && method === 'PATCH') {
        return makeJsonResponse({
          id: 'noti-1',
          scheduleItemId: 'sched-1',
          targetDate: '2026-12-01',
          daysBefore: 9,
          title: '도메인 SSL 만료 임박',
          message: '도메인 인증서 만료까지 9일 남았습니다.',
          targetRoute: '/spaces/schedules?tab=expiry',
          isRead: true,
          isCatchup: true,
          createdAt: '2026-11-22T08:00:00.000Z',
        });
      }

      if (url.startsWith('/api/v1/notifications')) {
        if (url.includes('cursor=cur-2')) {
          return makeJsonResponse({
            items: [
              {
                id: 'noti-2',
                scheduleItemId: 'sched-2',
                targetDate: '2026-12-05',
                daysBefore: 3,
                title: '클라우드 서버 결제 예정',
                message: '정기 결제가 곧 진행됩니다.',
                targetRoute: '/spaces/schedules?tab=subscription',
                isRead: false,
                isCatchup: false,
                createdAt: '2026-11-22T07:00:00.000Z',
              },
            ],
            meta: { nextCursor: null, hasMore: false },
          });
        }

        if (url.includes('isRead=false')) {
          return makeJsonResponse({
            items: [
              {
                id: 'noti-1',
                scheduleItemId: 'sched-1',
                targetDate: '2026-12-01',
                daysBefore: 9,
                title: '도메인 SSL 만료 임박',
                message: '도메인 인증서 만료까지 9일 남았습니다.',
                targetRoute: '/spaces/schedules?tab=expiry',
                isRead: false,
                isCatchup: true,
                createdAt: '2026-11-22T08:00:00.000Z',
              },
            ],
            meta: { nextCursor: null, hasMore: false },
          });
        }

        return makeJsonResponse({
          items: [
            {
              id: 'noti-1',
              scheduleItemId: 'sched-1',
              targetDate: '2026-12-01',
              daysBefore: 9,
              title: '도메인 SSL 만료 임박',
              message: '도메인 인증서 만료까지 9일 남았습니다.',
              targetRoute: '/spaces/schedules?tab=expiry',
              isRead: false,
              isCatchup: true,
              createdAt: '2026-11-22T08:00:00.000Z',
            },
          ],
          meta: { nextCursor: 'cur-2', hasMore: true },
        });
      }

      return makeJsonResponse({});
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderNotificationsPage(ownerUser);

    expect(
      await screen.findByText('도메인 SSL 만료 임박'),
    ).toBeTruthy();
    expect(screen.getByText('지연 보정(Catch-up)')).toBeTruthy();
    expect(screen.getByText(/schedule_notifications/)).toBeTruthy();

    // 커서 더 불러오기
    fireEvent.click(screen.getByRole('button', { name: '알림 더 불러오기' }));
    expect(await screen.findByText('클라우드 서버 결제 예정')).toBeTruthy();

    // 단건 읽음 표시
    const readButtons = screen.getAllByRole('button', { name: '읽음 표시' });
    fireEvent.click(readButtons[0]);

    await waitFor(() => {
      const calledPatch = fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url).includes('/api/v1/notifications/noti-1/read') &&
          (init?.method ?? 'GET').toUpperCase() === 'PATCH',
      );
      expect(calledPatch).toBe(true);
    });

    // 모두 읽음
    fireEvent.click(screen.getByRole('button', { name: '모두 읽음' }));
    expect(
      await screen.findByText(/모든 알림\(1건\)을 읽음 처리했습니다/),
    ).toBeTruthy();

    // 안 읽음 탭 전환
    fireEvent.click(screen.getByRole('tab', { name: '안 읽음' }));
    await waitFor(() => {
      const calledFiltered = fetchMock.mock.calls.some(([url]) =>
        String(url).includes('isRead=false'),
      );
      expect(calledFiltered).toBe(true);
    });
  });

  it('OWNER API 오류 시 에러 상태와 재시도 버튼을 노출한다', async () => {
    let failOnce = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/catchup/audit')) {
        return makeJsonResponse({ items: [], meta: { currentPage: 1, limit: 3, totalCount: 0, totalPages: 0 } });
      }
      if (url.startsWith('/api/v1/notifications') && failOnce) {
        failOnce = false;
        return makeJsonResponse(
          {
            status: 500,
            code: 'ERR_COMMON_INTERNAL_SERVER',
            detail: '일시적 데이터베이스 오류',
          },
          500,
        );
      }
      return makeJsonResponse({
        items: [
          {
            id: 'noti-retry',
            scheduleItemId: 'sched-1',
            targetDate: '2026-12-01',
            daysBefore: 5,
            title: '재시도 복구 알림',
            message: '정상 로드되었습니다.',
            targetRoute: '/spaces/schedules',
            isRead: false,
            isCatchup: false,
            createdAt: '2026-11-22T09:00:00.000Z',
          },
        ],
        meta: { nextCursor: null, hasMore: false },
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderNotificationsPage(ownerUser);

    expect(
      await screen.findByText('알림 목록을 불러오지 못했습니다'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('재시도 복구 알림')).toBeTruthy();
  });

  it('GUEST 모드에서는 개인 알림 API를 호출하지 않고 인메모리 샌드박스에서 읽음·모두 읽음을 처리한다', async () => {
    guestSandboxStore.setGuestMode(true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/samples/management')) {
        return makeJsonResponse({
          space: 'management',
          sampleVersion: 'seed-v2',
          data: {
            items: [],
            notifications: [
              {
                id: 'sample-g-1',
                scheduleItemId: 's-1',
                targetDate: '2026-12-01',
                daysBefore: 7,
                title: '체험 샘플 알림 A',
                message: '게스트 메모리 전용 알림입니다.',
                targetRoute: '/spaces/schedules?tab=expiry',
                isRead: false,
                isCatchup: false,
                createdAt: '2026-11-22T09:00:00.000Z',
              },
            ],
          },
        });
      }
      throw new Error(`예상치 못한 개인 API 호출: ${url}`);
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderNotificationsPage(guestUser);

    expect(await screen.findByText('체험 샘플 알림 A')).toBeTruthy();

    // 개인 /api/v1/notifications 나 /api/v1/catchup/audit 은 호출되지 않아야 함
    const forbiddenCalls = fetchMock.mock.calls.filter(([url]) => {
      const s = String(url);
      return (
        s.includes('/api/v1/notifications') || s.includes('/api/v1/catchup')
      );
    });
    expect(forbiddenCalls).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: '읽음 표시' }));
    expect(
      await screen.findByText('체험 데이터가 임시 반영되었습니다. (서버 미저장)'),
    ).toBeTruthy();
    expect(guestSandboxStore.getSnapshot().notifications[0].isRead).toBe(true);
  });
});
