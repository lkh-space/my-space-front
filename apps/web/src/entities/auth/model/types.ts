/**
 * 백엔드 v2 Identity 스키마(OWNER / GUEST)와 클라이언트 역할 구분
 */
export type UserRole = 'OWNER' | 'GUEST';
export type ClientRole = 'owner' | 'visitor';

/**
 * Authelia ForwardAuth 게이트웨이를 거쳐 백엔드(GET /api/v1/auth/me)에서 반환하는 현재 인증 유저 인터페이스
 */
export interface CurrentUser {
  username: string;
  displayName: string;
  role?: UserRole;
  email?: string;
  groups?: string[];
}

/**
 * local-admin은 로컬 개발 환경용 특수 계정이므로 일반 admin 그룹과 명확히 구분합니다.
 */
export function isLocalAdminUser(user: CurrentUser | null): boolean {
  return user?.username === 'local-admin';
}

/**
 * 서버가 반환한 명시적 role을 최우선으로 사용하고, 없을 때만 v1 그룹/계정명 규칙으로 분류합니다.
 */
export function resolveUserRole(user: CurrentUser | null): UserRole | null {
  if (!user) {
    return null;
  }
  if (user.role === 'OWNER' || user.role === 'GUEST') {
    return user.role;
  }
  if (isLocalAdminUser(user)) {
    return 'OWNER';
  }
  if (user.username === 'guest' || Boolean(user.groups?.includes('guests'))) {
    return 'GUEST';
  }
  return 'OWNER';
}

export function resolveClientRole(user: CurrentUser | null): ClientRole | null {
  const role = resolveUserRole(user);
  if (!role) {
    return null;
  }
  return role === 'GUEST' ? 'visitor' : 'owner';
}

export function isOwnerUser(user: CurrentUser | null): boolean {
  return resolveUserRole(user) === 'OWNER';
}

export function isGuestUser(user: CurrentUser | null): boolean {
  if (!user) {
    return false;
  }
  if (user.role !== undefined) {
    return user.role === 'GUEST';
  }
  if (isLocalAdminUser(user)) {
    return false;
  }
  return user.username === 'guest' || Boolean(user.groups?.includes('guests'));
}

export function isAdminUser(user: CurrentUser | null): boolean {
  if (!user || isLocalAdminUser(user)) return false;
  return user.username === 'admin' || Boolean(user.groups?.includes('admins'));
}
