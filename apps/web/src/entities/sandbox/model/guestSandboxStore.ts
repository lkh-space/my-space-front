import {
  createInitialSandboxSeed,
  generateSampleAiReply,
} from './initialSeeds';
import type {
  GuestSandboxSnapshot,
  GuestSandboxStore,
  SampleSpace,
  SandboxAiMessageEntity,
  SandboxCycleUnit,
  SandboxFeedChannelEntity,
  SandboxFeedItemEntity,
  SandboxFilterRuleEntity,
  SandboxFolderEntity,
  SandboxNoteCreateInput,
  SandboxNoteEntity,
  SandboxNoteUpdateInput,
  SandboxNotificationEntity,
  SandboxScheduleCreateInput,
  SandboxScheduleEntity,
  SandboxScheduleType,
  SandboxScheduleUpdateInput,
} from './types';

declare global {
  interface Window {
    __GUEST_SANDBOX__?: GuestSandboxStore;
  }
}

function generateSandboxId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function collectSandboxDescendantFolderIds(
  folders: SandboxFolderEntity[],
  rootId: string,
): Set<string> {
  const result = new Set<string>([rootId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const folder of folders) {
      if (
        folder.parentId &&
        result.has(folder.parentId) &&
        !result.has(folder.id)
      ) {
        result.add(folder.id);
        expanded = true;
      }
    }
  }
  return result;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' ? (val as Record<string, unknown>) : null;
}

function mapServerFolders(raw: unknown): SandboxFolderEntity[] {
  const obj = asRecord(raw);
  const list = Array.isArray(obj?.items) ? obj.items : Array.isArray(raw) ? raw : [];
  return list
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null && typeof item.id === 'string')
    .map((item) => ({
      id: String(item.id),
      parentId: typeof item.parentId === 'string' ? item.parentId : null,
      name: typeof item.name === 'string' ? item.name : '새 폴더',
    }));
}

function extractServerTagName(raw: unknown): string | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed || null;
  }
  const obj = asRecord(raw);
  if (obj && typeof obj.name === 'string') {
    const trimmed = obj.name.trim();
    return trimmed || null;
  }
  return null;
}

function mapServerNotes(raw: unknown): SandboxNoteEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null && typeof item.id === 'string')
    .map((item) => ({
      id: String(item.id),
      title: typeof item.title === 'string' ? item.title : '제목 없음',
      content:
        typeof item.body === 'string'
          ? item.body
          : typeof item.content === 'string'
            ? item.content
            : '',
      folderId: typeof item.folderId === 'string' ? item.folderId : null,
      tags: Array.isArray(item.tags)
        ? item.tags
            .map(extractServerTagName)
            .filter((t): t is string => t !== null)
        : [],
      updatedAt:
        typeof item.updatedAt === 'string'
          ? item.updatedAt
          : new Date().toISOString(),
    }));
}

function mapServerFeedChannels(raw: unknown): SandboxFeedChannelEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null && typeof item.id === 'string')
    .map((item) => {
      const status =
        item.status === 'ACTIVE' ||
        item.status === 'SYNCING' ||
        item.status === 'ERROR' ||
        item.status === 'PAUSED'
          ? item.status
          : 'ACTIVE';
      return {
        id: String(item.id),
        title: typeof item.title === 'string' ? item.title : '샘플 피드',
        feedUrl:
          typeof item.url === 'string'
            ? item.url
            : typeof item.feedUrl === 'string'
              ? item.feedUrl
              : '',
        status,
        lastSuccessAt:
          typeof item.lastSuccessAt === 'string' ? item.lastSuccessAt : null,
      };
    });
}

