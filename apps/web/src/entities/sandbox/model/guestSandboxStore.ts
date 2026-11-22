import {
  createInitialSandboxSeed,
  generateSampleAiReply,
} from './initialSeeds';
import type {
  GuestSandboxSnapshot,
  GuestSandboxStore,
  SampleSpace,
  SandboxAiMessageEntity,
  SandboxFeedChannelEntity,
  SandboxFeedItemEntity,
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

function mapServerNotes(raw: unknown): SandboxNoteEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null && typeof item.id === 'string')
    .map((item) => ({
      id: String(item.id),
      title: typeof item.title === 'string' ? item.title : '제목 없음',
      content: typeof item.content === 'string' ? item.content : '',
      folderId: typeof item.folderId === 'string' ? item.folderId : null,
      tags: Array.isArray(item.tags)
        ? item.tags.filter((t): t is string => typeof t === 'string')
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
    .map((item) => ({
      id: String(item.id),
      title: typeof item.title === 'string' ? item.title : '샘플 피드',
      feedUrl: typeof item.feedUrl === 'string' ? item.feedUrl : '',
    }));
}

function mapServerFeedItems(raw: unknown): SandboxFeedItemEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null && typeof item.id === 'string')
    .map((item) => ({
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
        typeof item.publishedAt === 'string'
          ? item.publishedAt
          : new Date().toISOString(),
    }));
}

function normalizeScheduleType(raw: unknown): SandboxScheduleType {
  if (raw === 'subscription' || raw === 'expiry' || raw === 'dday') {
    return raw;
  }
  return 'dday';
}

function mapServerSchedules(raw: unknown): SandboxScheduleEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null && typeof item.id === 'string')
    .map((item) => ({
      id: String(item.id),
      title: typeof item.title === 'string' ? item.title : '일정',
      type: normalizeScheduleType(item.type),
      targetDate:
        typeof item.targetDate === 'string' ? item.targetDate : '2026-12-31',
      amountLabel:
        typeof item.amountLabel === 'string' ? item.amountLabel : undefined,
    }));
}

function mapServerNotifications(raw: unknown): SandboxNotificationEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null && typeof item.id === 'string')
    .map((item) => ({
      id: String(item.id),
      title: typeof item.title === 'string' ? item.title : '알림',
      message: typeof item.message === 'string' ? item.message : '',
      isRead: Boolean(item.isRead),
      createdAt:
        typeof item.createdAt === 'string'
          ? item.createdAt
          : new Date().toISOString(),
    }));
}

function mapServerAiMessages(raw: unknown): SandboxAiMessageEntity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => item !== null && typeof item.id === 'string')
    .map((item) => ({
      id: String(item.id),
      role: item.role === 'user' ? 'user' : 'assistant',
      content: typeof item.content === 'string' ? item.content : '',
      createdAt:
        typeof item.createdAt === 'string'
          ? item.createdAt
          : new Date().toISOString(),
    }));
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
        commit({
          ...snapshot,
          sampleVersion,
          isHydratedFromServer: true,
          feeds: feeds.length > 0 ? feeds : snapshot.feeds,
          feedItems: feedItems.length > 0 ? feedItems : snapshot.feedItems,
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

      commit({
        ...snapshot,
        sampleVersion,
        isHydratedFromServer: true,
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

    createSchedule: (data: SandboxScheduleCreateInput) => {
      const newSchedule: SandboxScheduleEntity = {
        id: generateSandboxId('sandbox-sched'),
        title: data.title,
        type: data.type,
        targetDate: data.targetDate,
        amountLabel: data.amountLabel,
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
        updated = {
          ...item,
          ...data,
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
  };
}

export const guestSandboxStore = createGuestSandboxStore(false);

if (typeof window !== 'undefined') {
  window.__GUEST_SANDBOX__ = guestSandboxStore;
}
