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
import type { ScheduleItem } from '../../entities/schedule';
import { ToastProvider } from '../../shared/ui';
import SchedulesPage from './SchedulesPage';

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

function renderSchedulesPage(
  user: CurrentUser,
  initialEntries: string[] = ['/spaces/schedules'],
) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider initialUser={user} initialLoading={false}>
        <ToastProvider>
          <Routes>
            <Route path="/spaces/schedules/*" element={<SchedulesPage />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('SCR-030 일정·구독 관리 (SchedulesPage)', () => {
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

  it('OWNER 모드에서 월 환산 합계, 정기 결제 생성, 고정 만료 갱신(유효성 검증 포함), 삭제 및 요약 카드 독립 재시도를 처리한다', async () => {
    let summaryFailOnce = true;
    const subscriptionItems: ScheduleItem[] = [
      {
        id: 'sub-1',
        definition: {
          scheduleType: 'RECURRING_PAYMENT',
          title: 'Cloudflare Pro',
          category: '클라우드/인프라',
          baseDate: '2026-11-05',
          daysBefore: [3, 1],
          isActive: true,
          amountKrw: 28000,
          cycleUnit: 'MONTH',
          cycleInterval: 1,
        },
        targetDate: '2026-12-05',
        daysDifference: 13,
        status: 'DUE_SOON',
        version: 1,
      },
    ];
    const expiryItems: ScheduleItem[] = [
      {
        id: 'exp-1',
        definition: {
          scheduleType: 'EXPIRATION',
          title: '도메인 SSL 인증서',
          category: '인증서/도메인',
          baseDate: '2026-12-01',
          daysBefore: [30, 7, 1],
          isActive: true,
        },
        targetDate: '2026-12-01',
        daysDifference: 9,
        status: 'DUE_SOON',
        version: 2,
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.startsWith('/api/v1/management/summary')) {
        if (summaryFailOnce) {
          summaryFailOnce = false;
          return makeJsonResponse(
            {
              status: 500,
              code: 'ERR_COMMON_INTERNAL_SERVER',
              detail: '요약 집계를 일시적으로 가져오지 못했습니다.',
            },
            500,
          );
        }
        return makeJsonResponse({ monthlyTotalKrw: 42900 });
      }

      if (url === '/api/v1/schedule-items' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const created: ScheduleItem = {
          id: 'sub-created',
          definition: body,
          targetDate: '2026-12-10',
          daysDifference: 18,
          status: 'ACTIVE',
          version: 1,
        };
        subscriptionItems.push(created);
        return makeJsonResponse(created, 201);
      }

      if (url === '/api/v1/schedule-items/exp-1/renewal' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const updated: ScheduleItem = {
          ...expiryItems[0],
          definition: {
            ...expiryItems[0].definition,
            baseDate: body.newDate,
          },
          targetDate: body.newDate,
          daysDifference: 374,
          status: 'ACTIVE',
          version: 3,
        };
        expiryItems[0] = updated;
        return makeJsonResponse(updated);
      }

      if (url.startsWith('/api/v1/schedule-items/exp-1') && method === 'DELETE') {
        expiryItems.length = 0;
        return {
          ok: true,
          status: 204,
          statusText: 'No Content',
          headers: { get: () => null },
        } as unknown as Response;
      }

      if (url.startsWith('/api/v1/schedule-items')) {
        if (url.includes('scheduleType=EXPIRATION')) {
          return makeJsonResponse({
            items: [...expiryItems],
            meta: {
              currentPage: 1,
              limit: 20,
              totalCount: expiryItems.length,
              totalPages: expiryItems.length > 0 ? 1 : 0,
            },
          });
        }
        return makeJsonResponse({
          items: [...subscriptionItems],
          meta: {
            currentPage: 1,
            limit: 20,
            totalCount: subscriptionItems.length,
            totalPages: 1,
          },
        });
      }

      return makeJsonResponse({});
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderSchedulesPage(ownerUser);

    expect(await screen.findByText('Cloudflare Pro')).toBeTruthy();

    // 요약 카드 실패 시 독립 재시도 버튼 노출 및 복구
    const retryBtn = await screen.findByRole('button', { name: '다시 시도' });
    fireEvent.click(retryBtn);
    expect(await screen.findByText('42,900원')).toBeTruthy();

    // 새 정기 결제 등록
    fireEvent.click(screen.getByRole('button', { name: '새 일정 등록' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('제목'), {
      target: { value: 'GitHub Copilot' },
    });
    fireEvent.change(within(dialog).getByLabelText('결제 금액 (원)'), {
      target: { value: '14900' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '등록하기' }));

    expect(await screen.findByText('GitHub Copilot')).toBeTruthy();

    // 고정 만료 탭 전환 -> 갱신 모달 유효성 차단 -> 유효 날짜 갱신
    fireEvent.click(screen.getByRole('tab', { name: '고정 만료' }));
    expect(await screen.findByText('도메인 SSL 인증서')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '갱신 완료' }));
    const renewDialog = await screen.findByRole('dialog');
    const newDateInput = within(renewDialog).getByLabelText('새 만료일');

    fireEvent.change(newDateInput, { target: { value: '2026-11-25' } });
    fireEvent.click(
      within(renewDialog).getByRole('button', { name: '갱신 확정' }),
    );
    expect(
      await within(renewDialog).findByText(/기존 만료일\(2026-12-01\)보다 이후 날짜/),
    ).toBeTruthy();

    fireEvent.change(newDateInput, { target: { value: '2027-12-01' } });
    fireEvent.click(
      within(renewDialog).getByRole('button', { name: '갱신 확정' }),
    );
    expect(await screen.findByText('예정일 2027-12-01')).toBeTruthy();

    // 삭제 확인
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    const deleteDialog = await screen.findByRole('dialog');
    fireEvent.click(
      within(deleteDialog).getByRole('button', { name: '삭제 확인' }),
    );

    await waitFor(() => {
      const deletedCall = fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url).includes(
            '/api/v1/schedule-items/exp-1?expectedVersion=3',
          ) && (init?.method ?? 'GET').toUpperCase() === 'DELETE',
      );
      expect(deletedCall).toBe(true);
    });
  }, 15000);

  it('OWNER 409 버전 충돌 및 딥링크 ?modal=schedule-form&type=dday 를 처리한다', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.startsWith('/api/v1/management/summary')) {
        return makeJsonResponse({ monthlyTotalKrw: 0 });
      }
      if (url === '/api/v1/schedule-items/dd-1' && method === 'PATCH') {
        return makeJsonResponse(
          {
            status: 409,
            code: 'ERR_SCHEDULE_VERSION_CONFLICT',
            detail: '다른 탭에서 이미 수정되었습니다. (version conflict)',
          },
          409,
        );
      }
      if (url.startsWith('/api/v1/schedule-items')) {
        return makeJsonResponse({
          items: [
            {
              id: 'dd-1',
              definition: {
                scheduleType: 'SINGLE_DATE',
                title: '창립 기념일',
                category: '기념일',
                baseDate: '2024-02-29',
                daysBefore: [7],
                isActive: true,
                annualRepeat: true,
              },
              targetDate: '2027-02-28',
              daysDifference: 98,
              status: 'ACTIVE',
              version: 1,
            },
          ],
          meta: { currentPage: 1, limit: 20, totalCount: 1, totalPages: 1 },
        });
      }
      return makeJsonResponse({});
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderSchedulesPage(ownerUser, [
      '/spaces/schedules?tab=dday&modal=schedule-form&type=dday',
    ]);

    // 딥링크 모달 자동 오픈
    const createDialog = await screen.findByRole('dialog');
    expect(
      within(createDialog).getByRole('heading', { name: '새 일정·구독 등록' }),
    ).toBeTruthy();
    fireEvent.click(within(createDialog).getByRole('button', { name: '취소' }));

    expect(await screen.findByText('창립 기념일')).toBeTruthy();

    // 수정 시 409 버전 충돌 안내 노출
    fireEvent.click(screen.getByRole('button', { name: '수정' }));
    const editDialog = await screen.findByRole('dialog');
    fireEvent.click(
      within(editDialog).getByRole('button', { name: '변경사항 저장' }),
    );

    expect(
      await within(editDialog).findByText('동시 수정 충돌 (버전 불일치)'),
    ).toBeTruthy();
  });

  it('GUEST 모드에서는 개인 일정/요약 API를 호출하지 않고 인메모리에서 구독 추가·월 합계 재계산·만료 갱신을 처리한다', async () => {
    guestSandboxStore.setGuestMode(true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/samples/management')) {
        return makeJsonResponse(
          { status: 404, detail: '샘플 없음' },
          404,
        );
      }
      throw new Error(`예상치 못한 개인 API 호출: ${url}`);
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderSchedulesPage(guestUser);

    // 번들 시드(월 9,900원) 확인
    expect(
      await screen.findByText('클라우드 백업 스토리지 결제일'),
    ).toBeTruthy();
    expect(screen.getByText('9,900원')).toBeTruthy();

    const forbiddenCalls = fetchMock.mock.calls.filter(([url]) => {
      const s = String(url);
      return (
        s.includes('/api/v1/schedule-items') ||
        s.includes('/api/v1/management/summary')
      );
    });
    expect(forbiddenCalls).toHaveLength(0);

    // 게스트 구독 추가 -> 월 합계 즉시 재계산 (9,900 + 20,000 = 29,900원)
    fireEvent.click(screen.getByRole('button', { name: '새 일정 등록' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('제목'), {
      target: { value: '체험 신규 SaaS' },
    });
    fireEvent.change(within(dialog).getByLabelText('결제 금액 (원)'), {
      target: { value: '20000' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '등록하기' }));

    expect(await screen.findByText('체험 신규 SaaS')).toBeTruthy();
    expect(screen.getByText('29,900원')).toBeTruthy();
    expect(
      await screen.findByText('체험 데이터가 임시 반영되었습니다. (서버 미저장)'),
    ).toBeTruthy();
  });

  it('409 버전 충돌 시 목록을 자동 재조회해 서버 최신 상태를 비교 표시하고 사용자 편집값을 보존한 채 재저장할 수 있다', async () => {
    let serverVersion = 1;
    let serverTitle = '서버 원래 구독';
    const patchPayloads: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.startsWith('/api/v1/management/summary')) {
        return makeJsonResponse({ monthlyTotalKrw: 15000 });
      }

      if (url === '/api/v1/schedule-items/sub-conflict' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<
          string,
          unknown
        >;
        patchPayloads.push(body);

        if (body.expectedVersion !== 2) {
          serverVersion = 2;
          serverTitle = '다른 탭에서 먼저 수정된 구독';
          return makeJsonResponse(
            {
              status: 409,
              code: 'ERR_SCHEDULE_VERSION_CONFLICT',
              detail: '버전이 충돌했습니다.',
            },
            409,
          );
        }

        serverVersion = 3;
        serverTitle = String(body.title ?? serverTitle);
        return makeJsonResponse({
          id: 'sub-conflict',
          definition: {
            scheduleType: 'RECURRING_PAYMENT',
            title: serverTitle,
            category: '클라우드/인프라',
            baseDate: '2026-11-05',
            daysBefore: [3],
            isActive: true,
            amountKrw: 15000,
            cycleUnit: 'MONTH',
            cycleInterval: 1,
          },
          targetDate: '2026-12-05',
          daysDifference: 9,
          status: 'ACTIVE',
          version: serverVersion,
        });
      }

      if (url.startsWith('/api/v1/schedule-items')) {
        return makeJsonResponse({
          items: [
            {
              id: 'sub-conflict',
              definition: {
                scheduleType: 'RECURRING_PAYMENT',
                title: serverTitle,
                category: '클라우드/인프라',
                baseDate: '2026-11-05',
                daysBefore: [3],
                isActive: true,
                amountKrw: 15000,
                cycleUnit: 'MONTH',
                cycleInterval: 1,
              },
              targetDate: '2026-12-05',
              daysDifference: 9,
              status: 'ACTIVE',
              version: serverVersion,
            },
          ],
          meta: { currentPage: 1, limit: 20, totalCount: 1, totalPages: 1 },
        });
      }

      return makeJsonResponse({});
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    renderSchedulesPage(ownerUser);

    expect(await screen.findByText('서버 원래 구독')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '수정' }));
    const editDialog = await screen.findByRole('dialog');

    const titleInput = within(editDialog).getByLabelText(
      '제목',
    ) as HTMLInputElement;
    fireEvent.change(titleInput, {
      target: { value: '내가 작성 중인 구독 제목' },
    });

    fireEvent.click(
      within(editDialog).getByRole('button', { name: '변경사항 저장' }),
    );

    expect(
      await within(editDialog).findByText(/다른 탭에서 먼저 수정된 구독/),
    ).toBeTruthy();
    expect(titleInput.value).toBe('내가 작성 중인 구독 제목');

    fireEvent.click(
      within(editDialog).getByRole('button', {
        name: '내 편집값으로 최신 버전(v2)에 재저장',
      }),
    );

    expect(
      await screen.findByText('내가 작성 중인 구독 제목'),
    ).toBeTruthy();
    expect(patchPayloads).toHaveLength(2);
    expect(patchPayloads[0]?.expectedVersion).toBe(1);
    expect(patchPayloads[1]?.expectedVersion).toBe(2);
    expect(patchPayloads[1]?.title).toBe('내가 작성 중인 구독 제목');
  });
});