function mapServerFeedItems(raw: unknown): SandboxFeedItemEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null && typeof item.id === 'string')
    .map((item) => {
      const contentStatus =
        item.contentStatus === 'SUMMARY' ||
        item.contentStatus === 'EXTRACTED' ||
        item.contentStatus === 'FAILED'
          ? item.contentStatus
          : typeof item.content === 'string' && item.content.trim()
            ? 'EXTRACTED'
            : 'SUMMARY';
      return {
        id: String(item.id),
        sourceId: typeof item.sourceId === 'string' ? item.sourceId : '',
        title: typeof item.title === 'string' ? item.title : '아티클',
        summary: typeof item.summary === 'string' ? item.summary : '',
        url: typeof item.url === 'string' ? item.url : '',
        classification:
          item.classification === 'PRIORITY' || item.classification === 'EXCLUDED'
            ? item.classification
            : 'NORMAL',
        isRead: Boolean(item.isRead),
        isStarred: Boolean(item.isStarred),
        publishedAt:
          typeof item.collectedAt === 'string'
            ? item.collectedAt
            : typeof item.publishedAt === 'string'
              ? item.publishedAt
              : new Date().toISOString(),
        content: typeof item.content === 'string' ? item.content : null,
        contentStatus,
        score: typeof item.score === 'number' ? item.score : 0,
        matchedKeywords: Array.isArray(item.matchedKeywords)
          ? item.matchedKeywords.filter((k): k is string => typeof k === 'string')
          : [],
      };
    });
}

function mapServerFilterRules(raw: unknown): SandboxFilterRuleEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter(
      (item): item is Record<string, unknown> =>
        item !== null && typeof item.id === 'string',
    )
    .map((item) => {
      const ruleType = item.ruleType === 'EXCLUDE' ? 'EXCLUDE' : 'INCLUDE';
      const weight =
        ruleType === 'EXCLUDE'
          ? 0
          : typeof item.weight === 'number' && Number.isFinite(item.weight)
            ? Math.min(10, Math.max(1, Math.round(item.weight)))
            : 5;
      return {
        id: String(item.id),
        keyword: typeof item.keyword === 'string' ? item.keyword : '',
        ruleType,
        weight,
        isActive: item.isActive === undefined ? true : Boolean(item.isActive),
      };
    });
}

function normalizeScheduleType(raw: unknown): SandboxScheduleType {
  if (
    raw === 'subscription' ||
    raw === 'RECURRING_PAYMENT'
  ) {
    return 'subscription';
  }
  if (raw === 'expiry' || raw === 'EXPIRATION') {
    return 'expiry';
  }
  if (raw === 'dday' || raw === 'SINGLE_DATE') {
    return 'dday';
  }
  return 'dday';
}

function normalizeCycleUnit(raw: unknown): SandboxCycleUnit | undefined {
  if (raw === 'WEEK' || raw === 'MONTH' || raw === 'YEAR') {
    return raw;
  }
  return undefined;
}

function formatSandboxAmountLabel(
  amountKrw: number | undefined,
  cycleUnit: SandboxCycleUnit | undefined,
  cycleInterval: number | undefined,
): string | undefined {
  if (amountKrw === undefined) {
    return undefined;
  }
  const formatted = `${Math.max(0, Math.round(amountKrw)).toLocaleString('ko-KR')}원`;
  const interval = Math.max(1, cycleInterval ?? 1);
  if (cycleUnit === 'YEAR') {
    return `연 ${formatted}`;
  }
  if (cycleUnit === 'WEEK') {
    return `주 ${formatted}`;
  }
  if (interval > 1) {
    return `${interval}개월 ${formatted}`;
  }
  return `월 ${formatted}`;
}

function mapServerSchedules(raw: unknown): SandboxScheduleEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter(
      (item): item is Record<string, unknown> =>
        item !== null && typeof item.id === 'string',
    )
    .map((item) => {
      const def = asRecord(item.definition);
      const scheduleType = normalizeScheduleType(
        def?.scheduleType ?? item.type ?? item.scheduleType,
      );
      const targetDate =
        typeof item.targetDate === 'string'
          ? item.targetDate
          : typeof def?.baseDate === 'string'
            ? def.baseDate
            : '2026-12-31';
      const baseDate =
        typeof def?.baseDate === 'string'
          ? def.baseDate
          : typeof item.baseDate === 'string'
            ? item.baseDate
            : targetDate;
      const amountKrw =
        typeof def?.amountKrw === 'number'
          ? def.amountKrw
          : typeof item.amountKrw === 'number'
            ? item.amountKrw
            : undefined;
      const cycleUnit = normalizeCycleUnit(def?.cycleUnit ?? item.cycleUnit);
      const cycleInterval =
        typeof def?.cycleInterval === 'number'
          ? def.cycleInterval
          : typeof item.cycleInterval === 'number'
            ? item.cycleInterval
            : undefined;
      const rawDaysBefore = def?.daysBefore ?? item.daysBefore;
      const daysBefore = Array.isArray(rawDaysBefore)
        ? rawDaysBefore.filter((d): d is number => typeof d === 'number')
        : undefined;

      return {
        id: String(item.id),
        title:
          typeof def?.title === 'string'
            ? def.title
            : typeof item.title === 'string'
              ? item.title
              : '일정',
        type: scheduleType,
        targetDate,
        amountLabel:
          typeof item.amountLabel === 'string'
            ? item.amountLabel
            : formatSandboxAmountLabel(amountKrw, cycleUnit, cycleInterval),
        category:
          typeof def?.category === 'string'
            ? def.category
            : typeof item.category === 'string'
              ? item.category
              : undefined,
        baseDate,
        daysBefore,
        isActive:
          typeof def?.isActive === 'boolean'
            ? def.isActive
            : typeof item.isActive === 'boolean'
              ? item.isActive
              : true,
        amountKrw,
        cycleUnit,
        cycleInterval,
        annualRepeat:
          typeof def?.annualRepeat === 'boolean'
            ? def.annualRepeat
            : typeof item.annualRepeat === 'boolean'
              ? item.annualRepeat
              : undefined,
        version: typeof item.version === 'number' ? item.version : 1,
      };
    });
}

