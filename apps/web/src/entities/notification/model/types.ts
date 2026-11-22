export type NotificationFilter = 'all' | 'unread';

export interface NotificationItem {
  id: string;
  scheduleItemId: string;
  targetDate: string;
  daysBefore: number;
  title: string;
  message: string;
  targetRoute: string;
  isRead: boolean;
  isCatchup: boolean;
  createdAt: string;
}

export interface NotificationCursorMeta {
  nextCursor: string | null;
  hasMore: boolean;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  meta: NotificationCursorMeta;
}

export interface NotificationCountResult {
  count: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * OpenAPI `Notification` 응답 또는 비정형 페이로드를 안전하게 정규화합니다.
 */
export function normalizeNotification(raw: unknown): NotificationItem | null {
  const obj = asRecord(raw);
  if (!obj || typeof obj.id !== 'string' || !obj.id.trim()) {
    return null;
  }

  const daysBeforeRaw =
    typeof obj.daysBefore === 'number' && Number.isFinite(obj.daysBefore)
      ? Math.max(0, Math.floor(obj.daysBefore))
      : 0;

  return {
    id: obj.id,
    scheduleItemId:
      typeof obj.scheduleItemId === 'string' ? obj.scheduleItemId : '',
    targetDate: typeof obj.targetDate === 'string' ? obj.targetDate : '',
    daysBefore: daysBeforeRaw,
    title: typeof obj.title === 'string' ? obj.title : '알림',
    message: typeof obj.message === 'string' ? obj.message : '',
    targetRoute:
      typeof obj.targetRoute === 'string' ? obj.targetRoute : '/notifications',
    isRead: Boolean(obj.isRead),
    isCatchup: Boolean(obj.isCatchup),
    createdAt:
      typeof obj.createdAt === 'string'
        ? obj.createdAt
        : new Date().toISOString(),
  };
}

/**
 * OpenAPI `Notifications` 커서 페이지네이션 응답을 정규화합니다.
 */
export function normalizeNotificationsResponse(
  raw: unknown,
): NotificationsResponse {
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items)
    ? obj.items
    : Array.isArray(raw)
      ? raw
      : [];

  const items = rawItems
    .map(normalizeNotification)
    .filter((item): item is NotificationItem => item !== null);

  const rawMeta = asRecord(obj?.meta);
  const nextCursor =
    typeof rawMeta?.nextCursor === 'string' && rawMeta.nextCursor.trim()
      ? rawMeta.nextCursor
      : null;

  return {
    items,
    meta: {
      nextCursor,
      hasMore: Boolean(rawMeta?.hasMore),
    },
  };
}

/**
 * ISO 8601 생성 시각을 한국어 상대 시각 또는 `YYYY.MM.DD` 형식으로 변환합니다.
 */
export function formatNotificationRelativeTime(
  iso: string,
  now: Date = new Date(),
): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso || '-';
  }

  const diffMs = now.getTime() - parsed.getTime();
  if (diffMs < 0) {
    return formatDateDots(parsed);
  }

  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 1) {
    return '방금 전';
  }
  if (diffMinutes < 60) {
    return `${diffMinutes}분 전`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}시간 전`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) {
    return '어제';
  }

  return formatDateDots(parsed);
}

function formatDateDots(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
}

/**
 * 사전 알림 일수(`daysBefore`)를 D-Day 배지 문자열로 변환합니다.
 */
export function formatNotificationDday(daysBefore: number): string {
  if (!Number.isFinite(daysBefore) || daysBefore <= 0) {
    return 'D-Day';
  }
  return `D-${Math.floor(daysBefore)}`;
}

/**
 * 오픈 리다이렉트 방지를 위해 앱 내부 상대 경로만 허용합니다.
 */
export function isSafeInternalRoute(route: string): boolean {
  return route.startsWith('/') && !route.startsWith('//');
}
