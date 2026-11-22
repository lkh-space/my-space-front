export type FeedSourceStatus = 'ACTIVE' | 'SYNCING' | 'ERROR' | 'PAUSED';

export type FeedContentStatus = 'SUMMARY' | 'EXTRACTED' | 'FAILED';

export type FeedClassification = 'NORMAL' | 'PRIORITY' | 'EXCLUDED';

export type FilterRuleType = 'INCLUDE' | 'EXCLUDE';

export type FeedReadFilter = 'all' | 'unread' | 'starred';

export type FeedViewFilter = 'default' | 'priority' | 'excluded';

export interface FeedSource {
  id: string;
  url: string;
  title: string;
  status: FeedSourceStatus;
  lastSuccessAt: string | null;
}

export interface FeedSourceInput {
  url: string;
}

export interface FeedSourcePatch {
  isActive: boolean;
}

export interface FeedOffsetMeta {
  currentPage: number;
  limit: number;
  totalCount: number;
  totalPages: number;
}

export interface FeedSourcesResponse {
  items: FeedSource[];
  meta: FeedOffsetMeta;
}

export interface FeedSyncJob {
  jobId: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
}

export interface FeedItem {
  id: string;
  sourceId: string;
  title: string;
  url: string;
  summary: string;
  content: string | null;
  contentStatus: FeedContentStatus;
  classification: FeedClassification;
  score: number;
  isRead: boolean;
  isStarred: boolean;
  collectedAt: string;
  matchedKeywords: string[];
}

export interface FeedCursorMeta {
  nextCursor: string | null;
  hasMore: boolean;
}

export interface FeedItemsResponse {
  items: FeedItem[];
  meta: FeedCursorMeta;
  snapshotAt: string;
}

export interface FeedReadAllInput {
  sourceId?: string;
  classification?: FeedClassification;
  isStarred?: boolean;
  tag?: string;
  snapshotAt: string;
}

export interface FeedReadAllResult {
  updatedCount: number;
  snapshotAt: string;
}

export interface FilterRule {
  id: string;
  keyword: string;
  ruleType: FilterRuleType;
  weight: number;
  isActive: boolean;
}

export interface FilterRuleWrite {
  keyword: string;
  ruleType: FilterRuleType;
  weight: number;
  isActive: boolean;
}

export interface FilterRulesResponse {
  items: FilterRule[];
  meta: FeedOffsetMeta;
}

const VALID_SOURCE_STATUSES: ReadonlySet<FeedSourceStatus> = new Set([
  'ACTIVE',
  'SYNCING',
  'ERROR',
  'PAUSED',
]);

const VALID_CONTENT_STATUSES: ReadonlySet<FeedContentStatus> = new Set([
  'SUMMARY',
  'EXTRACTED',
  'FAILED',
]);

const VALID_CLASSIFICATIONS: ReadonlySet<FeedClassification> = new Set([
  'NORMAL',
  'PRIORITY',
  'EXCLUDED',
]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeOffsetMeta(
  raw: unknown,
  fallbackCount: number,
): FeedOffsetMeta {
  const obj = asRecord(raw);
  const currentPage =
    typeof obj?.currentPage === 'number' && obj.currentPage >= 1
      ? Math.floor(obj.currentPage)
      : 1;
  const limit =
    typeof obj?.limit === 'number' && obj.limit >= 1
      ? Math.floor(obj.limit)
      : 20;
  const totalCount =
    typeof obj?.totalCount === 'number' && obj.totalCount >= 0
      ? Math.floor(obj.totalCount)
      : fallbackCount;
  const totalPages =
    typeof obj?.totalPages === 'number' && obj.totalPages >= 0
      ? Math.floor(obj.totalPages)
      : fallbackCount > 0
        ? 1
        : 0;

  return { currentPage, limit, totalCount, totalPages };
}

export function normalizeFeedSource(raw: unknown): FeedSource | null {
  const obj = asRecord(raw);
  if (!obj || typeof obj.id !== 'string' || !obj.id.trim()) {
    return null;
  }
  const url =
    typeof obj.url === 'string'
      ? obj.url
      : typeof obj.feedUrl === 'string'
        ? obj.feedUrl
        : '';
  const status: FeedSourceStatus = VALID_SOURCE_STATUSES.has(
    obj.status as FeedSourceStatus,
  )
    ? (obj.status as FeedSourceStatus)
    : 'ACTIVE';

  return {
    id: obj.id,
    url,
    title: typeof obj.title === 'string' ? obj.title : url || '구독 피드',
    status,
    lastSuccessAt:
      typeof obj.lastSuccessAt === 'string' ? obj.lastSuccessAt : null,
  };
}

export function normalizeFeedSourcesResponse(
  raw: unknown,
): FeedSourcesResponse {
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items)
    ? obj.items
    : Array.isArray(raw)
      ? raw
      : [];

  const items = rawItems
    .map(normalizeFeedSource)
    .filter((entry): entry is FeedSource => entry !== null);

  return {
    items,
    meta: normalizeOffsetMeta(obj?.meta, items.length),
  };
}