function mapServerNotifications(raw: unknown): SandboxNotificationEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter(
      (item): item is Record<string, unknown> =>
        item !== null && typeof item.id === 'string',
    )
    .map((item) => ({
      id: String(item.id),
      title: typeof item.title === 'string' ? item.title : '알림',
      message: typeof item.message === 'string' ? item.message : '',
      isRead: Boolean(item.isRead),
      createdAt:
        typeof item.createdAt === 'string'
          ? item.createdAt
          : new Date().toISOString(),
      scheduleItemId:
        typeof item.scheduleItemId === 'string'
          ? item.scheduleItemId
          : undefined,
      targetDate:
        typeof item.targetDate === 'string' ? item.targetDate : undefined,
      daysBefore:
        typeof item.daysBefore === 'number' ? item.daysBefore : undefined,
      targetRoute:
        typeof item.targetRoute === 'string' ? item.targetRoute : undefined,
      isCatchup:
        typeof item.isCatchup === 'boolean' ? item.isCatchup : undefined,
    }));
}

function mapServerAiMessages(raw: unknown): SandboxAiMessageEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null && typeof item.id === 'string')
    .map((item) => {
      const normalizedRole =
        typeof item.role === 'string' ? item.role.trim().toLowerCase() : '';
      return {
        id: String(item.id),
        role: normalizedRole === 'user' ? 'user' : 'assistant',
        content:
          typeof item.content === 'string'
            ? item.content
            : typeof item.text === 'string'
              ? item.text
              : '',
        createdAt:
          typeof item.createdAt === 'string'
            ? item.createdAt
            : new Date().toISOString(),
      };
    });
}

/**
 * FE-005 / ADR-0007 인메모리 방문자 샌드박스(GuestSandboxStore) 팩토리
 * - localStorage, sessionStorage, IndexedDB에 어떠한 데이터도 기록하지 않고 순수 메모리에서만 관리한다.
 */
