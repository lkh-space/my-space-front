import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { AuthProvider, AUTH_BROADCAST_CHANNEL_NAME } from '../model/AuthContext';
import { createSessionQueryKeys } from '../model/sessionScope';
import { useCurrentUser } from './useCurrentUser';
import * as authApi from './authApi';
import { CurrentUser } from '../model/types';

describe('useCurrentUser hook', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('로컬 관리자(local-admin) 정보를 올바르게 식별해야 한다', async () => {
    const mockUser: CurrentUser = {
      username: 'local-admin',
      displayName: 'Local Developer',
      email: 'dev@homelab.local',
      groups: ['admins', 'dev'],
    };

    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(mockUser);

    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useCurrentUser(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.user).toEqual(mockUser);
    expect(result.current.isLocalAdmin).toBe(true);
    expect(result.current.isAdmin).toBe(false); // username === 'admin' 체크
    expect(result.current.isGuest).toBe(false);
  });

  it('체험 모드(guest) 사용자를 올바르게 식별해야 한다', async () => {
    const mockUser: CurrentUser = {
      username: 'guest',
      displayName: 'Guest Reviewer',
      email: 'guest@homelab.local',
      groups: ['guests'],
    };

    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(mockUser);

    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useCurrentUser(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.user).toEqual(mockUser);
    expect(result.current.isGuest).toBe(true);
    expect(result.current.isAdmin).toBe(false);
    expect(result.current.isLocalAdmin).toBe(false);
  });

  it('관리자(admin) 사용자를 올바르게 식별해야 한다', async () => {
    const mockUser: CurrentUser = {
      username: 'admin',
      displayName: 'Administrator',
      email: 'admin@homelab.local',
      groups: ['admins'],
    };

    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(mockUser);

    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useCurrentUser(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.user).toEqual(mockUser);
    expect(result.current.isAdmin).toBe(true);
    expect(result.current.isGuest).toBe(false);
    expect(result.current.isLocalAdmin).toBe(false);
  });

  it('API 실패 시 에러 상태를 반영해야 한다', async () => {
    vi.spyOn(authApi, 'fetchCurrentUser').mockRejectedValue(
      new Error('401 Unauthorized'),
    );

    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useCurrentUser(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.user).toBeNull();
    expect(result.current.error).toBeDefined();
    expect(result.current.error?.message).toBe('401 Unauthorized');
  });

  it('logout 호출 시 performLogout을 실행해야 한다', async () => {
    const logoutSpy = vi.spyOn(authApi, 'performLogout').mockImplementation(() => undefined);

    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthProvider initialUser={null} initialLoading={false}>
        {children}
      </AuthProvider>
    );

    const { result } = renderHook(() => useCurrentUser(), { wrapper });

    act(() => {
      result.current.logout();
    });

    expect(logoutSpy).toHaveBeenCalledTimes(1);
  });

  it('v2 Identity(role=OWNER/GUEST)를 매핑하고 sessionScope 및 createSessionQueryKeys를 생성해야 한다', async () => {
    const guestIdentity: CurrentUser = {
      username: 'reviewer-1',
      displayName: '체험 방문자',
      role: 'GUEST',
    };

    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(guestIdentity);

    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useCurrentUser(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.role).toBe('GUEST');
    expect(result.current.clientRole).toBe('visitor');
    expect(result.current.isGuest).toBe(true);
    expect(result.current.isOwner).toBe(false);
    expect(result.current.sessionScope).toEqual(['reviewer-1', 'GUEST', 0]);

    if (!result.current.sessionScope) {
      throw new Error('sessionScope가 생성되어야 합니다');
    }
    const keys = createSessionQueryKeys(result.current.sessionScope);
    expect(keys.notes.list('folder-a')).toEqual([
      'session',
      'reviewer-1',
      'GUEST',
      0,
      'notes',
      'list',
      { folderId: 'folder-a' },
    ]);
    expect(keys.home.card('feeds')).toEqual([
      'session',
      'reviewer-1',
      'GUEST',
      0,
      'home',
      'card',
      'feeds',
    ]);
  });

  it('OWNER에서 GUEST로 역할 전환 시 sessionGeneration을 증가시키고 등록된 cleanup 콜백을 실행해야 한다', async () => {
    const ownerUser: CurrentUser = {
      username: 'owner-bob',
      displayName: 'Bob',
      role: 'OWNER',
    };
    const guestUser: CurrentUser = {
      username: 'guest',
      displayName: 'Guest',
      role: 'GUEST',
    };

    const fetchSpy = vi
      .spyOn(authApi, 'fetchCurrentUser')
      .mockResolvedValueOnce(ownerUser)
      .mockResolvedValueOnce(guestUser);

    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useCurrentUser(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const cleanupSpy = vi.fn();
    act(() => {
      result.current.registerSessionCleanup(cleanupSpy);
    });

    expect(result.current.sessionGeneration).toBe(0);
    expect(result.current.isOwner).toBe(true);

    await act(async () => {
      await result.current.refetch();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result.current.sessionGeneration).toBe(1);
    expect(result.current.isGuest).toBe(true);
    expect(result.current.sessionScope).toEqual(['guest', 'GUEST', 1]);
    expect(cleanupSpy).toHaveBeenCalledTimes(1);
  });

  it('역할 전환·세션 폐기 전에 시작된 늦은 fetchCurrentUser 응답은 최신 세션을 덮어쓰지 않고 폐기해야 한다', async () => {
    let resolveSlowFetch: (value: CurrentUser) => void = () => undefined;
    const slowFetchPromise = new Promise<CurrentUser>((resolve) => {
      resolveSlowFetch = resolve;
    });

    const initialOwner: CurrentUser = {
      username: 'owner-bob',
      displayName: 'Bob',
      role: 'OWNER',
    };
    const nextGuest: CurrentUser = {
      username: 'guest',
      displayName: 'Guest',
      role: 'GUEST',
    };

    vi.spyOn(authApi, 'fetchCurrentUser')
      .mockResolvedValueOnce(initialOwner)
      .mockReturnValueOnce(slowFetchPromise)
      .mockResolvedValueOnce(nextGuest);

    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );

    const { result } = renderHook(() => useCurrentUser(), { wrapper });

    await waitFor(() => {
      expect(result.current.user?.username).toBe('owner-bob');
    });

    let firstRefetchPromise: Promise<void> | undefined;
    act(() => {
      firstRefetchPromise = result.current.refetch();
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.user?.username).toBe('guest');
    expect(result.current.sessionGeneration).toBe(1);

    await act(async () => {
      resolveSlowFetch(initialOwner);
      await firstRefetchPromise;
    });

    // 늦은 응답이 도착해도 guest 세션이 유지되어야 함
    expect(result.current.user?.username).toBe('guest');
    expect(result.current.isGuest).toBe(true);
  });

  it('enableSessionSync가 활성화된 경우 BroadcastChannel 및 visibilitychange 시 신원을 재확인해야 한다', async () => {
    const OriginalBroadcastChannel = globalThis.BroadcastChannel;
    const channels = new Set<MockBroadcastChannel>();

    class MockBroadcastChannel {
      name: string;
      onmessage: ((event: MessageEvent) => void) | null = null;

      constructor(name: string) {
        this.name = name;
        channels.add(this);
      }

      postMessage(data: unknown): void {
        channels.forEach((ch) => {
          if (ch !== this && ch.name === this.name && ch.onmessage) {
            ch.onmessage({ data } as MessageEvent);
          }
        });
      }

      close(): void {
        channels.delete(this);
      }
    }

    globalThis.BroadcastChannel =
      MockBroadcastChannel as unknown as typeof BroadcastChannel;

    try {
      const ownerUser: CurrentUser = {
        username: 'owner-bob',
        displayName: 'Bob',
        role: 'OWNER',
      };
      const fetchSpy = vi
        .spyOn(authApi, 'fetchCurrentUser')
        .mockResolvedValue(ownerUser);

      const wrapper = ({ children }: { children: ReactNode }) => (
        <AuthProvider enableSessionSync>{children}</AuthProvider>
      );

      const { result } = renderHook(() => useCurrentUser(), { wrapper });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const initialCalls = fetchSpy.mock.calls.length;

      // 다른 탭에서의 세션 변경 메시지 수신
      const externalTabChannel = new MockBroadcastChannel(
        AUTH_BROADCAST_CHANNEL_NAME,
      );
      await act(async () => {
        externalTabChannel.postMessage({ type: 'session-changed' });
      });

      await waitFor(() => {
        expect(fetchSpy.mock.calls.length).toBeGreaterThan(initialCalls);
      });

      const callsAfterBroadcast = fetchSpy.mock.calls.length;

      // 탭 활성화 복귀 시 신원 재확인
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      await waitFor(() => {
        expect(fetchSpy.mock.calls.length).toBeGreaterThan(
          callsAfterBroadcast,
        );
      });
    } finally {
      globalThis.BroadcastChannel = OriginalBroadcastChannel;
    }
  });
});
