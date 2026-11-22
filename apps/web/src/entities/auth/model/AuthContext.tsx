import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  ReactNode,
} from 'react';
import { ApiError, subscribeHttpAuthEvents } from '../../../shared/api';
import {
  ClientRole,
  CurrentUser,
  UserRole,
  resolveClientRole,
  resolveUserRole,
} from './types';
import { createSessionScope, SessionScope } from './sessionScope';
import {
  AUTH_ME_ENDPOINT,
  fetchCurrentUser,
  performLogout,
  redirectToLoginPortal,
} from '../api/authApi';

export const AUTH_BROADCAST_CHANNEL_NAME = 'my-space:auth-session';

export type AuthErrorKind =
  | 'none'
  | 'unauthenticated'
  | 'origin_rejected'
  | 'network';

export interface AuthContextValue {
  user: CurrentUser | null;
  role: UserRole | null;
  clientRole: ClientRole | null;
  isLoading: boolean;
  error: Error | null;
  authErrorKind: AuthErrorKind;
  sessionGeneration: number;
  sessionScope: SessionScope | null;
  sessionExpired: boolean;
  originRejectedMessage: string | null;
  dismissOriginRejected: () => void;
  redirectToLogin: () => void;
  registerSessionCleanup: (fn: () => void) => () => void;
  invalidateSession: (reason?: 'logout' | 'expired' | 'external') => void;
  refetch: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export interface AuthProviderProps {
  children: ReactNode;
  initialUser?: CurrentUser | null;
  initialLoading?: boolean;
  enableSessionSync?: boolean;
}

function broadcastSessionChanged(): void {
  if (typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL_NAME);
    channel.postMessage({ type: 'session-changed' });
    channel.close();
  } catch {
    // BroadcastChannel 미지원 또는 닫힌 컨텍스트 무시
  }
}

