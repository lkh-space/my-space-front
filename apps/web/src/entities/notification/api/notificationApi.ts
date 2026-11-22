import { getJson, patchJson, postJson } from '../../../shared/api';
import {
  normalizeNotification,
  normalizeNotificationsResponse,
  type NotificationCountResult,
  type NotificationItem,
  type NotificationsResponse,
} from '../model/types';

export interface ListNotificationsParams {
  cursor?: string;
  limit?: number;
  isRead?: boolean;
}

/**
 * OWNER 인앱 알림 목록을 커서 페이지네이션으로 조회합니다 (`GET /api/v1/notifications`).
 */
export async function listNotifications(
  params: ListNotificationsParams = {},
  signal?: AbortSignal,
): Promise<NotificationsResponse> {
  const searchParams = new URLSearchParams();
  if (params.cursor) {
    searchParams.set('cursor', params.cursor);
  }
  if (params.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }
  if (params.isRead !== undefined) {
    searchParams.set('isRead', String(params.isRead));
  }

  const query = searchParams.toString();
  const url = query
    ? `/api/v1/notifications?${query}`
    : '/api/v1/notifications';

  const raw = await getJson<unknown>(url, {
    cache: 'no-store',
    signal,
  });
  return normalizeNotificationsResponse(raw);
}

/**
 * 단건 알림의 읽음/안 읽음 상태를 변경합니다 (`PATCH /api/v1/notifications/{id}/read`).
 */
export async function markNotificationRead(
  id: string,
  isRead: boolean,
): Promise<NotificationItem> {
  const raw = await patchJson<unknown>(
    `/api/v1/notifications/${encodeURIComponent(id)}/read`,
    { isRead },
  );
  return (
    normalizeNotification(raw) ?? {
      id,
      scheduleItemId: '',
      targetDate: '',
      daysBefore: 0,
      title: '알림',
      message: '',
      targetRoute: '/notifications',
      isRead,
      isCatchup: false,
      createdAt: new Date().toISOString(),
    }
  );
}

/**
 * 현재 미읽음 알림 전체를 일괄 읽음 처리합니다 (`POST /api/v1/notifications/read-all`).
 */
export async function markAllNotificationsRead(): Promise<NotificationCountResult> {
  const raw = await postJson<{ count?: number }>('/api/v1/notifications/read-all');
  const count =
    typeof raw?.count === 'number' && Number.isFinite(raw.count)
      ? Math.max(0, Math.floor(raw.count))
      : 0;
  return { count };
}
