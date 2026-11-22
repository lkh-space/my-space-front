import {
  deleteRequest,
  getJson,
  patchJson,
  postJson,
} from '../../../shared/api';
import {
  normalizeCatchupExecutionsResponse,
  normalizeManagementSummary,
  normalizeScheduleItem,
  normalizeSchedulesResponse,
  type CatchupExecutionsResponse,
  type ManagementSummary,
  type RenewalInput,
  type ScheduleItem,
  type SchedulePatch,
  type SchedulesResponse,
  type ScheduleType,
  type ScheduleWrite,
} from '../model/types';

export interface ListScheduleItemsParams {
  page?: number;
  limit?: number;
  scheduleType?: ScheduleType;
}

/**
 * OWNER 일정·구독 목록을 조회합니다 (`GET /api/v1/schedule-items`).
 */
export async function listScheduleItems(
  params: ListScheduleItemsParams = {},
  signal?: AbortSignal,
): Promise<SchedulesResponse> {
  const searchParams = new URLSearchParams();
  if (params.page !== undefined) {
    searchParams.set('page', String(params.page));
  }
  if (params.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }
  if (params.scheduleType) {
    searchParams.set('scheduleType', params.scheduleType);
  }

  const query = searchParams.toString();
  const url = query
    ? `/api/v1/schedule-items?${query}`
    : '/api/v1/schedule-items';

  const raw = await getJson<unknown>(url, {
    cache: 'no-store',
    signal,
  });
  return normalizeSchedulesResponse(raw);
}

/**
 * 새 일정을 등록합니다 (`POST /api/v1/schedule-items`).
 */
export async function createScheduleItem(
  body: ScheduleWrite,
): Promise<ScheduleItem> {
  const raw = await postJson<unknown>('/api/v1/schedule-items', body);
  const normalized = normalizeScheduleItem(raw);
  if (!normalized) {
    throw new Error('서버에서 생성된 일정 응답 형식을 해석할 수 없습니다.');
  }
  return normalized;
}

/**
 * 유형별 허용 필드를 수정합니다 (`PATCH /api/v1/schedule-items/{id}`).
 */
export async function updateScheduleItem(
  id: string,
  body: SchedulePatch,
): Promise<ScheduleItem> {
  const raw = await patchJson<unknown>(
    `/api/v1/schedule-items/${encodeURIComponent(id)}`,
    body,
  );
  const normalized = normalizeScheduleItem(raw);
  if (!normalized) {
    throw new Error('서버에서 수정된 일정 응답 형식을 해석할 수 없습니다.');
  }
  return normalized;
}

/**
 * 일정 및 대기 중인 알림을 삭제합니다 (`DELETE /api/v1/schedule-items/{id}?expectedVersion=`).
 */
export async function deleteScheduleItem(
  id: string,
  expectedVersion: number,
): Promise<void> {
  const searchParams = new URLSearchParams({
    expectedVersion: String(expectedVersion),
  });
  await deleteRequest(
    `/api/v1/schedule-items/${encodeURIComponent(id)}?${searchParams.toString()}`,
  );
}

/**
 * 고정 만료 일정의 새 만료일을 확정합니다 (`POST /api/v1/schedule-items/{id}/renewal`).
 */
export async function confirmScheduleRenewal(
  id: string,
  body: RenewalInput,
): Promise<ScheduleItem> {
  const raw = await postJson<unknown>(
    `/api/v1/schedule-items/${encodeURIComponent(id)}/renewal`,
    body,
  );
  const normalized = normalizeScheduleItem(raw);
  if (!normalized) {
    throw new Error('서버에서 반환된 갱신 일정 응답 형식을 해석할 수 없습니다.');
  }
  return normalized;
}

/**
 * 활성 정기 결제의 월 환산 합계를 조회합니다 (`GET /api/v1/management/summary`).
 */
export async function getManagementSummary(
  signal?: AbortSignal,
): Promise<ManagementSummary> {
  const raw = await getJson<unknown>('/api/v1/management/summary', {
    cache: 'no-store',
    signal,
  });
  return normalizeManagementSummary(raw);
}

/**
 * Catch-up 실행 감사 기록을 조회합니다 (`GET /api/v1/catchup/audit`).
 */
export async function getCatchupAuditLog(
  params: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<CatchupExecutionsResponse> {
  const searchParams = new URLSearchParams();
  if (params.page !== undefined) {
    searchParams.set('page', String(params.page));
  }
  if (params.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }

  const query = searchParams.toString();
  const url = query ? `/api/v1/catchup/audit?${query}` : '/api/v1/catchup/audit';

  const raw = await getJson<unknown>(url, {
    cache: 'no-store',
    signal,
  });
  return normalizeCatchupExecutionsResponse(raw);
}
