import {
  normalizeNotification,
  type NotificationItem,
} from '../../notification';
import { normalizeScheduleItem, type ScheduleItem } from '../../schedule';

export type HomeSectionKey =
  | 'upcomingSchedules'
  | 'overdueSchedules'
  | 'monthlyTotalKrw'
  | 'unreadPriorityFeedCount'
  | 'recentDocuments'
  | 'unreadNotifications';

export interface HomeSectionError {
  title?: string;
  detail?: string;
  code?: string;
  status?: number;
}

export type HomeSectionState<T> =
  | { status: 'SUCCESS'; data: T }
  | { status: 'ERROR'; error: HomeSectionError };

export interface HomeDocumentSummary {
  id: string;
  folderId: string | null;
  title: string;
  tags: string[];
  currentVersion: number;
  updatedAt: string;
}

export interface HomeSummaryResponse {
  upcomingSchedules?: HomeSectionState<ScheduleItem[]>;
  overdueSchedules?: HomeSectionState<ScheduleItem[]>;
  monthlyTotalKrw?: HomeSectionState<number>;
  unreadPriorityFeedCount?: HomeSectionState<number>;
  recentDocuments?: HomeSectionState<HomeDocumentSummary[]>;
  unreadNotifications?: HomeSectionState<NotificationItem[]>;
  updatedAt: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeSectionError(raw: unknown): HomeSectionError {
  const obj = asRecord(raw);
  return {
    title: typeof obj?.title === 'string' ? obj.title : undefined,
    detail:
      typeof obj?.detail === 'string'
        ? obj.detail
        : typeof obj?.message === 'string'
          ? obj.message
          : '요약 데이터를 불러오지 못했습니다.',
    code: typeof obj?.code === 'string' ? obj.code : undefined,
    status: typeof obj?.status === 'number' ? obj.status : undefined,
  };
}

function normalizeDocumentSummary(raw: unknown): HomeDocumentSummary | null {
  const obj = asRecord(raw);
  if (!obj || typeof obj.id !== 'string' || !obj.id.trim()) {
    return null;
  }

  const tags = Array.isArray(obj.tags)
    ? obj.tags
        .map((entry) => {
          if (typeof entry === 'string') return entry;
          const rec = asRecord(entry);
          return typeof rec?.name === 'string' ? rec.name : '';
        })
        .filter(Boolean)
    : [];

  return {
    id: obj.id,
    folderId: typeof obj.folderId === 'string' ? obj.folderId : null,
    title: typeof obj.title === 'string' ? obj.title : '제목 없는 문서',
    tags,
    currentVersion:
      typeof obj.currentVersion === 'number' && obj.currentVersion >= 1
        ? Math.floor(obj.currentVersion)
        : 1,
    updatedAt:
      typeof obj.updatedAt === 'string'
        ? obj.updatedAt
        : new Date().toISOString(),
  };
}

function normalizeSection<T>(
  rawSection: unknown,
  parseSuccessData: (data: unknown) => T,
): HomeSectionState<T> | undefined {
  if (rawSection === undefined) {
    return undefined;
  }
  const obj = asRecord(rawSection);
  if (!obj) {
    return undefined;
  }

  // 실패를 0/빈 목록으로 숨기지 않고 명시적 ERROR 상태로 보존 (openapi.yaml)
  if (obj.status === 'ERROR') {
    return {
      status: 'ERROR',
      error: normalizeSectionError(obj.error),
    };
  }

  if (obj.status === 'SUCCESS') {
    return {
      status: 'SUCCESS',
      data: parseSuccessData(obj.data),
    };
  }

  return undefined;
}

export function normalizeHomeSummaryResponse(
  raw: unknown,
): HomeSummaryResponse {
  const obj = asRecord(raw) ?? {};

  const result: HomeSummaryResponse = {
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : new Date().toISOString(),
  };

  const upcomingSchedules = normalizeSection(obj.upcomingSchedules, (data) =>
    Array.isArray(data)
      ? data
          .map(normalizeScheduleItem)
          .filter((item): item is ScheduleItem => item !== null)
      : [],
  );
  if (upcomingSchedules !== undefined) {
    result.upcomingSchedules = upcomingSchedules;
  }

  const overdueSchedules = normalizeSection(obj.overdueSchedules, (data) =>
    Array.isArray(data)
      ? data
          .map(normalizeScheduleItem)
          .filter((item): item is ScheduleItem => item !== null)
      : [],
  );
  if (overdueSchedules !== undefined) {
    result.overdueSchedules = overdueSchedules;
  }

  const monthlyTotalKrw = normalizeSection(obj.monthlyTotalKrw, (data) =>
    typeof data === 'number' && Number.isFinite(data)
      ? Math.max(0, Math.round(data))
      : 0,
  );
  if (monthlyTotalKrw !== undefined) {
    result.monthlyTotalKrw = monthlyTotalKrw;
  }

  const unreadPriorityFeedCount = normalizeSection(
    obj.unreadPriorityFeedCount,
    (data) =>
      typeof data === 'number' && Number.isFinite(data)
        ? Math.max(0, Math.floor(data))
        : 0,
  );
  if (unreadPriorityFeedCount !== undefined) {
    result.unreadPriorityFeedCount = unreadPriorityFeedCount;
  }

  const recentDocuments = normalizeSection(obj.recentDocuments, (data) =>
    Array.isArray(data)
      ? data
          .map(normalizeDocumentSummary)
          .filter((item): item is HomeDocumentSummary => item !== null)
      : [],
  );
  if (recentDocuments !== undefined) {
    result.recentDocuments = recentDocuments;
  }

  const unreadNotifications = normalizeSection(
    obj.unreadNotifications,
    (data) =>
      Array.isArray(data)
        ? data
            .map(normalizeNotification)
            .filter((item): item is NotificationItem => item !== null)
        : [],
  );
  if (unreadNotifications !== undefined) {
    result.unreadNotifications = unreadNotifications;
  }

  return result;
}
