export type ScheduleType = 'RECURRING_PAYMENT' | 'EXPIRATION' | 'SINGLE_DATE';

export type ScheduleTab = 'subscription' | 'expiry' | 'dday';

export type BillingCycleUnit = 'WEEK' | 'MONTH' | 'YEAR';

export type ScheduleStatus =
  | 'PAUSED'
  | 'ACTIVE'
  | 'DUE_SOON'
  | 'DUE'
  | 'EXPIRED'
  | 'ELAPSED';

export interface BaseScheduleWrite {
  title: string;
  category: string;
  baseDate: string;
  daysBefore: number[];
  isActive: boolean;
}

export interface RecurringPaymentWrite extends BaseScheduleWrite {
  scheduleType: 'RECURRING_PAYMENT';
  amountKrw: number;
  cycleUnit: BillingCycleUnit;
  cycleInterval: number;
}

export interface ExpirationWrite extends BaseScheduleWrite {
  scheduleType: 'EXPIRATION';
}

export interface SingleDateWrite extends BaseScheduleWrite {
  scheduleType: 'SINGLE_DATE';
  annualRepeat: boolean;
}

export type ScheduleWrite =
  | RecurringPaymentWrite
  | ExpirationWrite
  | SingleDateWrite;

export interface ScheduleItem {
  id: string;
  definition: ScheduleWrite;
  targetDate: string;
  daysDifference: number;
  status: ScheduleStatus;
  version: number;
}

export interface SchedulePatch {
  expectedVersion: number;
  title?: string;
  category?: string;
  daysBefore?: number[];
  isActive?: boolean;
  amountKrw?: number;
  cycleUnit?: BillingCycleUnit;
  cycleInterval?: number;
  baseDate?: string;
  annualRepeat?: boolean;
}

export interface RenewalInput {
  expectedVersion: number;
  newDate: string;
}

export interface ScheduleOffsetMeta {
  currentPage: number;
  limit: number;
  totalCount: number;
  totalPages: number;
}

export interface SchedulesResponse {
  items: ScheduleItem[];
  meta: ScheduleOffsetMeta;
}

export interface ManagementSummary {
  monthlyTotalKrw: number;
}

export type CatchupStatus = 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface CatchupExecution {
  id: string;
  taskKey: string;
  fromAt: string | null;
  toAt: string;
  status: CatchupStatus;
  processedCount: number;
}

export interface CatchupExecutionsResponse {
  items: CatchupExecution[];
  meta: ScheduleOffsetMeta;
}

const VALID_STATUSES: ReadonlySet<ScheduleStatus> = new Set([
  'PAUSED',
  'ACTIVE',
  'DUE_SOON',
  'DUE',
  'EXPIRED',
  'ELAPSED',
]);

const VALID_CYCLE_UNITS: ReadonlySet<BillingCycleUnit> = new Set([
  'WEEK',
  'MONTH',
  'YEAR',
]);

export function tabToScheduleType(tab: ScheduleTab): ScheduleType {
  switch (tab) {
    case 'subscription':
      return 'RECURRING_PAYMENT';
    case 'expiry':
      return 'EXPIRATION';
    case 'dday':
      return 'SINGLE_DATE';
  }
}

export function scheduleTypeToTab(type: ScheduleType): ScheduleTab {
  switch (type) {
    case 'RECURRING_PAYMENT':
      return 'subscription';
    case 'EXPIRATION':
      return 'expiry';
    case 'SINGLE_DATE':
      return 'dday';
  }
}

