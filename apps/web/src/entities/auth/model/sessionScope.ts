import { CurrentUser, UserRole, resolveUserRole } from './types';

/**
 * FE-005 세션 격리용 쿼리 키 스코프:
 * auth/me로 검증된 username, role과 세션 세대(generation)만 포함하며
 * 토큰·쿠키·이메일 등 민감 정보는 키에 넣지 않는다.
 */
export type SessionScope = readonly [
  username: string,
  role: UserRole,
  generation: number,
];

export function createSessionScope(
  user: CurrentUser | null,
  generation: number,
): SessionScope | null {
  if (!user) {
    return null;
  }
  const role = resolveUserRole(user);
  if (!role) {
    return null;
  }
  return [user.username, role, generation] as const;
}

export interface FeedItemsKeyFilters {
  sourceId?: string;
  classification?: 'NORMAL' | 'PRIORITY' | 'EXCLUDED';
  isRead?: boolean;
  isStarred?: boolean;
  tag?: string;
  snapshotAt?: string;
}

/**
 * FE-005 표의 도메인별 세션 격리 쿼리 키 팩토리
 */
export function createSessionQueryKeys(scope: SessionScope) {
  const base = ['session', ...scope] as const;

  return {
    notes: {
      all: [...base, 'notes'] as const,
      list: (folderId?: string) =>
        [...base, 'notes', 'list', { folderId }] as const,
      detail: (id: string) => [...base, 'notes', 'detail', id] as const,
      versions: (id: string) => [...base, 'notes', 'versions', id] as const,
    },
    feeds: {
      all: [...base, 'feeds'] as const,
      channels: () => [...base, 'feeds', 'channels'] as const,
      items: (filters: FeedItemsKeyFilters) =>
        [...base, 'feeds', 'items', filters] as const,
    },
    schedules: {
      all: [...base, 'schedules'] as const,
      byType: (type: 'subscription' | 'expiry' | 'dday') =>
        [...base, 'schedules', type] as const,
    },
    notifications: {
      all: [...base, 'notifications'] as const,
      unread: () => [...base, 'notifications', 'unread'] as const,
    },
    home: {
      card: (section: string) => [...base, 'home', 'card', section] as const,
    },
  };
}
