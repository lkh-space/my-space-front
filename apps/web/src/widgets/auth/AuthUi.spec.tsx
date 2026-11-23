import React, { useState } from 'react';
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, CurrentUser, useCurrentUser } from '../../entities/auth';
import * as authApi from '../../entities/auth/api/authApi';
import { guestSandboxStore } from '../../entities/sandbox';
import {
  clearHttpAuthEventListeners,
  emitHttpAuthEvent,
} from '../../shared/api';
import { ToastProvider } from '../../shared/ui';
import GuestLandingPage from '../../pages/guest/GuestLandingPage';
import { AuthFeedbackLayer } from './AuthFeedbackLayer';
import { PersonalSpaceGuard } from './PersonalSpaceGuard';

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

const LocationDisplay: React.FC = () => {
  const location = useLocation();
  return <div data-testid="current-path">{location.pathname}</div>;
};

const DraftStatefulPersonalView: React.FC = () => {
  const [draft, setDraft] = useState('');
  const { user, role } = useCurrentUser();
  return (
    <div>
      <div data-testid="space-owner">
        {user?.username}:{role}
      </div>
      <input
        aria-label="개인 공간 초안 입력"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
    </div>
  );
};

describe('FE-008 인증·권한 UI, 401/403 처리 및 세션 격리', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearHttpAuthEventListeners();
    guestSandboxStore.resetToInitialSeed();
    guestSandboxStore.setGuestMode(false);
  });

  afterEach(() => {
    clearHttpAuthEventListeners();
    guestSandboxStore.resetToInitialSeed();
    guestSandboxStore.setGuestMode(false);
    vi.restoreAllMocks();
  });

  it('401 HTTP 이벤트 수신 시 세션 만료 모달을 띄우고 샌드박스를 초기화하며 다시 로그인하기 시 Authelia로 이동한다', async () => {
    const loginSpy = vi
      .spyOn(authApi, 'redirectToLoginPortal')
      .mockImplementation(() => undefined);

    render(
      <MemoryRouter initialEntries={['/spaces/notes']}>
        <AuthProvider initialUser={guestUser} initialLoading={false}>
          <ToastProvider>
            <AuthFeedbackLayer />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    guestSandboxStore.createNote({
      title: '세션 만료 전 임시 노트',
      content: '초기화되어야 함',
    });
    expect(guestSandboxStore.searchNotes('세션 만료 전 임시 노트')).toHaveLength(1);

    act(() => {
      emitHttpAuthEvent({
        type: 'unauthorized',
        statusCode: 401,
        code: 'ERR_AUTH_UNAUTHENTICATED',
        message: '세션이 만료되었습니다.',
        path: '/api/v1/documents',
      });
    });

    expect(
      await screen.findByRole('heading', { name: '세션이 만료되었습니다' }),
    ).toBeTruthy();
    expect(guestSandboxStore.searchNotes('세션 만료 전 임시 노트')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: '다시 로그인하기' }));
    expect(loginSpy).toHaveBeenCalledTimes(1);
  });

  it('403 ERR_AUTH_FORBIDDEN 이벤트 수신 시 위험 토스트를 표시하고 이전 화면으로 복귀한다', async () => {
    render(
      <MemoryRouter initialEntries={['/', '/spaces/feeds']} initialIndex={1}>
        <AuthProvider initialUser={guestUser} initialLoading={false}>
          <ToastProvider>
            <AuthFeedbackLayer />
            <LocationDisplay />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('current-path').textContent).toBe('/spaces/feeds');

    act(() => {
      emitHttpAuthEvent({
        type: 'forbidden',
        statusCode: 403,
        code: 'ERR_AUTH_FORBIDDEN',
        message: '권한이 없습니다.',
        path: '/api/v1/feeds',
      });
    });

    expect(
      await screen.findByText(
        '접근 권한이 없는 기능입니다. 이전 화면으로 이동합니다.',
      ),
    ).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('current-path').textContent).toBe('/');
    });
  });

  it('403 ERR_AUTH_ORIGIN_REJECTED 이벤트 수신 시 요청 출처 차단 모달을 표시하고 체험 모드로 자동 전환하지 않는다', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider initialUser={ownerUser} initialLoading={false}>
          <ToastProvider>
            <AuthFeedbackLayer />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    act(() => {
      emitHttpAuthEvent({
        type: 'origin_rejected',
        statusCode: 403,
        code: 'ERR_AUTH_ORIGIN_REJECTED',
        message: '허용되지 않은 Origin 요청입니다.',
        path: '/api/v1/documents',
      });
    });

    expect(
      await screen.findByRole('heading', { name: '요청 출처가 차단되었습니다' }),
    ).toBeTruthy();
    expect(screen.getByText('허용되지 않은 Origin 요청입니다.')).toBeTruthy();
    expect(guestSandboxStore.getSnapshot().isGuest).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: '요청 출처가 차단되었습니다' }),
      ).toBeNull();
    });
  });

  it('PersonalSpaceGuard는 인증 확인 중 개인 화면을 숨기고, 미인증 시 로그인 안내를 표시하며, 역할 전환 시 하위 입력 초안을 초기화한다', async () => {
    // 1. 인증 확인 중 상태: 개인 화면 비노출
    const { unmount: unmountLoading } = render(
      <MemoryRouter>
        <AuthProvider initialUser={null} initialLoading={true}>
          <PersonalSpaceGuard>
            <div>비밀 개인 노트</div>
          </PersonalSpaceGuard>
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByText('비밀 개인 노트')).toBeNull();
    expect(screen.getByText('인증 상태를 확인하는 중입니다...')).toBeTruthy();
    unmountLoading();

    // 2. 미인증 상태: 체험 모드 자동 전환 없이 로그인 안내 노출
    const loginSpy = vi
      .spyOn(authApi, 'redirectToLoginPortal')
      .mockImplementation(() => undefined);
    const { unmount: unmountUnauth } = render(
      <MemoryRouter>
        <AuthProvider initialUser={null} initialLoading={false}>
          <PersonalSpaceGuard>
            <div>비밀 개인 노트</div>
          </PersonalSpaceGuard>
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByText('비밀 개인 노트')).toBeNull();
    expect(screen.getByRole('heading', { name: '로그인이 필요합니다' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Authelia 로그인으로 이동' }));
    expect(loginSpy).toHaveBeenCalledTimes(1);
    unmountUnauth();

    // 3. OWNER -> GUEST 전환 시 key 변경을 통한 하위 입력 초안 완전 초기화
    vi.spyOn(authApi, 'fetchCurrentUser')
      .mockResolvedValueOnce(ownerUser)
      .mockResolvedValueOnce(guestUser);

    const RefetchTrigger: React.FC = () => {
      const { refetch } = useCurrentUser();
      return (
        <button type="button" onClick={() => void refetch()}>
          신원 재확인
        </button>
      );
    };

    render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <AuthFeedbackLayer />
            <RefetchTrigger />
            <PersonalSpaceGuard>
              <DraftStatefulPersonalView />
            </PersonalSpaceGuard>
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('space-owner')).toBeTruthy();
    expect(screen.getByTestId('space-owner').textContent).toBe('owner-bob:OWNER');

    const input = screen.getByLabelText('개인 공간 초안 입력') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '주 사용자 비공개 메모' } });
    expect(input.value).toBe('주 사용자 비공개 메모');

    fireEvent.click(screen.getByRole('button', { name: '신원 재확인' }));

    await waitFor(() => {
      expect(screen.getByTestId('space-owner').textContent).toBe('guest:GUEST');
    });

    const resetInput = screen.getByLabelText(
      '개인 공간 초안 입력',
    ) as HTMLInputElement;
    expect(resetInput.value).toBe('');
  });

  it('GuestLandingPage(/guest)는 미인증 상태에서 로그인 안내를, 인증된 게스트 상태에서 SCR-090 안내와 샘플 현황을 렌더링한다', () => {
    const loginSpy = vi
      .spyOn(authApi, 'redirectToLoginPortal')
      .mockImplementation(() => undefined);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/guest']}>
        <AuthProvider initialUser={null} initialLoading={false}>
          <Routes>
            <Route path="/guest" element={<GuestLandingPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: '인증이 필요합니다' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Authelia 로그인으로 이동' }));
    expect(loginSpy).toHaveBeenCalledTimes(1);
    unmount();

    render(
      <MemoryRouter initialEntries={['/guest']}>
        <AuthProvider initialUser={guestUser} initialLoading={false}>
          <Routes>
            <Route path="/guest" element={<GuestLandingPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { name: '외부 방문자 체험 안내' }),
    ).toBeTruthy();
    expect(screen.getByText(/샘플 노트 3건/)).toBeTruthy();
  });

  it('AuthFeedbackLayer는 GUEST 인증 시 storage를 인메모리 모드로 전환하고 세션 초기화 시 최근 작업 이력을 시드로 복원한다', async () => {
    const {
      addRecentTask,
      getRecentTasks,
      getStoragePersistenceMode,
      setStoragePersistenceMode,
      resetInMemoryRecentTasks,
      INITIAL_TASKS,
    } = await import('../../shared/utils/storage');

    setStoragePersistenceMode('local');
    resetInMemoryRecentTasks();
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');

    const { unmount } = render(
      <MemoryRouter>
        <AuthProvider initialUser={guestUser} initialLoading={false}>
          <ToastProvider>
            <AuthFeedbackLayer />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getStoragePersistenceMode()).toBe('memory');
    });

    addRecentTask({
      title: 'guest-temp.pdf',
      type: 'pdf',
      status: 'COMPLETED',
      detail: '임시',
    });
    expect(getRecentTasks()[0]?.title).toBe('guest-temp.pdf');
    expect(setItemSpy).not.toHaveBeenCalled();

    // GuestNoticeBar의 초기화 동작과 동일하게 리셋 이벤트/정리 실행
    resetInMemoryRecentTasks();
    expect(getRecentTasks()).toEqual(INITIAL_TASKS);
    unmount();
    setStoragePersistenceMode('local');
  });
});