export function parseScheduleTab(raw: string | null): ScheduleTab {
  if (raw === 'expiry' || raw === 'dday' || raw === 'subscription') {
    return raw;
  }
  return 'subscription';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeDaysBefore(raw: unknown): number[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<number>();
  for (const item of raw) {
    if (typeof item === 'number' && Number.isFinite(item) && item >= 0) {
      seen.add(Math.floor(item));
    }
  }
  return Array.from(seen).sort((a, b) => b - a);
}

function normalizeScheduleDefinition(raw: unknown): ScheduleWrite | null {
  const obj = asRecord(raw);
  if (!obj) {
    return null;
  }

  const scheduleType = obj.scheduleType;
  const title = typeof obj.title === 'string' ? obj.title : '제목 없는 일정';
  const category = typeof obj.category === 'string' ? obj.category : '기타';
  const baseDate =
    typeof obj.baseDate === 'string' && obj.baseDate.trim()
      ? obj.baseDate
      : '2026-12-31';
  const daysBefore = normalizeDaysBefore(obj.daysBefore);
  const isActive = obj.isActive === undefined ? true : Boolean(obj.isActive);

  if (scheduleType === 'RECURRING_PAYMENT') {
    const cycleUnit: BillingCycleUnit = VALID_CYCLE_UNITS.has(
      obj.cycleUnit as BillingCycleUnit,
    )
      ? (obj.cycleUnit as BillingCycleUnit)
      : 'MONTH';
    const rawInterval =
      typeof obj.cycleInterval === 'number' && Number.isFinite(obj.cycleInterval)
        ? Math.max(1, Math.floor(obj.cycleInterval))
        : 1;
    const cycleInterval = cycleUnit === 'MONTH' ? rawInterval : 1;
    const amountKrw =
      typeof obj.amountKrw === 'number' && Number.isFinite(obj.amountKrw)
        ? Math.max(0, Math.round(obj.amountKrw))
        : 0;

    return {
      scheduleType: 'RECURRING_PAYMENT',
      title,
      category,
      baseDate,
      daysBefore,
      isActive,
      amountKrw,
      cycleUnit,
      cycleInterval,
    };
  }

  if (scheduleType === 'EXPIRATION') {
    return {
      scheduleType: 'EXPIRATION',
      title,
      category,
      baseDate,
      daysBefore,
      isActive,
    };
  }

  if (scheduleType === 'SINGLE_DATE') {
    return {
      scheduleType: 'SINGLE_DATE',
      title,
      category,
      baseDate,
      daysBefore,
      isActive,
      annualRepeat: Boolean(obj.annualRepeat),
    };
  }

  return null;
}

export function normalizeScheduleItem(raw: unknown): ScheduleItem | null {
  const obj = asRecord(raw);
  if (!obj || typeof obj.id !== 'string' || !obj.id.trim()) {
    return null;
  }

  const definition = normalizeScheduleDefinition(obj.definition);
  if (!definition) {
    return null;
  }

  const targetDate =
    typeof obj.targetDate === 'string' && obj.targetDate.trim()
      ? obj.targetDate
      : definition.baseDate;

  const daysDifference =
    typeof obj.daysDifference === 'number' && Number.isFinite(obj.daysDifference)
      ? Math.trunc(obj.daysDifference)
      : 0;

  const status: ScheduleStatus = VALID_STATUSES.has(obj.status as ScheduleStatus)
    ? (obj.status as ScheduleStatus)
    : definition.isActive
      ? 'ACTIVE'
      : 'PAUSED';

  const version =
    typeof obj.version === 'number' && Number.isFinite(obj.version)
      ? Math.max(1, Math.floor(obj.version))
      : 1;

  return {
    id: obj.id,
    definition,
    targetDate,
    daysDifference,
    status,
    version,
  };
}

function normalizeOffsetMeta(
  raw: unknown,
  fallbackCount: number,
): ScheduleOffsetMeta {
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

  return {
    currentPage,
    limit,
    totalCount,
    totalPages,
  };
}

export function normalizeSchedulesResponse(raw: unknown): SchedulesResponse {
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items)
    ? obj.items
    : Array.isArray(raw)
      ? raw
      : [];

  const items = rawItems
    .map(normalizeScheduleItem)
    .filter((item): item is ScheduleItem => item !== null);

  return {
    items,
    meta: normalizeOffsetMeta(obj?.meta, items.length),
  };
}

export function normalizeManagementSummary(raw: unknown): ManagementSummary {
  const obj = asRecord(raw);
  const amount =
    typeof obj?.monthlyTotalKrw === 'number' &&
    Number.isFinite(obj.monthlyTotalKrw)
      ? Math.max(0, Math.round(obj.monthlyTotalKrw))
      : 0;

  return {
    monthlyTotalKrw: amount,
  };
}

export function normalizeCatchupExecutionsResponse(
  raw: unknown,
): CatchupExecutionsResponse {
  const obj = asRecord(raw);
  const rawItems = Array.isArray(obj?.items)
    ? obj.items
    : Array.isArray(raw)
      ? raw
      : [];

  const items: CatchupExecution[] = rawItems
    .map((entry) => asRecord(entry))
    .filter(
      (entry): entry is Record<string, unknown> =>
        entry !== null && typeof entry.id === 'string',
    )
    .map((entry) => {
      const status: CatchupStatus =
        entry.status === 'RUNNING' ||
        entry.status === 'COMPLETED' ||
        entry.status === 'FAILED'
          ? entry.status
          : 'COMPLETED';
      return {
        id: String(entry.id),
        taskKey: typeof entry.taskKey === 'string' ? entry.taskKey : 'unknown',
        fromAt: typeof entry.fromAt === 'string' ? entry.fromAt : null,
        toAt:
          typeof entry.toAt === 'string'
            ? entry.toAt
            : new Date().toISOString(),
        status,
        processedCount:
          typeof entry.processedCount === 'number' &&
          Number.isFinite(entry.processedCount)
            ? Math.max(0, Math.floor(entry.processedCount))
            : 0,
      };
    });

  return {
    items,
    meta: normalizeOffsetMeta(obj?.meta, items.length),
  };
}