export const AuthProvider: React.FC<AuthProviderProps> = ({
  children,
  initialUser = null,
  initialLoading,
  enableSessionSync,
}) => {
  const shouldAutoFetch = initialUser === null && initialLoading === undefined;
  const syncEnabled = enableSessionSync ?? shouldAutoFetch;

  const [user, setUser] = useState<CurrentUser | null>(initialUser);
  const [isLoading, setIsLoading] = useState<boolean>(
    initialLoading !== undefined ? initialLoading : initialUser === null,
  );
  const [error, setError] = useState<Error | null>(null);
  const [authErrorKind, setAuthErrorKind] = useState<AuthErrorKind>('none');
  const [sessionGeneration, setSessionGeneration] = useState<number>(0);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  const [originRejectedMessage, setOriginRejectedMessage] = useState<
    string | null
  >(null);

  const userRef = useRef<CurrentUser | null>(user);
  userRef.current = user;

  const generationRef = useRef<number>(0);
  const requestSeqRef = useRef<number>(0);
  const cleanupCallbacksRef = useRef<Set<() => void>>(new Set());

  const disposeSessionState = useCallback(() => {
    generationRef.current += 1;
    setSessionGeneration(generationRef.current);

    for (const callback of Array.from(cleanupCallbacksRef.current)) {
      try {
        callback();
      } catch {
        // 개별 정리 콜백 예외가 나머지 정리를 중단시키지 않도록 격리
      }
    }
  }, []);

  const registerSessionCleanup = useCallback((fn: () => void) => {
    cleanupCallbacksRef.current.add(fn);
    return () => {
      cleanupCallbacksRef.current.delete(fn);
    };
  }, []);

  const invalidateSession = useCallback(
    (reason: 'logout' | 'expired' | 'external' = 'logout') => {
      requestSeqRef.current += 1;
      disposeSessionState();
      userRef.current = null;
      setUser(null);
      setAuthErrorKind('unauthenticated');
      setSessionExpired(reason === 'expired');
    },
    [disposeSessionState],
  );

  const loadUser = useCallback(async () => {
    const reqSeq = ++requestSeqRef.current;
    const startGeneration = generationRef.current;
    setIsLoading(true);
    setError(null);

    try {
      const data = await fetchCurrentUser();

      // 요청 시작 이후 세션이 폐기되었거나 더 최신 요청이 시작된 경우 늦은 응답 차단 (FE-005)
      if (
        reqSeq !== requestSeqRef.current ||
        startGeneration !== generationRef.current
      ) {
        return;
      }

      const prevUser = userRef.current;
      if (
        prevUser &&
        (prevUser.username !== data.username ||
          resolveUserRole(prevUser) !== resolveUserRole(data))
      ) {
        disposeSessionState();
      }

      userRef.current = data;
      setUser(data);
      setAuthErrorKind('none');
      setSessionExpired(false);
      setOriginRejectedMessage(null);
    } catch (err) {
      if (
        reqSeq !== requestSeqRef.current ||
        startGeneration !== generationRef.current
      ) {
        return;
      }

      if (userRef.current !== null) {
        disposeSessionState();
      }
      userRef.current = null;
      setUser(null);

      const normalizedError =
        err instanceof Error ? err : new Error(String(err));
      setError(normalizedError);

      if (err instanceof ApiError && err.code === 'ERR_AUTH_ORIGIN_REJECTED') {
        setAuthErrorKind('origin_rejected');
        setOriginRejectedMessage(
          err.message ||
            '요청 출처(Origin)가 허용되지 않아 차단되었습니다.',
        );
      } else if (
        (err instanceof ApiError && err.statusCode === 401) ||
        normalizedError.message.includes('401')
      ) {
        setAuthErrorKind('unauthenticated');
      } else {
        setAuthErrorKind('network');
      }
    } finally {
      if (reqSeq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [disposeSessionState]);

  useEffect(() => {
    // initialUser가 제공되지 않았을 때만 마운트 시 API 조회
    if (shouldAutoFetch) {
      void loadUser();
    }
  }, [shouldAutoFetch, loadUser]);

  // HTTP 401/403 Origin 거부 이벤트 구독
  useEffect(() => {
    return subscribeHttpAuthEvents((event) => {
      if (
        event.type === 'unauthorized' &&
        event.path !== AUTH_ME_ENDPOINT &&
        userRef.current !== null
      ) {
        invalidateSession('expired');
      } else if (event.type === 'origin_rejected') {
        setAuthErrorKind('origin_rejected');
        setOriginRejectedMessage(
          event.message ||
            '요청 출처(Origin)가 허용되지 않아 차단되었습니다.',
        );
      }
    });
  }, [invalidateSession]);

  // 탭 활성화·BFCache 복귀·다른 탭 세션 변경 시 재검증 (FE-005, FE-008)
  useEffect(() => {
    if (!syncEnabled) {
      return;
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadUser();
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void loadUser();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL_NAME);
        channel.onmessage = (msgEvent) => {
          if (msgEvent.data?.type === 'session-changed') {
            invalidateSession('external');
            void loadUser();
          }
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
      if (channel) {
        try {
          channel.close();
        } catch {
          // 무시
        }
      }
    };
  }, [syncEnabled, loadUser, invalidateSession]);

  const dismissOriginRejected = useCallback(() => {
    setOriginRejectedMessage(null);
  }, []);

  const redirectToLogin = useCallback(() => {
    redirectToLoginPortal();
  }, []);

  const logout = useCallback(() => {
    invalidateSession('logout');
    broadcastSessionChanged();
    performLogout();
  }, [invalidateSession]);

  const role = resolveUserRole(user);
  const clientRole = resolveClientRole(user);
  const sessionScope = useMemo(
    () => createSessionScope(user, sessionGeneration),
    [user, sessionGeneration],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role,
      clientRole,
      isLoading,
      error,
      authErrorKind,
      sessionGeneration,
      sessionScope,
      sessionExpired,
      originRejectedMessage,
      dismissOriginRejected,
      redirectToLogin,
      registerSessionCleanup,
      invalidateSession,
      refetch: loadUser,
      logout,
    }),
    [
      user,
      role,
      clientRole,
      isLoading,
      error,
      authErrorKind,
      sessionGeneration,
      sessionScope,
      sessionExpired,
      originRejectedMessage,
      dismissOriginRejected,
      redirectToLogin,
      registerSessionCleanup,
      invalidateSession,
      loadUser,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth는 AuthProvider 내부에서만 사용할 수 있습니다.');
  }
  return context;
}

/**
 * AuthProvider 외부(단독 위젯/페이지 단위 테스트 등)에서도 안전하게 호출 가능한 선택적 인증 훅
 */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext) ?? null;
}