export function createGuestSandboxStore(initialIsGuest = false): GuestSandboxStore {
  let snapshot: GuestSandboxSnapshot = createInitialSandboxSeed(initialIsGuest);
  const listeners = new Set<() => void>();

  const commit = (next: GuestSandboxSnapshot) => {
    snapshot = {
      ...next,
      revision: snapshot.revision + 1,
    };
    for (const listener of Array.from(listeners)) {
      listener();
    }
  };

  return {
    getSnapshot: () => snapshot,

    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    setGuestMode: (isGuest) => {
      if (snapshot.isGuest === isGuest) {
        return;
      }
      commit({
        ...snapshot,
        isGuest,
      });
    },

    resetToInitialSeed: () => {
      commit(createInitialSandboxSeed(snapshot.isGuest));
    },

    applyServerSample: (space: SampleSpace, payload: unknown) => {
      const root = asRecord(payload);
      if (!root) {
        return;
      }
      const data = asRecord(root.data) ?? root;
      const sampleVersion =
        typeof root.sampleVersion === 'string'
          ? root.sampleVersion
          : snapshot.sampleVersion;

      if (space === 'notes') {
        const folders = mapServerFolders(data.folders);
        const notes = mapServerNotes(data.documents);
        commit({
          ...snapshot,
          sampleVersion,
          isHydratedFromServer: true,
          folders: folders.length > 0 ? folders : snapshot.folders,
          notes: notes.length > 0 ? notes : snapshot.notes,
        });
        return;
      }

      if (space === 'feeds') {
        const feeds = mapServerFeedChannels(data.sources);
        const feedItems = mapServerFeedItems(data.items);
        const filterRules = mapServerFilterRules(data.rules);
        commit({
          ...snapshot,
          sampleVersion,
          isHydratedFromServer: true,
          feeds: feeds.length > 0 ? feeds : snapshot.feeds,
          feedItems: feedItems.length > 0 ? feedItems : snapshot.feedItems,
          filterRules:
            filterRules.length > 0 ? filterRules : snapshot.filterRules,
        });
        return;
      }

      if (space === 'management') {
        const schedules = mapServerSchedules(data.items);
        const notifications = mapServerNotifications(data.notifications);
        commit({
          ...snapshot,
          sampleVersion,
          isHydratedFromServer: true,
          schedules: schedules.length > 0 ? schedules : snapshot.schedules,
          notifications:
            notifications.length > 0 ? notifications : snapshot.notifications,
        });
        return;
      }

      if (space === 'ai') {
        const aiMessages = mapServerAiMessages(data.messages);
        commit({
          ...snapshot,
          sampleVersion,
          isHydratedFromServer: true,
          aiMessages: aiMessages.length > 0 ? aiMessages : snapshot.aiMessages,
        });
        return;
      }

      if (space === 'home') {
        const unwrapHomeData = (field: unknown): unknown => {
          const rec = asRecord(field);
          if (rec && rec.status === 'SUCCESS') {
            return rec.data;
          }
          return field;
        };

        const rawDocs =
          unwrapHomeData(data.recentDocuments) ?? unwrapHomeData(data.documents);
        const notes = mapServerNotes(rawDocs);

        const rawUpcoming = unwrapHomeData(data.upcomingSchedules);
        const rawOverdue = unwrapHomeData(data.overdueSchedules);
        const mergedScheduleRaw =
          Array.isArray(rawUpcoming) || Array.isArray(rawOverdue)
            ? [
                ...(Array.isArray(rawUpcoming) ? rawUpcoming : []),
                ...(Array.isArray(rawOverdue) ? rawOverdue : []),
              ]
            : unwrapHomeData(data.items);
        const schedules = mapServerSchedules(mergedScheduleRaw);

        const rawNotis =
          unwrapHomeData(data.unreadNotifications) ??
          unwrapHomeData(data.notifications);
        const notifications = mapServerNotifications(rawNotis);

        commit({
          ...snapshot,
          sampleVersion,
          isHydratedFromServer: true,
          notes: notes.length > 0 ? notes : snapshot.notes,
          schedules: schedules.length > 0 ? schedules : snapshot.schedules,
          notifications:
            notifications.length > 0 ? notifications : snapshot.notifications,
        });
        return;
      }

      commit({
        ...snapshot,
        sampleVersion,
        isHydratedFromServer: true,
      });
    },

    createFolder: (name: string, parentId?: string | null) => {
      const created: SandboxFolderEntity = {
        id: generateSandboxId('sandbox-folder'),
        parentId: parentId ?? null,
        name: name.trim() || '새 폴더',
      };
      commit({
        ...snapshot,
        folders: [...snapshot.folders, created],
      });
      return created;
    },

    updateFolder: (
      id: string,
      data: { name: string; parentId?: string | null },
    ) => {
      const target = snapshot.folders.find((f) => f.id === id);
      if (!target) {
        return null;
      }
      const nextParentId =
        data.parentId !== undefined ? data.parentId : target.parentId;
      const forbiddenParents = collectSandboxDescendantFolderIds(
        snapshot.folders,
        id,
      );
      const safeParentId =
        nextParentId && forbiddenParents.has(nextParentId)
          ? target.parentId
          : nextParentId ?? null;

      let updated: SandboxFolderEntity | null = null;
      const nextFolders = snapshot.folders.map((folder) => {
        if (folder.id !== id) {
          return folder;
        }
        updated = {
          ...folder,
          name: data.name.trim() || folder.name,
          parentId: safeParentId,
        };
        return updated;
      });
      if (!updated) {
        return null;
      }
      commit({
        ...snapshot,
        folders: nextFolders,
      });
      return updated;
    },

    deleteFolder: (id: string) => {
      const idsToDelete = collectSandboxDescendantFolderIds(
        snapshot.folders,
        id,
      );
      const nextFolders = snapshot.folders.filter(
        (folder) => !idsToDelete.has(folder.id),
      );
      if (nextFolders.length === snapshot.folders.length) {
        return;
      }
      const nextNotes = snapshot.notes.map((note) =>
        note.folderId && idsToDelete.has(note.folderId)
          ? { ...note, folderId: null }
          : note,
      );
      commit({
        ...snapshot,
        folders: nextFolders,
        notes: nextNotes,
      });
    },

    createNote: (data: SandboxNoteCreateInput) => {
      const newNote: SandboxNoteEntity = {
        id: generateSandboxId('sandbox-note'),
        title: data.title,
        content: data.content,
        folderId: data.folderId ?? null,
        tags: [...(data.tags ?? [])],
        updatedAt: new Date().toISOString(),
      };
      commit({
        ...snapshot,
        notes: [newNote, ...snapshot.notes],
      });
      return newNote;
    },

    updateNote: (id: string, data: SandboxNoteUpdateInput) => {
      let updated: SandboxNoteEntity | null = null;
      const nextNotes = snapshot.notes.map((note) => {
        if (note.id !== id) {
          return note;
        }
        updated = {
          ...note,
          ...data,
          tags: data.tags !== undefined ? [...data.tags] : note.tags,
          updatedAt: new Date().toISOString(),
        };
        return updated;
      });
      if (!updated) {
        return null;
      }
      commit({
        ...snapshot,
        notes: nextNotes,
      });
      return updated;
    },

    deleteNote: (id: string) => {
      const nextNotes = snapshot.notes.filter((note) => note.id !== id);
      if (nextNotes.length === snapshot.notes.length) {
        return;
      }
      commit({
        ...snapshot,
        notes: nextNotes,
      });
    },

    searchNotes: (query: string) => {
      const trimmed = query.trim().toLowerCase();
      if (!trimmed) {
        return snapshot.notes;
      }
      return snapshot.notes.filter(
        (note) =>
          note.title.toLowerCase().includes(trimmed) ||
          note.content.toLowerCase().includes(trimmed) ||
          note.tags.some((tag) => tag.toLowerCase().includes(trimmed)),
      );
    },

    markFeedAsRead: (itemId: string) => {
      let changed = false;
      const nextItems = snapshot.feedItems.map((item) => {
        if (item.id === itemId && !item.isRead) {
          changed = true;
          return { ...item, isRead: true };
        }
        return item;
      });
      if (changed) {
        commit({
          ...snapshot,
          feedItems: nextItems,
        });
      }
    },

    setFeedRead: (itemId: string, isRead: boolean) => {
      let changed = false;
      const nextItems = snapshot.feedItems.map((item) => {
        if (item.id === itemId && item.isRead !== isRead) {
          changed = true;
          return { ...item, isRead };
        }
        return item;
      });
      if (changed) {
        commit({
          ...snapshot,
          feedItems: nextItems,
        });
      }
    },

    markAllFeedsAsRead: () => {
      const hasUnread = snapshot.feedItems.some((item) => !item.isRead);
      if (!hasUnread) {
        return;
      }
      commit({
        ...snapshot,
        feedItems: snapshot.feedItems.map((item) => ({
          ...item,
          isRead: true,
        })),
      });
    },

    markFilteredFeedsAsRead: (
      predicate: (item: SandboxFeedItemEntity) => boolean,
    ) => {
      let updatedCount = 0;
      const nextItems = snapshot.feedItems.map((item) => {
        if (!item.isRead && predicate(item)) {
          updatedCount += 1;
          return { ...item, isRead: true };
        }
        return item;
      });
      if (updatedCount > 0) {
        commit({
          ...snapshot,
          feedItems: nextItems,
        });
      }
      return updatedCount;
    },

    toggleFeedStar: (itemId: string) => {
      let changed = false;
      const nextItems = snapshot.feedItems.map((item) => {
        if (item.id === itemId) {
          changed = true;
          return { ...item, isStarred: !item.isStarred };
        }
        return item;
      });
      if (changed) {
        commit({
          ...snapshot,
          feedItems: nextItems,
        });
      }
    },

    addFeedSource: (url: string, title?: string) => {
      let fallbackTitle = title?.trim() ?? '';
      if (!fallbackTitle) {
        try {
          fallbackTitle = new URL(url).hostname;
        } catch {
          fallbackTitle = '체험 피드 출처';
        }
      }
      const newSource: SandboxFeedChannelEntity = {
        id: generateSandboxId('sandbox-feed'),
        title: fallbackTitle,
        feedUrl: url.trim(),
        status: 'ACTIVE',
        lastSuccessAt: new Date().toISOString(),
      };
      commit({
        ...snapshot,
        feeds: [...snapshot.feeds, newSource],
      });
      return newSource;
    },

    toggleFeedSourceActive: (sourceId: string, isActive: boolean) => {
      let updated: SandboxFeedChannelEntity | null = null;
      const nextFeeds = snapshot.feeds.map((feed) => {
        if (feed.id !== sourceId) {
          return feed;
        }
        updated = {
          ...feed,
          status: isActive ? 'ACTIVE' : 'PAUSED',
        };
        return updated;
      });
      if (!updated) {
        return null;
      }
      commit({
        ...snapshot,
        feeds: nextFeeds,
      });
      return updated;
    },

    deleteFeedSource: (sourceId: string) => {
      const nextFeeds = snapshot.feeds.filter((feed) => feed.id !== sourceId);
      const nextItems = snapshot.feedItems.filter(
        (item) => item.sourceId !== sourceId,
      );
      if (
        nextFeeds.length === snapshot.feeds.length &&
        nextItems.length === snapshot.feedItems.length
      ) {
        return;
      }
      commit({
        ...snapshot,
        feeds: nextFeeds,
        feedItems: nextItems,
      });
    },

    createFilterRule: (rule: Omit<SandboxFilterRuleEntity, 'id'>) => {
      const created: SandboxFilterRuleEntity = {
        id: generateSandboxId('sandbox-rule'),
        keyword: rule.keyword.trim(),
        ruleType: rule.ruleType,
        weight: rule.ruleType === 'EXCLUDE' ? 0 : rule.weight,
        isActive: rule.isActive,
      };
      commit({
        ...snapshot,
        filterRules: [...snapshot.filterRules, created],
      });
      return created;
    },

    updateFilterRule: (
      id: string,
      rule: Omit<SandboxFilterRuleEntity, 'id'>,
    ) => {
      let updated: SandboxFilterRuleEntity | null = null;
      const nextRules = snapshot.filterRules.map((existing) => {
        if (existing.id !== id) {
          return existing;
        }
        updated = {
          id,
          keyword: rule.keyword.trim(),
          ruleType: rule.ruleType,
          weight: rule.ruleType === 'EXCLUDE' ? 0 : rule.weight,
          isActive: rule.isActive,
        };
        return updated;
      });
      if (!updated) {
        return null;
      }
      commit({
        ...snapshot,
        filterRules: nextRules,
      });
      return updated;
    },

    deleteFilterRule: (id: string) => {
      const nextRules = snapshot.filterRules.filter((rule) => rule.id !== id);
      if (nextRules.length === snapshot.filterRules.length) {
        return;
      }
      commit({
        ...snapshot,
        filterRules: nextRules,
      });
    },

    createSchedule: (data: SandboxScheduleCreateInput) => {
      const amountLabel =
        data.amountLabel ??
        formatSandboxAmountLabel(
          data.amountKrw,
          data.cycleUnit,
          data.cycleInterval,
        );
      const newSchedule: SandboxScheduleEntity = {
        id: generateSandboxId('sandbox-sched'),
        title: data.title,
        type: data.type,
        targetDate: data.targetDate,
        amountLabel,
        category: data.category,
        baseDate: data.baseDate ?? data.targetDate,
        daysBefore: data.daysBefore ? [...data.daysBefore] : undefined,
        isActive: data.isActive ?? true,
        amountKrw: data.amountKrw,
        cycleUnit: data.cycleUnit,
        cycleInterval: data.cycleInterval,
        annualRepeat: data.annualRepeat,
        version: 1,
      };
      commit({
        ...snapshot,
        schedules: [...snapshot.schedules, newSchedule],
      });
      return newSchedule;
    },

    updateSchedule: (id: string, data: SandboxScheduleUpdateInput) => {
      let updated: SandboxScheduleEntity | null = null;
      const nextSchedules = snapshot.schedules.map((item) => {
        if (item.id !== id) {
          return item;
        }
        const nextAmountKrw =
          data.amountKrw !== undefined ? data.amountKrw : item.amountKrw;
        const nextCycleUnit =
          data.cycleUnit !== undefined ? data.cycleUnit : item.cycleUnit;
        const nextCycleInterval =
          data.cycleInterval !== undefined
            ? data.cycleInterval
            : item.cycleInterval;
        const nextAmountLabel =
          data.amountLabel !== undefined
            ? data.amountLabel
            : data.amountKrw !== undefined ||
                data.cycleUnit !== undefined ||
                data.cycleInterval !== undefined
              ? formatSandboxAmountLabel(
                  nextAmountKrw,
                  nextCycleUnit,
                  nextCycleInterval,
                )
              : item.amountLabel;

        updated = {
          ...item,
          ...data,
          daysBefore:
            data.daysBefore !== undefined
              ? [...data.daysBefore]
              : item.daysBefore,
          amountLabel: nextAmountLabel,
          version: (item.version ?? 1) + 1,
        };
        return updated;
      });
      if (!updated) {
        return null;
      }
      commit({
        ...snapshot,
        schedules: nextSchedules,
      });
      return updated;
    },

    renewSchedule: (id: string, newDate: string) => {
      let renewed: SandboxScheduleEntity | null = null;
      const nextSchedules = snapshot.schedules.map((item) => {
        if (item.id !== id) {
          return item;
        }
        renewed = {
          ...item,
          baseDate: newDate,
          targetDate: newDate,
          version: (item.version ?? 1) + 1,
        };
        return renewed;
      });
      if (!renewed) {
        return null;
      }
      commit({
        ...snapshot,
        schedules: nextSchedules,
      });
      return renewed;
    },

    deleteSchedule: (id: string) => {
      const nextSchedules = snapshot.schedules.filter((item) => item.id !== id);
      if (nextSchedules.length === snapshot.schedules.length) {
        return;
      }
      commit({
        ...snapshot,
        schedules: nextSchedules,
      });
    },

    markNotificationAsRead: (id: string) => {
      let changed = false;
      const nextNotifications = snapshot.notifications.map((item) => {
        if (item.id === id && !item.isRead) {
          changed = true;
          return { ...item, isRead: true };
        }
        return item;
      });
      if (changed) {
        commit({
          ...snapshot,
          notifications: nextNotifications,
        });
      }
    },

    setNotificationRead: (id: string, isRead: boolean) => {
      let changed = false;
      const nextNotifications = snapshot.notifications.map((item) => {
        if (item.id === id && item.isRead !== isRead) {
          changed = true;
          return { ...item, isRead };
        }
        return item;
      });
      if (changed) {
        commit({
          ...snapshot,
          notifications: nextNotifications,
        });
      }
    },

    markAllNotificationsAsRead: () => {
      const hasUnread = snapshot.notifications.some((item) => !item.isRead);
      if (!hasUnread) {
        return;
      }
      commit({
        ...snapshot,
        notifications: snapshot.notifications.map((item) => ({
          ...item,
          isRead: true,
        })),
      });
    },

    appendAiSampleTurn: (prompt: string) => {
      const now = new Date().toISOString();
      const userMessage: SandboxAiMessageEntity = {
        id: generateSandboxId('sandbox-ai-user'),
        role: 'user',
        content: prompt,
        createdAt: now,
      };
      const assistantMessage: SandboxAiMessageEntity = {
        id: generateSandboxId('sandbox-ai-bot'),
        role: 'assistant',
        content: generateSampleAiReply(prompt),
        createdAt: now,
      };
      commit({
        ...snapshot,
        aiMessages: [...snapshot.aiMessages, userMessage, assistantMessage],
      });
      return { userMessage, assistantMessage };
    },

    resetAiMessages: () => {
      const initialSeed = createInitialSandboxSeed(snapshot.isGuest);
      commit({
        ...snapshot,
        aiMessages: initialSeed.aiMessages,
      });
    },
  };
}

export const guestSandboxStore = createGuestSandboxStore(false);

if (typeof window !== 'undefined') {
  window.__GUEST_SANDBOX__ = guestSandboxStore;
}
