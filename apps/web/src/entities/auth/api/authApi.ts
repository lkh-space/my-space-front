import { getJson } from '../../../shared/api';
import { getEnv } from '../../../shared/config';
import { CurrentUser } from '../model/types';

export const AUTH_ME_ENDPOINT = '/api/v1/auth/me';
export const DEFAULT_LOGIN_URL = getEnv(
  'VITE_AUTH_LOGIN_URL',
  'https://auth.homelab.local/',
);
export const DEFAULT_LOGOUT_URL = getEnv(
  'VITE_AUTH_LOGOUT_URL',
  'https://auth.homelab.local/logout',
);

/**
 * 백엔드 GET /api/v1/auth/me를 호출하여 현재 세션의 인증 유저 정보를 가져옵니다.
 * 캐시를 금지(cache: 'no-store')하고 동일 Origin 쿠키를 포함합니다.
 */
export async function fetchCurrentUser(): Promise<CurrentUser> {
  return getJson<CurrentUser>(AUTH_ME_ENDPOINT, { cache: 'no-store' });
}

/**
 * Authelia 로그인 포털로 브라우저를 이동시킵니다.
 */
export function redirectToLoginPortal(
  loginUrl: string = DEFAULT_LOGIN_URL,
): void {
  if (typeof window !== 'undefined') {
    window.location.href = loginUrl;
  }
}

/**
 * Authelia SSO 세션을 종료하고 로그아웃 포털로 브라우저를 이동시킵니다.
 */
export function performLogout(logoutUrl: string = DEFAULT_LOGOUT_URL): void {
  if (typeof window !== 'undefined') {
    window.location.href = logoutUrl;
  }
}
