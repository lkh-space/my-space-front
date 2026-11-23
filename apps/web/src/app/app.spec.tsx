import { render, screen, within, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAppLanguage, LOCALE_STORAGE_KEY } from '../shared/i18n';
import App from './app';

const mockLocalUser = {
  username: 'local-admin',
  displayName: 'Local Developer',
  email: 'dev@homelab.local',
  groups: ['admins', 'dev'],
};

const mockGuestUser = {
  username: 'guest',
  displayName: 'Guest Reviewer',
  email: 'guest@homelab.local',
  groups: ['guests'],
};

function renderApp(
  initialEntries: string[] = ['/'],
  initialUser = mockLocalUser,
) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App initialUser={initialUser} />
    </MemoryRouter>,
  );
}

describe('App', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    window.localStorage.clear();
    await setAppLanguage('ko');
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/notifications')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            items: [],
            meta: { nextCursor: null, hasMore: false },
          }),
        } as unknown as Response;
      }
      if (url.startsWith('/api/v1/catchup/audit')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            items: [],
            meta: { currentPage: 1, limit: 3, totalCount: 0, totalPages: 0 },
          }),
        } as unknown as Response;
      }
      if (url.startsWith('/api/v1/schedule-items')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            items: [],
            meta: { currentPage: 1, limit: 20, totalCount: 0, totalPages: 0 },
          }),
        } as unknown as Response;
      }
      if (url.startsWith('/api/v1/management/summary')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ monthlyTotalKrw: 0 }),
        } as unknown as Response;
      }
      if (url.startsWith('/api/v1/home/summary')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            upcomingSchedules: { status: 'SUCCESS', data: [] },
            overdueSchedules: { status: 'SUCCESS', data: [] },
            monthlyTotalKrw: { status: 'SUCCESS', data: 0 },
            unreadPriorityFeedCount: { status: 'SUCCESS', data: 0 },
            recentDocuments: { status: 'SUCCESS', data: [] },
            unreadNotifications: { status: 'SUCCESS', data: [] },
            updatedAt: '2026-11-22T10:00:00.000Z',
          }),
        } as unknown as Response;
      }
      if (url.startsWith('/api/v1/feed-sources')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            items: [],
            meta: { currentPage: 1, limit: 100, totalCount: 0, totalPages: 0 },
          }),
        } as unknown as Response;
      }
      if (url.startsWith('/api/v1/feed-filter-rules')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            items: [],
            meta: { currentPage: 1, limit: 100, totalCount: 0, totalPages: 0 },
          }),
        } as unknown as Response;
      }
      if (url.startsWith('/api/v1/feed-items')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            items: [],
            meta: { nextCursor: null, hasMore: false },
            snapshotAt: '2026-11-22T10:00:00.000Z',
          }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => mockLocalUser,
      } as unknown as Response;
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe('대시보드 루트 (/) 라우팅', () => {
    it('성공적으로 셸 레이아웃 및 대시보드를 렌더링해야 한다', () => {
      const { baseElement } = renderApp(['/']);
      expect(baseElement).toBeTruthy();
    });

    it('사이드바 브랜드명과 워크스페이스 개요 헤딩이 표시되어야 한다', async () => {
      renderApp(['/']);

      const brandElements = screen.getAllByText('my-space');
      expect(brandElements.length).toBeGreaterThanOrEqual(1);

      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '워크스페이스 개요' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );

      expect(screen.getByText('오늘의 브리핑')).toBeTruthy();
      expect(screen.getByText('일정·갱신 현황')).toBeTruthy();
      expect(screen.getByText('AI 워크스페이스 상태')).toBeTruthy();
      expect(screen.getByText('빠른 도구 실행')).toBeTruthy();
    });

    it('모바일 하단 바텀 네비게이션이 v2 5개 탭으로 렌더링되어야 한다', () => {
      renderApp(['/']);

      const bottomNav = screen.getByRole('navigation', {
        name: '모바일 하단 네비게이션',
      });
      expect(bottomNav).toBeTruthy();

      expect(within(bottomNav).getByText('홈')).toBeTruthy();
      expect(within(bottomNav).getByText('노트')).toBeTruthy();
      expect(within(bottomNav).getByText('피드')).toBeTruthy();
      expect(within(bottomNav).getByText('관리')).toBeTruthy();
      expect(within(bottomNav).getByText('도구')).toBeTruthy();
    });
  });

  describe('v2 라우트 스켈레톤 및 레거시 호환 라우팅', () => {
    it('/notifications 접속 시 SCR-002 알림함 페이지(필터 탭·모두 읽음 버튼)를 렌더링해야 한다', async () => {
      renderApp(['/notifications']);

      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '알림함' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      expect(screen.getByRole('tab', { name: '전체' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: '안 읽음' })).toBeTruthy();
      expect(screen.getByRole('button', { name: '모두 읽음' })).toBeTruthy();
    });

    it('/spaces/notes 접속 시 노트 스튜디오(MarkdownDocsPage)를 렌더링해야 한다', async () => {
      renderApp(['/spaces/notes']);

      await waitFor(
        () => {
          expect(screen.getByText('새 문서 작성')).toBeTruthy();
          expect(screen.getByText('Import .md')).toBeTruthy();
        },
        { timeout: 5000 },
      );
    });

    it('/spaces/feeds SCR-020 피드 리더 및 /spaces/schedules SCR-030 일정·구독 관리 페이지를 렌더링해야 한다', async () => {
      const { unmount } = renderApp(['/spaces/feeds']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '피드 리더' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      expect(
        screen.getByRole('button', { name: '키워드 필터 설정' }),
      ).toBeTruthy();
      expect(
        screen.getAllByRole('button', { name: '구독 출처 관리' }).length,
      ).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole('button', { name: '모두 읽음' })).toBeTruthy();
      unmount();

      renderApp(['/spaces/schedules']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '일정·구독 관리' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      expect(screen.getByRole('tab', { name: '정기 결제' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: '고정 만료' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: '기념일·D-day' })).toBeTruthy();
    });

    it('/spaces/ai 접속 시 AI 워크스페이스 페이지를 렌더링해야 한다', async () => {
      renderApp(['/spaces/ai']);

      await waitFor(
        () => {
          expect(screen.getByRole('heading', { name: '대화 기록' })).toBeTruthy();
          expect(screen.getByText('대화 이력')).toBeTruthy();
        },
        { timeout: 5000 },
      );
    });

    it('/tools 접속 시 SCR-050 도구 목록 및 상단 검색창을 렌더링해야 한다', async () => {
      renderApp(['/tools']);

      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '도구 목록' }),
          ).toBeTruthy();
        },
        { timeout: 10000 },
      );
      expect(screen.getByRole('searchbox', { name: '도구 검색' })).toBeTruthy();
    }, 15000);

    it('/tools/documents/pdf 접속 시 /tools/documents/pdf/merge로 리다이렉트되어야 한다', async () => {
      renderApp(['/tools/documents/pdf']);

      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: 'PDF 처리 엔진' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      expect(screen.getByText('PDF 병합')).toBeTruthy();
    });

    it('/tools/development/schema?type=nosql 접속 시 NoSQL 스키마 추론 모드가 활성화되어야 한다', async () => {
      renderApp(['/tools/development/schema?type=nosql']);
      await waitFor(
        () => {
          expect(screen.getByText('점선: 내포(Embedded)')).toBeTruthy();
        },
        { timeout: 10000 },
      );
      expect(screen.getByText('실선: 참조(Reference)')).toBeTruthy();
    }, 15000);

    it('/tools/development/schema, /tools/development/jwt, /tools/calculator/dutchpay가 올바르게 렌더링되어야 한다', async () => {
      const { unmount: unmountSchema } = renderApp([
        '/tools/development/schema',
      ]);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', {
              name: 'DBML Editor & ERD Visualizer',
            }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      unmountSchema();

      const { unmount: unmountJwt } = renderApp(['/tools/development/jwt']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: 'JWT 디코더·검증' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      expect(screen.getByText(/100% 로컬 디코딩 · 서버 전송 없음/)).toBeTruthy();
      unmountJwt();

      renderApp(['/tools/calculator/dutchpay']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '더치페이 계산기' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      expect(screen.getByText('최소 송금 정산 플랜')).toBeTruthy();
    });

    it('/tools/documents/markdown이 마크다운 변환 실기능 페이지로 렌더링되어야 한다', async () => {
      renderApp(['/tools/documents/markdown']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '마크다운 변환' }),
          ).toBeTruthy();
        },
        { timeout: 10000 },
      );
      expect(
        screen.getByRole('button', { name: 'HTML 다운로드' }),
      ).toBeTruthy();
    }, 15000);

    it('/tools/images/exif가 EXIF 조회·제거 실기능 페이지로 렌더링되어야 한다', async () => {
      renderApp(['/tools/images/exif']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: 'EXIF 조회·제거' }),
          ).toBeTruthy();
        },
        { timeout: 10000 },
      );
      expect(
        screen.getAllByRole('button', { name: '샘플 JPEG로 체험' }).length,
      ).toBeGreaterThan(0);
    }, 15000);

    it('/tools/images/compress가 이미지 압축 실기능 페이지로 렌더링되어야 한다', async () => {
      renderApp(['/tools/images/compress']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '이미지 압축' }),
          ).toBeTruthy();
        },
        { timeout: 10000 },
      );
      expect(
        screen.getByRole('tab', { name: '손실 압축 (권장)' }),
      ).toBeTruthy();
    }, 15000);

    it('/tools/images/resize가 이미지 크기 조절 실기능 페이지로 렌더링되어야 한다', async () => {
      renderApp(['/tools/images/resize']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '이미지 크기 조절' }),
          ).toBeTruthy();
        },
        { timeout: 10000 },
      );
      expect(
        screen.getByRole('tab', { name: '픽셀(px) 지정' }),
      ).toBeTruthy();
    }, 15000);

    it('/tools/images/convert가 이미지 포맷 변환 실기능 페이지로 렌더링되어야 한다', async () => {
      renderApp(['/tools/images/convert']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '이미지 포맷 변환' }),
          ).toBeTruthy();
        },
        { timeout: 10000 },
      );
      expect(screen.getByRole('tab', { name: 'WebP' })).toBeTruthy();
    }, 15000);

    it('/guest 접속 시 사이드바 없는 단독 체험 안내 셸(SCR-090)이 렌더링되어야 한다', async () => {
      renderApp(['/guest'], mockGuestUser);

      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '외부 방문자 체험 안내' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      expect(
        screen.queryByRole('complementary', {
          name: '메인 사이드바 네비게이션',
        }),
      ).toBeNull();
    });

    it('게스트 계정으로 메인 셸 진입 시 GuestNoticeBar가 노출되어야 한다', async () => {
      renderApp(['/'], mockGuestUser);

      await waitFor(
        () => {
          expect(
            screen.getByRole('status', { name: '체험 모드 안내' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
    });

    it('끝 슬래시가 포함된 경로(/tools/development/cron/)도 정규화되어 정상 렌더링되어야 한다', async () => {
      renderApp(['/tools/development/cron/']);

      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: 'Cron 해석·생성' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
    });

    it('/pdf-tools, /dbml-tools, /docs, /ai 레거시 경로가 유지되어야 한다', async () => {
      const { unmount: unmountPdf } = renderApp(['/pdf-tools']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: 'PDF 처리 엔진' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      unmountPdf();

      const { unmount: unmountDbml } = renderApp(['/dbml-tools']);
      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', {
              name: 'DBML Editor & ERD Visualizer',
            }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      unmountDbml();

      const { unmount: unmountDocs } = renderApp(['/docs']);
      await waitFor(
        () => {
          expect(screen.getByText('새 문서 작성')).toBeTruthy();
        },
        { timeout: 5000 },
      );
      unmountDocs();

      renderApp(['/ai']);
      await waitFor(
        () => {
          expect(screen.getByRole('heading', { name: '대화 기록' })).toBeTruthy();
          expect(screen.getByText('대화 이력')).toBeTruthy();
        },
        { timeout: 5000 },
      );
    });

    it('존재하지 않는 잘못된 경로(/unknown-page) 접속 시 404 NotFoundPage를 렌더링해야 한다', async () => {
      renderApp(['/unknown-page']);

      await waitFor(
        () => {
          expect(screen.getByText('404')).toBeTruthy();
        },
        { timeout: 5000 },
      );
      expect(
        screen.getByRole('heading', {
          name: '요청하신 페이지를 찾을 수 없습니다',
        }),
      ).toBeTruthy();
    });
  });

  describe('상단 헤더 다국어(KR / EN) 전환', () => {
    it('EN 버튼 클릭 시 전체 화면이 영어로 전환되고 KR 버튼 클릭 시 한국어로 복원되어야 한다', async () => {
      renderApp(['/']);

      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '워크스페이스 개요' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );

      const enBtn = screen.getByRole('button', { name: 'EN' });
      fireEvent.click(enBtn);

      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: 'Workspace Overview' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      expect(
        screen.getByText(
          'Real-time monitoring for local runtime environment and distributed utilities',
        ),
      ).toBeTruthy();
      expect(screen.getByText('Local Isolated Env')).toBeTruthy();
      expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');

      const krBtn = screen.getByRole('button', { name: 'KR' });
      fireEvent.click(krBtn);

      await waitFor(
        () => {
          expect(
            screen.getByRole('heading', { name: '워크스페이스 개요' }),
          ).toBeTruthy();
        },
        { timeout: 5000 },
      );
      expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('ko');
    }, 15000);
  });
});
