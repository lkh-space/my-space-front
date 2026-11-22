import {
  deleteRequest,
  getJson,
  patchJson,
  postJson,
  putJson,
} from '../../../shared/api';
import {
  normalizeFeedItem,
  normalizeFeedItemsResponse,
  normalizeFeedSource,
  normalizeFeedSourcesResponse,
  normalizeFilterRule,
  normalizeFilterRulesResponse,
  type FeedClassification,
  type FeedItem,
  type FeedItemsResponse,
  type FeedReadAllInput,
  type FeedReadAllResult,
  type FeedSource,
  type FeedSourcesResponse,
  type FeedSyncJob,
  type FilterRule,
  type FilterRulesResponse,
  type FilterRuleWrite,
} from '../model/types';

export interface ListFeedItemsParams {
  cursor?: string;
  limit?: number;
  sourceId?: string;
  classification?: FeedClassification;
  isStarred?: boolean;
  isRead?: boolean;
  tag?: string;
  snapshotAt?: string;
}

export async function listFeedSources(
  params: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<FeedSourcesResponse> {
  const searchParams = new URLSearchParams();
  if (params.page !== undefined) {
    searchParams.set('page', String(params.page));
  }
  if (params.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }
  const query = searchParams.toString();
  const url = query
    ? `/api/v1/feed-sources?${query}`
    : '/api/v1/feed-sources';

  const raw = await getJson<unknown>(url, { cache: 'no-store', signal });
  return normalizeFeedSourcesResponse(raw);
}

export async function createFeedSource(url: string): Promise<FeedSource> {
  const raw = await postJson<unknown>('/api/v1/feed-sources', { url });
  const normalized = normalizeFeedSource(raw);
  if (!normalized) {
    throw new Error('서버에서 반환된 피드 출처 형식을 해석할 수 없습니다.');
  }
  return normalized;
}

export async function updateFeedSource(
  id: string,
  isActive: boolean,
): Promise<FeedSource> {
  const raw = await patchJson<unknown>(
    `/api/v1/feed-sources/${encodeURIComponent(id)}`,
    { isActive },
  );
  const normalized = normalizeFeedSource(raw);
  if (!normalized) {
    throw new Error('서버에서 반환된 피드 출처 상태를 해석할 수 없습니다.');
  }
  return normalized;
}

export async function deleteFeedSource(id: string): Promise<void> {
  await deleteRequest(`/api/v1/feed-sources/${encodeURIComponent(id)}`);
}

export async function syncFeedSource(id: string): Promise<FeedSyncJob> {
  const raw = await postJson<FeedSyncJob>(
    `/api/v1/feed-sources/${encodeURIComponent(id)}/sync`,
  );
  return {
    jobId: typeof raw?.jobId === 'string' ? raw.jobId : '',
    status: raw?.status ?? 'PENDING',
  };
}

export async function listFeedItems(
  params: ListFeedItemsParams = {},
  signal?: AbortSignal,
): Promise<FeedItemsResponse> {
  const searchParams = new URLSearchParams();
  if (params.cursor) {
    searchParams.set('cursor', params.cursor);
  }
  if (params.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }
  if (params.sourceId) {
    searchParams.set('sourceId', params.sourceId);
  }
  if (params.classification) {
    searchParams.set('classification', params.classification);
  }
  if (params.isStarred !== undefined) {
    searchParams.set('isStarred', String(params.isStarred));
  }
  if (params.isRead !== undefined) {
    searchParams.set('isRead', String(params.isRead));
  }
  if (params.tag) {
    searchParams.set('tag', params.tag);
  }
  if (params.snapshotAt) {
    searchParams.set('snapshotAt', params.snapshotAt);
  }

  const query = searchParams.toString();
  const url = query ? `/api/v1/feed-items?${query}` : '/api/v1/feed-items';

  const raw = await getJson<unknown>(url, { cache: 'no-store', signal });
  return normalizeFeedItemsResponse(raw);
}

export async function getFeedItem(
  id: string,
  signal?: AbortSignal,
): Promise<FeedItem> {
  const raw = await getJson<unknown>(
    `/api/v1/feed-items/${encodeURIComponent(id)}`,
    { cache: 'no-store', signal },
  );
  const normalized = normalizeFeedItem(raw);
  if (!normalized) {
    throw new Error('피드 본문 데이터를 해석할 수 없습니다.');
  }
  return normalized;
}

export async function markFeedItemRead(
  id: string,
  isRead: boolean,
): Promise<FeedItem> {
  const raw = await patchJson<unknown>(
    `/api/v1/feed-items/${encodeURIComponent(id)}/read`,
    { isRead },
  );
  const normalized = normalizeFeedItem(raw);
  if (!normalized) {
    throw new Error('피드 읽음 상태 응답을 해석할 수 없습니다.');
  }
  return normalized;
}

export async function toggleFeedItemStar(
  id: string,
  isStarred: boolean,
): Promise<FeedItem> {
  const raw = await patchJson<unknown>(
    `/api/v1/feed-items/${encodeURIComponent(id)}/star`,
    { isStarred },
  );
  const normalized = normalizeFeedItem(raw);
  if (!normalized) {
    throw new Error('피드 북마크 상태 응답을 해석할 수 없습니다.');
  }
  return normalized;
}

export async function markAllFeedItemsRead(
  input: FeedReadAllInput,
): Promise<FeedReadAllResult> {
  const raw = await postJson<Partial<FeedReadAllResult>>(
    '/api/v1/feed-items/read-all',
    input,
  );
  return {
    updatedCount:
      typeof raw?.updatedCount === 'number' && Number.isFinite(raw.updatedCount)
        ? Math.max(0, Math.floor(raw.updatedCount))
        : 0,
    snapshotAt:
      typeof raw?.snapshotAt === 'string' && raw.snapshotAt
        ? raw.snapshotAt
        : input.snapshotAt,
  };
}

export async function listFilterRules(
  params: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<FilterRulesResponse> {
  const searchParams = new URLSearchParams();
  if (params.page !== undefined) {
    searchParams.set('page', String(params.page));
  }
  if (params.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }
  const query = searchParams.toString();
  const url = query
    ? `/api/v1/feed-filter-rules?${query}`
    : '/api/v1/feed-filter-rules';

  const raw = await getJson<unknown>(url, { cache: 'no-store', signal });
  return normalizeFilterRulesResponse(raw);
}

export async function createFilterRule(
  input: FilterRuleWrite,
): Promise<FilterRule> {
  const raw = await postJson<unknown>('/api/v1/feed-filter-rules', input);
  const normalized = normalizeFilterRule(raw);
  if (!normalized) {
    throw new Error('생성된 키워드 규칙 응답을 해석할 수 없습니다.');
  }
  return normalized;
}

export async function updateFilterRule(
  id: string,
  input: FilterRuleWrite,
): Promise<FilterRule> {
  const raw = await putJson<unknown>(
    `/api/v1/feed-filter-rules/${encodeURIComponent(id)}`,
    input,
  );
  const normalized = normalizeFilterRule(raw);
  if (!normalized) {
    throw new Error('수정된 키워드 규칙 응답을 해석할 수 없습니다.');
  }
  return normalized;
}

export async function deleteFilterRule(id: string): Promise<void> {
  await deleteRequest(`/api/v1/feed-filter-rules/${encodeURIComponent(id)}`);
}