export function normalizeFeedItem(raw: unknown): FeedItem | null {
  const obj = asRecord(raw);
  if (!obj || typeof obj.id !== 'string' || !obj.id.trim()) {
    return null;
  }

  const contentStatus: FeedContentStatus = VALID_CONTENT_STATUSES.has(
    obj.contentStatus as FeedContentStatus,
  )
    ? (obj.contentStatus as FeedContentStatus)
    : typeof obj.content === 'string' && obj.content.trim()
      ? 'EXTRACTED'
      : 'SUMMARY';

  const classification: FeedClassification = VALID_CLASSIFICATIONS.has(
    obj.classification as FeedClassification,
  )
    ? (obj.classification as FeedClassification)
    : 'NORMAL';

  const matchedKeywords = Array.isArray(obj.matchedKeywords)
    ? Array.from(
        new Set(
          obj.matchedKeywords
            .filter((k): k is string => typeof k === 'string')
            .map((k) => k.trim().toLowerCase())
            .filter(Boolean),
        ),
      )
    : [];

  return {
    id: obj.id,
    sourceId: typeof obj.sourceId === 'string' ? obj.sourceId : '',
    title: typeof obj.title === 'string' ? obj.title : '제목 없음',
    url: typeof obj.url === 'string' ? obj.url : '',
    summary: typeof obj.summary === 'string' ? obj.summary : '',
    content: typeof obj.content === 'string' ? obj.content : null,
    contentStatus,
    classification,
    score:
      typeof obj.score === 'number' && Number.isFinite(obj.score)
        ? Math.max(0, Math.round(obj.score))
        : 0,
    isRead: Boolean(obj.isRead),
    isStarred: Boolean(obj.isStarred),
    collectedAt:
      typeof obj.collectedAt === 'string'
        ? obj.collectedAt
        : typeof obj.publishedAt === 'string'
          ? obj.publishedAt
          : new Date().toISOString(),
    matchedKeywords,
  };
}

export function normalizeFeedItemsResponse(raw: unknown): FeedItemsResponse {
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items)
    ? obj.items
    : Array.isArray(raw)
      ? raw
      : [];

  const items = rawItems
    .map(normalizeFeedItem)
    .filter((entry): entry is FeedItem => entry !== null);

  const rawMeta = asRecord(obj?.meta);
  const nextCursor =
    typeof rawMeta?.nextCursor === 'string' && rawMeta.nextCursor.trim()
      ? rawMeta.nextCursor
      : null;

  const snapshotAt =
    typeof obj?.snapshotAt === 'string' && obj.snapshotAt.trim()
      ? obj.snapshotAt
      : new Date().toISOString();

  return {
    items,
    meta: {
      nextCursor,
      hasMore: Boolean(rawMeta?.hasMore),
    },
    snapshotAt,
  };
}

export function normalizeFilterRule(raw: unknown): FilterRule | null {
  const obj = asRecord(raw);
  if (!obj || typeof obj.id !== 'string' || !obj.id.trim()) {
    return null;
  }

  const ruleType: FilterRuleType =
    obj.ruleType === 'EXCLUDE' ? 'EXCLUDE' : 'INCLUDE';
  const rawWeight =
    typeof obj.weight === 'number' && Number.isFinite(obj.weight)
      ? Math.round(obj.weight)
      : ruleType === 'EXCLUDE'
        ? 0
        : 5;

  const weight =
    ruleType === 'EXCLUDE'
      ? 0
      : Math.min(10, Math.max(1, rawWeight));

  return {
    id: obj.id,
    keyword:
      typeof obj.keyword === 'string' ? obj.keyword.trim() : '',
    ruleType,
    weight,
    isActive: obj.isActive === undefined ? true : Boolean(obj.isActive),
  };
}

export function normalizeFilterRulesResponse(
  raw: unknown,
): FilterRulesResponse {
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items)
    ? obj.items
    : Array.isArray(raw)
      ? raw
      : [];

  const items = rawItems
    .map(normalizeFilterRule)
    .filter((entry): entry is FilterRule => entry !== null);

  return {
    items,
    meta: normalizeOffsetMeta(obj?.meta, items.length),
  };
}
