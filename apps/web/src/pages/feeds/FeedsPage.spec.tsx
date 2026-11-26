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
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider, CurrentUser } from '../../entities/auth';
import { guestSandboxStore } from '../../entities/sandbox';
import { ToastProvider } from '../../shared/ui';
import FeedsPage from './FeedsPage';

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

function renderFeedsPage(
  user: CurrentUser,
  initialEntries: string[] = ['/spaces/feeds'],
) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider initialUser={user} initialLoading={false}>
        <ToastProvider>
          <Routes>
            <Route path="/spaces/feeds/*" element={<FeedsPage />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('SCR-020 피드 리더 (FeedsPage)', () => {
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

  it('OWNER 모드에서 PRIORITY 정렬·원문 추출 실패 안내·snapshotAt 기반 모두 읽음·키워드 규칙 삭제 상태를 처리한다', async () => {
    let rules = [
      {
        id: 'rule-1',
        keyword: 'pwa',
        ruleType: 'INCLUDE',
        weight: 8,
        isActive: true,
      },
    ];
    let readAllBody: Record<string, unknown> | null = null;
    const cursorSnapshotParams: string[] = [];

    const feedItem1 = {
      id: 'fi-1',
      sourceId: 'src-1',
      title: 'PWA 오프라인 서비스 워커 패턴',
      url: 'https://blog.example.com/pwa',
      summary: 'PWA 프리캐시와 Network-Only 분리',
      content: '추출된 아티클 본문 첫 문단입니다.',
      contentStatus: 'EXTRACTED',
      classification: 'PRIORITY',
      score: 8,
      isRead: false,
      isStarred: false,
      collectedAt: '2026-11-22T09:00:00.000Z',
      matchedKeywords: ['pwa'],
    };

    const feedItem2 = {
      id: 'fi-2',
      sourceId: 'src-1',
      title: 'SPA 원문 추출 제한 글',
      url: 'https://blog.example.com/spa-blocked',
      summary: '이 글은 요약문만 제공됩니다.',
      content: null,
      contentStatus: 'FAILED',
      classification: 'NORMAL',
      score: 0,
      isRead: false,
      isStarred: false,
      collectedAt: '2026-11-22T08:00:00.000Z',
      matchedKeywords: [],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.startsWith('/api/v1/feed-sources')) {
        if (method === 'POST') {
          return makeJsonResponse(
            {
              id: 'src-new',
              url: 'https://newblog.example.com/rss.xml',
              title: '신규 기술 블로그',
              status: 'ACTIVE',
              lastSuccessAt: null,
            },
            201,
          );
        }
        return makeJsonResponse({
          items: [
            {
              id: 'src-1',
              url: 'https://blog.example.com/rss.xml',
              title: '엔지니어링 블로그',
              status: 'ACTIVE',
              lastSuccessAt: '2026-11-22T09:00:00.000Z',
            },
          ],
          meta: { currentPage: 1, limit: 100, totalCount: 1, totalPages: 1 },
        });
      }

      if (url.startsWith('/api/v1/feed-filter-rules')) {
        if (method === 'POST') {
          const body = JSON.parse(String(init?.body ?? '{}'));
          const created = { id: 'rule-new', ...body };
          rules = [...rules, created];
          return makeJsonResponse(created, 201);
        }
        if (method === 'DELETE') {
          const id = url.split('/').pop();
          rules = rules.filter((r) => r.id !== id);
          return {
            ok: true,
            status: 204,
            statusText: 'No Content',
            headers: { get: () => null },
          } as unknown as Response;
        }
        return makeJsonResponse({
          items: rules,
          meta: { currentPage: 1, limit: 100, totalCount: rules.length, totalPages: 1 },
        });
      }

      if (url === '/api/v1/feed-items/read-all' && method === 'POST') {
        readAllBody = JSON.parse(String(init?.body ?? '{}'));
        return makeJsonResponse({
          updatedCount: 2,
          snapshotAt: '2026-11-22T09:30:00.000Z',
        });
      }

      if (url === '/api/v1/feed-items/fi-2' && method === 'GET') {
        return makeJsonResponse(feedItem2);
      }

      if (url.endsWith('/read') && method === 'PATCH') {
        return makeJsonResponse({ ...feedItem2, isRead: true });
      }

      if (url.startsWith('/api/v1/feed-items')) {
        if (url.includes('cursor=c-2')) {
          cursorSnapshotParams.push(url);
          return makeJsonResponse({
            items: [feedItem2],
            meta: { nextCursor: null, hasMore: false },
            snapshotAt: '2026-11-22T09:30:00.000Z',
          });
        }

        return makeJsonResponse({
          items: [feedItem1],
          meta: { nextCursor: 'c-2', hasMore: true },
          snapshotAt: '2026-11-22T09:30:00.000Z',
        });
      }

      return makeJsonResponse({});
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderFeedsPage(ownerUser);

    expect(
      await screen.findAllByText('PWA 오프라인 서비스 워커 패턴'),
    ).toBeTruthy();
    expect(screen.getAllByText('관심 우선 (8)').length).toBeGreaterThanOrEqual(1);

    // 커서 더 불러오기 -> 동일한 snapshotAt 전달 검증
    fireEvent.click(screen.getByRole('button', { name: '피드 더 불러오기' }));
    expect(await screen.findByText('SPA 원문 추출 제한 글')).toBeTruthy();
    expect(cursorSnapshotParams[0]).toContain(
      encodeURIComponent('2026-11-22T09:30:00.000Z'),
    );

    // 추출 실패 글 선택 시 안내 + 원문 새 탭 열기 링크 확인
    fireEvent.click(
      screen.getByRole('button', { name: /SPA 원문 추출 제한 글/ }),
    );
    expect(
      await screen.findByText('원문 본문을 직접 추출할 수 없습니다'),
    ).toBeTruthy();
    const externalLink = screen.getByRole('link', {
      name: /원문 사이트 새 탭 열기/,
    });
    expect(externalLink.getAttribute('href')).toBe(
      'https://blog.example.com/spa-blocked',
    );

    // 모두 읽음 클릭 -> 동일한 snapshotAt 전송 및 cursor/limit/isRead 미포함 검증
    fireEvent.click(screen.getByRole('button', { name: '모두 읽음' }));
    await waitFor(() => {
      expect(readAllBody).toEqual({
        snapshotAt: '2026-11-22T09:30:00.000Z',
      });
    });

    // 키워드 필터 설정 팝업 열기 및 규칙 삭제 후 동일 팝업 내 상태 표시 검증
    fireEvent.click(screen.getByRole('button', { name: '키워드 필터 설정' }));
    const filterDialog = await screen.findByRole('dialog');
    fireEvent.click(
      within(filterDialog).getByRole('button', { name: '삭제' }),
    );
    expect(
      await within(filterDialog).findByText(
        "규칙 'pwa'을(를) 삭제하고 피드 분류를 재평가했습니다.",
      ),
    ).toBeTruthy();
    fireEvent.click(
      within(filterDialog).getByRole('button', { name: '저장하고 닫기' }),
    );

    // 구독 출처 관리 팝업 등록
    fireEvent.click(screen.getByRole('button', { name: '구독 출처 관리' }));
    const sourceDialog = await screen.findByRole('dialog');
    fireEvent.change(
      within(sourceDialog).getByLabelText('새 RSS / Atom 피드 URL'),
      { target: { value: 'https://newblog.example.com/rss.xml' } },
    );
    fireEvent.click(
      within(sourceDialog).getByRole('button', { name: '피드 출처 등록' }),
    );
    expect(await within(sourceDialog).findByText('신규 기술 블로그')).toBeTruthy();
  }, 15000);

  it('GUEST 모드에서는 개인 피드 API를 호출하지 않고 EXCLUDE 규칙 추가 시 해당 글을 즉시 숨긴다', async () => {
    guestSandboxStore.setGuestMode(true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/samples/feeds')) {
        return makeJsonResponse({ status: 404 }, 404);
      }
      throw new Error(`예상치 못한 개인 피드 API 호출: ${url}`);
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderFeedsPage(guestUser);

    expect(
      await screen.findByText('ForwardAuth 동일 출처 CSRF 방어 가이드'),
    ).toBeTruthy();

    const forbiddenCalls = fetchMock.mock.calls.filter(([url]) => {
      const s = String(url);
      return (
        s.includes('/api/v1/feed-items') ||
        s.includes('/api/v1/feed-sources') ||
        s.includes('/api/v1/feed-filter-rules')
      );
    });
    expect(forbiddenCalls).toHaveLength(0);

    // 키워드 필터 팝업에서 'csrf' 제외 규칙 추가 -> 해당 글 즉시 숨김
    fireEvent.click(screen.getByRole('button', { name: '키워드 필터 설정' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(
      within(dialog).getByRole('tab', { name: /제외 키워드/ }),
    );
    fireEvent.change(within(dialog).getByLabelText('키워드'), {
      target: { value: 'csrf' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '규칙 추가' }));
    fireEvent.click(
      within(dialog).getByRole('button', { name: '저장하고 닫기' }),
    );

    await waitFor(() => {
      expect(
        screen.queryByText('ForwardAuth 동일 출처 CSRF 방어 가이드'),
      ).toBeNull();
    });

    // 인메모리 모두 읽음 처리 및 체험 토스트·스토어 상태 확인
    fireEvent.click(screen.getByRole('button', { name: '모두 읽음' }));
    const toasts = await screen.findAllByText(
      '체험 데이터가 임시 반영되었습니다. (서버 미저장)',
    );
    expect(toasts.length).toBeGreaterThanOrEqual(1);
    expect(
      guestSandboxStore
        .getSnapshot()
        .feedItems.find((i) => i.id === 'sample-item-1')?.isRead,
    ).toBe(true);
  });
});
