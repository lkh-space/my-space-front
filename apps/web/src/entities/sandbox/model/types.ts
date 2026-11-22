export type SampleSpace = 'home' | 'notes' | 'feeds' | 'management' | 'ai';

export interface SandboxFolderEntity {
  id: string;
  parentId: string | null;
  name: string;
}

export interface SandboxNoteEntity {
  id: string;
  title: string;
  content: string;
  folderId: string | null;
  tags: string[];
  updatedAt: string;
}

export interface SandboxNoteCreateInput {
  title: string;
  content: string;
  folderId?: string | null;
  tags?: string[];
}

export interface SandboxNoteUpdateInput {
  title?: string;
  content?: string;
  folderId?: string | null;
  tags?: string[];
}

export interface SandboxFeedChannelEntity {
  id: string;
  title: string;
  feedUrl: string;
}

export interface SandboxFeedItemEntity {
  id: string;
  sourceId: string;
  title: string;
  summary: string;
  url: string;
  classification: 'NORMAL' | 'PRIORITY' | 'EXCLUDED';
  isRead: boolean;
  isStarred: boolean;
  publishedAt: string;
}

export type SandboxScheduleType = 'subscription' | 'expiry' | 'dday';

export type SandboxCycleUnit = 'WEEK' | 'MONTH' | 'YEAR';

export interface SandboxScheduleEntity {
  id: string;
  title: string;
  type: SandboxScheduleType;
  targetDate: string;
  amountLabel?: string;
  category?: string;
  baseDate?: string;
  daysBefore?: number[];
  isActive?: boolean;
  amountKrw?: number;
  cycleUnit?: SandboxCycleUnit;
  cycleInterval?: number;
  annualRepeat?: boolean;
  version?: number;
}

export interface SandboxScheduleCreateInput {
  title: string;
  type: SandboxScheduleType;
  targetDate: string;
  amountLabel?: string;
  category?: string;
  baseDate?: string;
  daysBefore?: number[];
  isActive?: boolean;
  amountKrw?: number;
  cycleUnit?: SandboxCycleUnit;
  cycleInterval?: number;
  annualRepeat?: boolean;
}

export interface SandboxScheduleUpdateInput {
  title?: string;
  type?: SandboxScheduleType;
  targetDate?: string;
  amountLabel?: string;
  category?: string;
  baseDate?: string;
  daysBefore?: number[];
  isActive?: boolean;
  amountKrw?: number;
  cycleUnit?: SandboxCycleUnit;
  cycleInterval?: number;
  annualRepeat?: boolean;
}

export interface SandboxNotificationEntity {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  scheduleItemId?: string;
  targetDate?: string;
  daysBefore?: number;
  targetRoute?: string;
  isCatchup?: boolean;
}

export interface SandboxAiMessageEntity {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface GuestSandboxSnapshot {
  isGuest: boolean;
  sampleVersion: string;
  isHydratedFromServer: boolean;
  revision: number;
  folders: SandboxFolderEntity[];
  notes: SandboxNoteEntity[];
  feeds: SandboxFeedChannelEntity[];
  feedItems: SandboxFeedItemEntity[];
  schedules: SandboxScheduleEntity[];
  notifications: SandboxNotificationEntity[];
  aiMessages: SandboxAiMessageEntity[];
}

export interface GuestSandboxStore {
  getSnapshot: () => GuestSandboxSnapshot;
  subscribe: (listener: () => void) => () => void;
  setGuestMode: (isGuest: boolean) => void;
  resetToInitialSeed: () => void;
  applyServerSample: (space: SampleSpace, payload: unknown) => void;
  createNote: (data: SandboxNoteCreateInput) => SandboxNoteEntity;
  updateNote: (
    id: string,
    data: SandboxNoteUpdateInput,
  ) => SandboxNoteEntity | null;
  deleteNote: (id: string) => void;
  searchNotes: (query: string) => SandboxNoteEntity[];
  markFeedAsRead: (itemId: string) => void;
  markAllFeedsAsRead: () => void;
  toggleFeedStar: (itemId: string) => void;
  createSchedule: (data: SandboxScheduleCreateInput) => SandboxScheduleEntity;
  updateSchedule: (
    id: string,
    data: SandboxScheduleUpdateInput,
  ) => SandboxScheduleEntity | null;
  renewSchedule: (id: string, newDate: string) => SandboxScheduleEntity | null;
  deleteSchedule: (id: string) => void;
  markNotificationAsRead: (id: string) => void;
  setNotificationRead: (id: string, isRead: boolean) => void;
  markAllNotificationsAsRead: () => void;
  appendAiSampleTurn: (prompt: string) => {
    userMessage: SandboxAiMessageEntity;
    assistantMessage: SandboxAiMessageEntity;
  };
}
