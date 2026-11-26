import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '../../entities/auth';
import {
  fetchSpaceSample,
  useGuestSandbox,
  type SandboxScheduleCreateInput,
  type SandboxScheduleEntity,
  type SandboxScheduleUpdateInput,
} from '../../entities/sandbox';
import {
  calculateActiveMonthlyTotalKrw,
  calculateMonthlyEquivalentKrw,
  computeScheduleDerivedState,
  confirmScheduleRenewal,
  createScheduleItem,
  deleteScheduleItem,
  formatCycleLabel,
  formatDaysDifference,
  formatKrw,
  getManagementSummary,
  listScheduleItems,
  parseScheduleTab,
  scheduleTypeToTab,
  tabToScheduleType,
  updateScheduleItem,
  type ScheduleItem,
  type SchedulePatch,
  type ScheduleStatus,
  type ScheduleTab,
  type ScheduleType,
  type ScheduleWrite,
} from '../../entities/schedule';
import { ApiError } from '../../shared/api';
import {
  Button,
  InlineCallout,
  ModalDialog,
  SegmentedControl,
  Skeleton,
  StateView,
  StatusBadge,
  useOnlineStatus,
  useOptionalToast,
  type StatusBadgeVariant,
} from '../../shared/ui';
import ScheduleFormModal from './ScheduleFormModal';
import ScheduleRenewalModal from './ScheduleRenewalModal';
import './schedules.css';

const PAGE_LIMIT = 20;
const GUEST_TOAST_MESSAGE = '체험 데이터가 임시 반영되었습니다. (서버 미저장)';

function parseAmountLabelFallback(label: string | undefined): number {
  if (!label) {
    return 0;
  }
  const digits = label.replace(/[^\d]/g, '');
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapSandboxScheduleToItem(entity: SandboxScheduleEntity): ScheduleItem {
  const baseDate = entity.baseDate ?? entity.targetDate;
  const daysBefore = entity.daysBefore ?? [7, 1];
  const isActive = entity.isActive ?? true;

  let definition: ScheduleWrite;
  if (entity.type === 'subscription') {
    definition = {
      scheduleType: 'RECURRING_PAYMENT',
      title: entity.title,
      category: entity.category ?? '구독',
      baseDate,
      daysBefore,
      isActive,
      amountKrw:
        entity.amountKrw ?? parseAmountLabelFallback(entity.amountLabel),
      cycleUnit: entity.cycleUnit ?? 'MONTH',
      cycleInterval: entity.cycleInterval ?? 1,
    };
  } else if (entity.type === 'expiry') {
    definition = {
      scheduleType: 'EXPIRATION',
      title: entity.title,
      category: entity.category ?? '만료',
      baseDate,
      daysBefore,
      isActive,
    };
  } else {
    definition = {
      scheduleType: 'SINGLE_DATE',
      title: entity.title,
      category: entity.category ?? '기념일',
      baseDate,
      daysBefore,
      isActive,
      annualRepeat: entity.annualRepeat ?? false,
    };
  }

  const derived = computeScheduleDerivedState(definition);
  return {
    id: entity.id,
    definition,
    targetDate: derived.targetDate,
    daysDifference: derived.daysDifference,
    status: derived.status,
    version: entity.version ?? 1,
  };
}

function toSandboxCreateInput(
  payload: ScheduleWrite,
): SandboxScheduleCreateInput {
  const derived = computeScheduleDerivedState(payload);
  const common: SandboxScheduleCreateInput = {
    title: payload.title,
    type: scheduleTypeToTab(payload.scheduleType),
    targetDate: derived.targetDate,
    category: payload.category,
    baseDate: payload.baseDate,
    daysBefore: payload.daysBefore,
    isActive: payload.isActive,
  };

  if (payload.scheduleType === 'RECURRING_PAYMENT') {
    return {
      ...common,
      amountKrw: payload.amountKrw,
      cycleUnit: payload.cycleUnit,
      cycleInterval: payload.cycleInterval,
    };
  }
  if (payload.scheduleType === 'SINGLE_DATE') {
    return {
      ...common,
      annualRepeat: payload.annualRepeat,
    };
  }
  return common;
}

function toSandboxUpdateInput(
  existing: ScheduleItem,
  patch: SchedulePatch,
): SandboxScheduleUpdateInput {
  const nextBaseDate = patch.baseDate ?? existing.definition.baseDate;
  const nextDaysBefore = patch.daysBefore ?? existing.definition.daysBefore;
  const nextIsActive = patch.isActive ?? existing.definition.isActive;
  const nextTitle = patch.title ?? existing.definition.title;
  const nextCategory = patch.category ?? existing.definition.category;

  let mergedDef: ScheduleWrite;
  if (existing.definition.scheduleType === 'RECURRING_PAYMENT') {
    mergedDef = {
      scheduleType: 'RECURRING_PAYMENT',
      title: nextTitle,
      category: nextCategory,
      baseDate: nextBaseDate,
      daysBefore: nextDaysBefore,
      isActive: nextIsActive,
      amountKrw: patch.amountKrw ?? existing.definition.amountKrw,
      cycleUnit: patch.cycleUnit ?? existing.definition.cycleUnit,
      cycleInterval: patch.cycleInterval ?? existing.definition.cycleInterval,
    };
  } else if (existing.definition.scheduleType === 'EXPIRATION') {
    mergedDef = {
      scheduleType: 'EXPIRATION',
      title: nextTitle,
      category: nextCategory,
      baseDate: nextBaseDate,
      daysBefore: nextDaysBefore,
      isActive: nextIsActive,
    };
  } else {
    mergedDef = {
      scheduleType: 'SINGLE_DATE',
      title: nextTitle,
      category: nextCategory,
      baseDate: nextBaseDate,
      daysBefore: nextDaysBefore,
      isActive: nextIsActive,
      annualRepeat: patch.annualRepeat ?? existing.definition.annualRepeat,
    };
  }

  const derived = computeScheduleDerivedState(mergedDef);
  return {
    title: mergedDef.title,
    category: mergedDef.category,
    baseDate: mergedDef.baseDate,
    targetDate: derived.targetDate,
    daysBefore: mergedDef.daysBefore,
    isActive: mergedDef.isActive,
    amountKrw:
      mergedDef.scheduleType === 'RECURRING_PAYMENT'
        ? mergedDef.amountKrw
        : undefined,
    cycleUnit:
      mergedDef.scheduleType === 'RECURRING_PAYMENT'
        ? mergedDef.cycleUnit
        : undefined,
    cycleInterval:
      mergedDef.scheduleType === 'RECURRING_PAYMENT'
        ? mergedDef.cycleInterval
        : undefined,
    annualRepeat:
      mergedDef.scheduleType === 'SINGLE_DATE'
        ? mergedDef.annualRepeat
        : undefined,
  };
}

function getStatusBadgeInfo(status: ScheduleStatus): {
  label: string;
  variant: StatusBadgeVariant;
  icon: string;
} {
  switch (status) {
    case 'PAUSED':
      return { label: '일시중지', variant: 'neutral', icon: 'pause_circle' };
    case 'EXPIRED':
      return { label: '만료됨', variant: 'danger', icon: 'error' };
    case 'ELAPSED':
      return { label: '경과', variant: 'neutral', icon: 'history' };
    case 'DUE':
      return { label: '오늘 예정', variant: 'danger', icon: 'alarm_on' };
    case 'DUE_SOON':
      return { label: '임박', variant: 'warning', icon: 'schedule' };
    case 'ACTIVE':
      return { label: '활성', variant: 'success', icon: 'check_circle' };
  }
}

function getTabTitle(tab: ScheduleTab): string {
  switch (tab) {
    case 'subscription':
      return '정기 결제 구독';
    case 'expiry':
      return '고정 만료';
    case 'dday':
      return '기념일·D-day';
  }
}

function isVersionConflictError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.code === 'ERR_SCHEDULE_VERSION_CONFLICT' || err.statusCode === 409)
  );
}

export const SchedulesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseScheduleTab(searchParams.get('tab'));
  const selectedYear = searchParams.get('year') ?? 'all';
  const modalParam = searchParams.get('modal');
  const modalTypeParam = searchParams.get('type');

  const { isGuest, isOwner, sessionGeneration } = useCurrentUser();
  const isOnline = useOnlineStatus();
  const toast = useOptionalToast();
  const sandbox = useGuestSandbox();

  const [page, setPage] = useState<number>(1);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [ownerItems, setOwnerItems] = useState<ScheduleItem[]>([]);
  const [ownerMeta, setOwnerMeta] = useState({
    currentPage: 1,
    limit: PAGE_LIMIT,
    totalCount: 0,
    totalPages: 0,
  });
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [listError, setListError] = useState<string | null>(null);

  const [monthlySummaryKrw, setMonthlySummaryKrw] = useState<number | null>(
    null,
  );
  const [isLoadingSummary, setIsLoadingSummary] = useState<boolean>(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [formModalState, setFormModalState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    initialType: ScheduleType;
    editingItem: ScheduleItem | null;
  }>({
    isOpen: false,
    mode: 'create',
    initialType: tabToScheduleType(activeTab),
    editingItem: null,
  });
  const [isFormSubmitting, setIsFormSubmitting] = useState(false);
  const [formSubmitError, setFormSubmitError] = useState<string | null>(null);
  const [formVersionConflict, setFormVersionConflict] = useState(false);
  const [formConflictLatestItem, setFormConflictLatestItem] =
    useState<ScheduleItem | null>(null);

  const [renewalItem, setRenewalItem] = useState<ScheduleItem | null>(null);
  const [isRenewSubmitting, setIsRenewSubmitting] = useState(false);
  const [renewSubmitError, setRenewSubmitError] = useState<string | null>(null);
  const [renewVersionConflict, setRenewVersionConflict] = useState(false);
  const [renewConflictLatestItem, setRenewConflictLatestItem] =
    useState<ScheduleItem | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ScheduleItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const sessionGenRef = useRef(sessionGeneration);
  sessionGenRef.current = sessionGeneration;
  const listControllerRef = useRef<AbortController | null>(null);
  const summaryControllerRef = useRef<AbortController | null>(null);
  const sampleHydratedAttemptedRef = useRef(false);

  const loadOwnerList = useCallback(
    async (tab: ScheduleTab, targetPage: number) => {
      if (!isOwner) {
        return;
      }

      listControllerRef.current?.abort();
      const controller = new AbortController();
      listControllerRef.current = controller;

      const capturedGen = sessionGenRef.current;
      setIsLoadingList(true);
      setListError(null);

      try {
        const result = await listScheduleItems(
          {
            page: targetPage,
            limit: PAGE_LIMIT,
            scheduleType: tabToScheduleType(tab),
          },
          controller.signal,
        );
        if (
          controller.signal.aborted ||
          sessionGenRef.current !== capturedGen
        ) {
          return;
        }
        setOwnerItems(result.items);
        setOwnerMeta(result.meta);
      } catch (err) {
        if (
          controller.signal.aborted ||
          sessionGenRef.current !== capturedGen
        ) {
          return;
        }
        setListError(
          err instanceof Error
            ? err.message
            : '일정·구독 목록을 불러오는 데 실패했습니다.',
        );
      } finally {
        if (
          !controller.signal.aborted &&
          sessionGenRef.current === capturedGen
        ) {
          setIsLoadingList(false);
        }
      }
    },
    [isOwner],
  );

  const loadOwnerSummary = useCallback(async () => {
    if (!isOwner) {
      return;
    }

    summaryControllerRef.current?.abort();
    const controller = new AbortController();
    summaryControllerRef.current = controller;

    const capturedGen = sessionGenRef.current;
    setIsLoadingSummary(true);
    setSummaryError(null);

    try {
      const result = await getManagementSummary(controller.signal);
      if (
        controller.signal.aborted ||
        sessionGenRef.current !== capturedGen
      ) {
        return;
      }
      setMonthlySummaryKrw(result.monthlyTotalKrw);
    } catch (err) {
      if (
        controller.signal.aborted ||
        sessionGenRef.current !== capturedGen
      ) {
        return;
      }
      setSummaryError(
        err instanceof Error
          ? err.message
          : '월 환산 구독 합계를 불러오지 못했습니다.',
      );
    } finally {
      if (
        !controller.signal.aborted &&
        sessionGenRef.current === capturedGen
      ) {
        setIsLoadingSummary(false);
      }
    }
  }, [isOwner]);

  // OWNER 목록 로드
  useEffect(() => {
    if (!isOwner) {
      return;
    }

    void loadOwnerList(activeTab, page);

    return () => {
      listControllerRef.current?.abort();
    };
  }, [isOwner, activeTab, page, loadOwnerList]);

  // OWNER 월 환산 요약 로드
  useEffect(() => {
    if (!isOwner) {
      return;
    }

    void loadOwnerSummary();

    return () => {
      summaryControllerRef.current?.abort();
    };
  }, [isOwner, loadOwnerSummary]);

  // GUEST 초기 서버 샘플 하이드레이션 1회 시도 (실패해도 번들 시드 유지)
  useEffect(() => {
    if (!isGuest || isOwner || sampleHydratedAttemptedRef.current) {
      return;
    }
    if (sandbox.isHydratedFromServer) {
      return;
    }
    sampleHydratedAttemptedRef.current = true;
    const capturedGen = sessionGenRef.current;

    void fetchSpaceSample('management')
      .then((payload) => {
        if (sessionGenRef.current === capturedGen) {
          sandbox.store.applyServerSample('management', payload);
        }
      })
      .catch(() => {
        // 샘플 API 실패 시 번들 시드 유지
      });
  }, [isGuest, isOwner, sandbox.isHydratedFromServer, sandbox.store]);

  // 딥링크 ?modal=schedule-form&type=... 자동 오픈 처리
  useEffect(() => {
    if (modalParam !== 'schedule-form') {
      return;
    }
    const resolvedTab = parseScheduleTab(modalTypeParam ?? activeTab);
    setFormSubmitError(null);
    setFormVersionConflict(false);
    setFormModalState({
      isOpen: true,
      mode: 'create',
      initialType: tabToScheduleType(resolvedTab),
      editingItem: null,
    });
  }, [modalParam, modalTypeParam, activeTab]);

  const sandboxAllItems = useMemo(
    () => sandbox.schedules.map(mapSandboxScheduleToItem),
    [sandbox.schedules],
  );

  const tabItems = useMemo(() => {
    const targetScheduleType = tabToScheduleType(activeTab);
    if (isGuest && !isOwner) {
      return sandboxAllItems.filter(
        (item) => item.definition.scheduleType === targetScheduleType,
      );
    }
    return ownerItems;
  }, [isGuest, isOwner, activeTab, sandboxAllItems, ownerItems]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const item of tabItems) {
      const yearPart = item.targetDate.slice(0, 4);
      if (/^\d{4}$/.test(yearPart)) {
        years.add(yearPart);
      }
    }
    return Array.from(years).sort();
  }, [tabItems]);

  const filteredItems = useMemo(() => {
    const trimmedQuery = searchQuery.trim().toLowerCase();
    return tabItems.filter((item) => {
      if (selectedYear !== 'all' && !item.targetDate.startsWith(selectedYear)) {
        return false;
      }
      if (!trimmedQuery) {
        return true;
      }
      return (
        item.definition.title.toLowerCase().includes(trimmedQuery) ||
        item.definition.category.toLowerCase().includes(trimmedQuery)
      );
    });
  }, [tabItems, selectedYear, searchQuery]);

  const effectiveMonthlyTotalKrw = useMemo(() => {
    if (isGuest && !isOwner) {
      return calculateActiveMonthlyTotalKrw(sandboxAllItems);
    }
    return monthlySummaryKrw;
  }, [isGuest, isOwner, sandboxAllItems, monthlySummaryKrw]);

  const urgentCount = useMemo(
    () =>
      tabItems.filter(
        (item) =>
          item.status === 'EXPIRED' ||
          item.status === 'DUE' ||
          item.status === 'DUE_SOON',
      ).length,
    [tabItems],
  );

  const activeCount = useMemo(
    () => tabItems.filter((item) => item.definition.isActive).length,
    [tabItems],
  );

  const handleTabChange = (nextTab: ScheduleTab) => {
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', nextTab);
    nextParams.delete('year');
    setSearchParams(nextParams, { replace: true });
  };

  const handleYearChange = (nextYear: string) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextYear === 'all') {
      nextParams.delete('year');
    } else {
      nextParams.set('year', nextYear);
    }
    setSearchParams(nextParams, { replace: true });
  };

  const clearModalParamsIfPresent = () => {
    if (searchParams.has('modal') || searchParams.has('type')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('modal');
      nextParams.delete('type');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const openCreateModal = () => {
    setFormSubmitError(null);
    setFormVersionConflict(false);
    setFormConflictLatestItem(null);
    setFormModalState({
      isOpen: true,
      mode: 'create',
      initialType: tabToScheduleType(activeTab),
      editingItem: null,
    });
  };

  const openEditModal = (item: ScheduleItem) => {
    setFormSubmitError(null);
    setFormVersionConflict(false);
    setFormConflictLatestItem(null);
    setFormModalState({
      isOpen: true,
      mode: 'edit',
      initialType: item.definition.scheduleType,
      editingItem: item,
    });
  };

  const closeFormModal = () => {
    setFormVersionConflict(false);
    setFormConflictLatestItem(null);
    setFormSubmitError(null);
    setFormModalState((prev) => ({ ...prev, isOpen: false, editingItem: null }));
    clearModalParamsIfPresent();
  };

  const handleCreateSchedule = async (payload: ScheduleWrite) => {
    if (isGuest && !isOwner) {
      sandbox.createSchedule(toSandboxCreateInput(payload));
      closeFormModal();
      const targetTab = scheduleTypeToTab(payload.scheduleType);
      if (targetTab !== activeTab) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('tab', targetTab);
        nextParams.delete('modal');
        nextParams.delete('type');
        setSearchParams(nextParams, { replace: true });
      }
      toast?.showToast({
        variant: 'info',
        message: GUEST_TOAST_MESSAGE,
      });
      return;
    }

    if (!isOwner) {
      return;
    }

    const capturedGen = sessionGenRef.current;
    setIsFormSubmitting(true);
    setFormSubmitError(null);
    setFormVersionConflict(false);

    try {
      await createScheduleItem(payload);
      if (sessionGenRef.current !== capturedGen) {
        return;
      }

      closeFormModal();
      const targetTab = scheduleTypeToTab(payload.scheduleType);
      if (targetTab !== activeTab) {
        setPage(1);
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('tab', targetTab);
        nextParams.delete('modal');
        nextParams.delete('type');
        setSearchParams(nextParams, { replace: true });
      } else {
        await loadOwnerList(activeTab, page);
      }

      if (payload.scheduleType === 'RECURRING_PAYMENT') {
        void loadOwnerSummary();
      }
      toast?.showToast({
        variant: 'success',
        message: '새 일정이 등록되었습니다.',
      });
    } catch (err) {
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      setFormVersionConflict(isVersionConflictError(err));
      setFormSubmitError(
        err instanceof Error ? err.message : '일정 등록에 실패했습니다.',
      );
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsFormSubmitting(false);
      }
    }
  };

  const handleUpdateSchedule = async (id: string, patch: SchedulePatch) => {
    const editingItem = formModalState.editingItem;

    if (isGuest && !isOwner && editingItem) {
      sandbox.updateSchedule(id, toSandboxUpdateInput(editingItem, patch));
      closeFormModal();
      toast?.showToast({
        variant: 'info',
        message: GUEST_TOAST_MESSAGE,
      });
      return;
    }

    if (!isOwner) {
      return;
    }

    const capturedGen = sessionGenRef.current;
    setIsFormSubmitting(true);
    setFormSubmitError(null);
    setFormVersionConflict(false);
    setFormConflictLatestItem(null);

    try {
      const updated = await updateScheduleItem(id, patch);
      if (sessionGenRef.current !== capturedGen) {
        return;
      }

      closeFormModal();
      setOwnerItems((prev) =>
        prev.map((entry) => (entry.id === id ? updated : entry)),
      );
      if (updated.definition.scheduleType === 'RECURRING_PAYMENT') {
        void loadOwnerSummary();
      }
      toast?.showToast({
        variant: 'success',
        message: '일정 정보가 수정되었습니다.',
      });
    } catch (err) {
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      const conflict = isVersionConflictError(err);
      setFormVersionConflict(conflict);
      setFormSubmitError(
        err instanceof Error ? err.message : '일정 수정에 실패했습니다.',
      );
      if (conflict) {
        try {
          const targetScheduleType =
            editingItem?.definition.scheduleType ?? tabToScheduleType(activeTab);
          const latestList = await listScheduleItems({
            page,
            limit: PAGE_LIMIT,
            scheduleType: targetScheduleType,
          });
          if (sessionGenRef.current === capturedGen) {
            setOwnerItems(latestList.items);
            setOwnerMeta(latestList.meta);
            setFormConflictLatestItem(
              latestList.items.find((entry) => entry.id === id) ?? null,
            );
          }
        } catch {
          // 목록 재조회 실패 시 기존 충돌 안내 유지
        }
      }
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsFormSubmitting(false);
      }
    }
  };

  const handleToggleActive = async (item: ScheduleItem) => {
    const nextActive = !item.definition.isActive;

    if (isGuest && !isOwner) {
      sandbox.updateSchedule(item.id, { isActive: nextActive });
      toast?.showToast({
        variant: 'info',
        message: GUEST_TOAST_MESSAGE,
      });
      return;
    }

    if (!isOwner) {
      return;
    }

    const capturedGen = sessionGenRef.current;
    setTogglingId(item.id);

    try {
      const updated = await updateScheduleItem(item.id, {
        expectedVersion: item.version,
        isActive: nextActive,
      });
      if (sessionGenRef.current !== capturedGen) {
        return;
      }

      setOwnerItems((prev) =>
        prev.map((entry) => (entry.id === item.id ? updated : entry)),
      );
      if (item.definition.scheduleType === 'RECURRING_PAYMENT') {
        void loadOwnerSummary();
      }
      toast?.showToast({
        variant: 'success',
        message: nextActive
          ? '일정을 다시 활성화했습니다.'
          : '일정을 일시중지했습니다.',
      });
    } catch (err) {
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      if (isVersionConflictError(err)) {
        toast?.showToast({
          variant: 'warning',
          message: '다른 창에서 수정되어 최신 목록을 다시 불러옵니다.',
        });
        void loadOwnerList(activeTab, page);
      } else {
        toast?.showToast({
          variant: 'danger',
          message:
            err instanceof Error
              ? err.message
              : '활성 상태를 변경하지 못했습니다.',
        });
      }
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setTogglingId(null);
      }
    }
  };

  const handleConfirmRenewal = async (item: ScheduleItem, newDate: string) => {
    if (isGuest && !isOwner) {
      sandbox.renewSchedule(item.id, newDate);
      setRenewalItem(null);
      toast?.showToast({
        variant: 'info',
        message: GUEST_TOAST_MESSAGE,
      });
      return;
    }

    if (!isOwner) {
      return;
    }

    const capturedGen = sessionGenRef.current;
    setIsRenewSubmitting(true);
    setRenewSubmitError(null);
    setRenewVersionConflict(false);
    setRenewConflictLatestItem(null);

    try {
      const renewed = await confirmScheduleRenewal(item.id, {
        expectedVersion: item.version,
        newDate,
      });
      if (sessionGenRef.current !== capturedGen) {
        return;
      }

      setRenewalItem(null);
      setRenewConflictLatestItem(null);
      setOwnerItems((prev) =>
        prev.map((entry) => (entry.id === item.id ? renewed : entry)),
      );
      toast?.showToast({
        variant: 'success',
        message: `만료일이 ${newDate}로 갱신되었습니다.`,
      });
    } catch (err) {
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      const conflict = isVersionConflictError(err);
      setRenewVersionConflict(conflict);
      setRenewSubmitError(
        err instanceof Error ? err.message : '만료일 갱신에 실패했습니다.',
      );
      if (conflict) {
        try {
          const latestList = await listScheduleItems({
            page,
            limit: PAGE_LIMIT,
            scheduleType: 'EXPIRATION',
          });
          if (sessionGenRef.current === capturedGen) {
            setOwnerItems(latestList.items);
            setOwnerMeta(latestList.meta);
            setRenewConflictLatestItem(
              latestList.items.find((entry) => entry.id === item.id) ?? null,
            );
          }
        } catch {
          // 목록 재조회 실패 시 기존 충돌 안내 유지
        }
      }
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsRenewSubmitting(false);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }

    if (isGuest && !isOwner) {
      sandbox.deleteSchedule(deleteTarget.id);
      setDeleteTarget(null);
      toast?.showToast({
        variant: 'info',
        message: GUEST_TOAST_MESSAGE,
      });
      return;
    }

    if (!isOwner) {
      return;
    }

    const capturedGen = sessionGenRef.current;
    setIsDeleting(true);

    try {
      await deleteScheduleItem(deleteTarget.id, deleteTarget.version);
      if (sessionGenRef.current !== capturedGen) {
        return;
      }

      const deletedType = deleteTarget.definition.scheduleType;
      setDeleteTarget(null);
      await loadOwnerList(activeTab, page);
      if (deletedType === 'RECURRING_PAYMENT') {
        void loadOwnerSummary();
      }
      toast?.showToast({
        variant: 'success',
        message: '일정과 대기 중인 알림을 삭제했습니다.',
      });
    } catch (err) {
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      toast?.showToast({
        variant: 'danger',
        message: isVersionConflictError(err)
          ? '이미 다른 위치에서 수정되었습니다. 목록을 새로고침해 주세요.'
          : err instanceof Error
            ? err.message
            : '일정 삭제에 실패했습니다.',
      });
      if (isVersionConflictError(err)) {
        setDeleteTarget(null);
        void loadOwnerList(activeTab, page);
      }
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsDeleting(false);
      }
    }
  };

  const handleResetGuestSandbox = () => {
    sandbox.resetToInitialSeed();
    toast?.showToast({
      variant: 'info',
      message: '체험 일정·구독 데이터를 초기 샘플로 복원했습니다.',
    });
  };

  return (
    <section className="schedules-page" aria-labelledby="schedules-heading">
      <header className="schedules-header">
        <div className="schedules-title-group">
          <h1 id="schedules-heading" className="schedules-title">
            일정·구독 관리
          </h1>
          <p className="schedules-subtitle">
            정기 결제 월 지출, 고정 만료 갱신, 기념일·D-day 사전 알림 일정을 통합 관리합니다.
          </p>
        </div>

        <div className="schedules-header-actions">
          {isOwner && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={
                <span className="material-symbols-outlined">refresh</span>
              }
              disabled={isLoadingList || !isOnline}
              onClick={() => {
                void loadOwnerList(activeTab, page);
                void loadOwnerSummary();
              }}
            >
              새로고침
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            leftIcon={<span className="material-symbols-outlined">add</span>}
            disabled={isOwner && !isOnline}
            onClick={openCreateModal}
          >
            새 일정 등록
          </Button>
        </div>
      </header>

      {isGuest && !isOwner && (
        <InlineCallout
          variant="info"
          title="방문자 체험 모드 — 인메모리 샌드박스"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={handleResetGuestSandbox}
            >
              체험 데이터 초기화
            </Button>
          }
        >
          추가·수정·갱신·삭제한 모든 일정과 월 구독 합계는 브라우저 메모리에만 임시 반영되며 서버 DB에는 저장되지 않습니다.
        </InlineCallout>
      )}

      {isOwner && !isOnline && (
        <InlineCallout variant="warning" title="오프라인 상태">
          네트워크가 끊어져 일정 저장·갱신·삭제 요청을 전송할 수 없습니다.
        </InlineCallout>
      )}

      {/* 상단 3종 KPI 요약 카드 */}
      <div className="schedules-kpi-grid" aria-label="일정·구독 요약 지표">
        <article className="schedules-kpi-card">
          <span className="schedules-kpi-label">월 환산 구독 합계</span>
          {isOwner && isLoadingSummary && monthlySummaryKrw === null ? (
            <Skeleton variant="text" width="55%" height={28} />
          ) : isOwner && summaryError ? (
            <div className="schedules-kpi-error-row">
              <span className="schedules-kpi-error-text">{summaryError}</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadOwnerSummary()}
              >
                다시 시도
              </Button>
            </div>
          ) : (
            <strong className="schedules-kpi-value">
              {effectiveMonthlyTotalKrw !== null
                ? formatKrw(effectiveMonthlyTotalKrw)
                : '-'}
            </strong>
          )}
          <span className="schedules-kpi-helper">
            활성 정기 결제(주·월·분기·연) 월 환산 합산
          </span>
        </article>

        <article className="schedules-kpi-card">
          <span className="schedules-kpi-label">임박·만료 항목</span>
          <strong className="schedules-kpi-value">{urgentCount}건</strong>
          <span className="schedules-kpi-helper">
            현재 탭의 만료·당일·14일 이내 일정
          </span>
        </article>

        <article className="schedules-kpi-card">
          <span className="schedules-kpi-label">
            {getTabTitle(activeTab)} 현황
          </span>
          <strong className="schedules-kpi-value">
            활성 {activeCount} / {tabItems.length}건
          </strong>
          <span className="schedules-kpi-helper">
            일시중지 {Math.max(0, tabItems.length - activeCount)}건
          </span>
        </article>
      </div>

      {/* 탭 + 검색/연도 툴바 */}
      <div className="schedules-toolbar">
        <SegmentedControl<ScheduleTab>
          ariaLabel="일정 유형 탭"
          size="md"
          value={activeTab}
          onChange={handleTabChange}
          options={[
            { value: 'subscription', label: '정기 결제', icon: 'payments' },
            { value: 'expiry', label: '고정 만료', icon: 'verified_user' },
            { value: 'dday', label: '기념일·D-day', icon: 'event' },
          ]}
        />

        <div className="schedules-filters">
          <div className="schedules-search-box">
            <input
              type="search"
              className="schedules-search-input"
              aria-label="일정 제목·카테고리 검색"
              placeholder="제목 또는 카테고리 검색"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <select
            className="schedules-select"
            aria-label="예정 연도 필터"
            value={selectedYear}
            onChange={(e) => handleYearChange(e.target.value)}
          >
            <option value="all">전체 연도</option>
            {availableYears.map((year) => (
              <option key={year} value={year}>
                {year}년
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 본문 4대 상태 */}
      {isOwner && isLoadingList && ownerItems.length === 0 ? (
        <div
          className="schedules-skeleton-list"
          role="status"
          aria-label="일정 목록 불러오는 중"
        >
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="schedules-skeleton-card">
              <Skeleton variant="text" width="38%" height={20} />
              <Skeleton variant="text" lines={2} />
            </div>
          ))}
        </div>
      ) : isOwner && listError ? (
        <StateView
          kind="error"
          title="일정 목록을 불러오지 못했습니다"
          description={listError}
          action={
            <Button
              variant="primary"
              size="sm"
              onClick={() => void loadOwnerList(activeTab, page)}
            >
              다시 시도
            </Button>
          }
        />
      ) : filteredItems.length === 0 ? (
        <StateView
          kind="empty"
          icon="event_note"
          title={
            searchQuery.trim() || selectedYear !== 'all'
              ? '조건에 맞는 일정이 없습니다'
              : `등록된 ${getTabTitle(activeTab)} 항목이 없습니다`
          }
          description={
            searchQuery.trim() || selectedYear !== 'all'
              ? '검색어 또는 연도 필터를 초기화해 전체 일정을 확인해 보세요.'
              : '새 일정을 등록하면 사전 알림과 월별 현황을 자동으로 추적합니다.'
          }
          action={
            searchQuery.trim() || selectedYear !== 'all' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  handleYearChange('all');
                }}
              >
                필터 초기화
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={openCreateModal}>
                첫 {getTabTitle(activeTab)} 등록하기
              </Button>
            )
          }
        />
      ) : (
        <>
          <ul className="schedules-list">
            {filteredItems.map((item) => {
              const def = item.definition;
              const statusInfo = getStatusBadgeInfo(item.status);
              const derivedMeta = computeScheduleDerivedState(def);
              const isUrgent =
                item.status === 'EXPIRED' || item.status === 'DUE';
              const isPaused = item.status === 'PAUSED';
              const ddayClass =
                item.status === 'EXPIRED' || item.status === 'DUE'
                  ? 'is-danger'
                  : item.status === 'DUE_SOON'
                    ? 'is-warning'
                    : '';

              return (
                <li
                  key={item.id}
                  className={`schedule-card ${isPaused ? 'is-paused' : ''} ${isUrgent ? 'is-urgent' : ''}`}
                >
                  <div className="schedule-card-top">
                    <div className="schedule-card-title-block">
                      <div className="schedule-card-badges">
                        <StatusBadge
                          variant={statusInfo.variant}
                          icon={statusInfo.icon}
                        >
                          {statusInfo.label}
                        </StatusBadge>
                        <span className="schedule-category-tag">
                          {def.category}
                        </span>
                        {def.scheduleType === 'SINGLE_DATE' &&
                          def.annualRepeat && (
                            <StatusBadge variant="info" icon="repeat">
                              매년 반복
                            </StatusBadge>
                          )}
                        {derivedMeta.isMonthEndClamped && (
                          <StatusBadge variant="neutral" icon="calendar_today">
                            말일 보정
                          </StatusBadge>
                        )}
                        {derivedMeta.isLeapYearAdjusted && (
                          <StatusBadge variant="info" icon="event_repeat">
                            평년 2/28 보정
                          </StatusBadge>
                        )}
                      </div>

                      <h2 className="schedule-card-title">{def.title}</h2>
                    </div>

                    <div className="schedule-card-right">
                      <span className={`schedule-dday-text ${ddayClass}`}>
                        {formatDaysDifference(item.daysDifference)}
                      </span>
                      <span className="schedule-target-date">
                        예정일 {item.targetDate}
                      </span>
                    </div>
                  </div>

                  <div className="schedule-card-details">
                    {def.scheduleType === 'RECURRING_PAYMENT' && (
                      <>
                        <span className="schedule-amount-highlight">
                          {formatCycleLabel(def.cycleUnit, def.cycleInterval)}{' '}
                          {formatKrw(def.amountKrw)}
                        </span>
                        <span>
                          월 환산{' '}
                          {formatKrw(
                            calculateMonthlyEquivalentKrw(
                              def.amountKrw,
                              def.cycleUnit,
                              def.cycleInterval,
                            ),
                          )}
                        </span>
                      </>
                    )}
                    <span>기준일 {def.baseDate}</span>
                    <span>
                      사전 알림:{' '}
                      {def.daysBefore.length > 0
                        ? def.daysBefore
                            .map((d) => (d === 0 ? '당일' : `${d}일 전`))
                            .join(', ')
                        : '설정 안 함'}
                    </span>
                    <span>v{item.version}</span>
                  </div>

                  <div className="schedule-card-actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={togglingId === item.id || (isOwner && !isOnline)}
                      isLoading={togglingId === item.id}
                      onClick={() => void handleToggleActive(item)}
                    >
                      {def.isActive ? '일시중지' : '다시 활성화'}
                    </Button>

                    {def.scheduleType === 'EXPIRATION' && (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={isOwner && !isOnline}
                        onClick={() => {
                          setRenewSubmitError(null);
                          setRenewVersionConflict(false);
                          setRenewConflictLatestItem(null);
                          setRenewalItem(item);
                        }}
                      >
                        갱신 완료
                      </Button>
                    )}

                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isOwner && !isOnline}
                      onClick={() => openEditModal(item)}
                    >
                      수정
                    </Button>

                    <Button
                      variant="dangerGhost"
                      size="sm"
                      disabled={isOwner && !isOnline}
                      onClick={() => setDeleteTarget(item)}
                    >
                      삭제
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          {isOwner && ownerMeta.totalPages > 1 && (
            <div className="schedules-pagination">
              <span>
                페이지 {ownerMeta.currentPage} / {ownerMeta.totalPages} (총{' '}
                {ownerMeta.totalCount}건)
              </span>
              <div className="schedules-filters">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1 || isLoadingList}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  이전 페이지
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= ownerMeta.totalPages || isLoadingList}
                  onClick={() => setPage((p) => p + 1)}
                >
                  다음 페이지
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* 등록 / 수정 모달 */}
      <ScheduleFormModal
        isOpen={formModalState.isOpen}
        mode={formModalState.mode}
        initialType={formModalState.initialType}
        editingItem={formModalState.editingItem}
        isSubmitting={isFormSubmitting}
        submitError={formSubmitError}
        isVersionConflict={formVersionConflict}
        conflictLatestItem={formConflictLatestItem}
        onApplyLatestVersion={(latest) => {
          setFormModalState((prev) => ({
            ...prev,
            editingItem: latest,
          }));
          setFormConflictLatestItem(null);
          setFormVersionConflict(false);
          setFormSubmitError(null);
        }}
        onSyncLatest={() => {
          closeFormModal();
          void loadOwnerList(activeTab, page);
          void loadOwnerSummary();
        }}
        onClose={closeFormModal}
        onCreate={handleCreateSchedule}
        onUpdate={handleUpdateSchedule}
      />

      {/* 고정 만료 갱신 모달 */}
      <ScheduleRenewalModal
        isOpen={renewalItem !== null}
        item={renewalItem}
        isSubmitting={isRenewSubmitting}
        submitError={renewSubmitError}
        isVersionConflict={renewVersionConflict}
        conflictLatestItem={renewConflictLatestItem}
        onSyncLatestItem={(latest) => {
          setRenewalItem(latest);
          setRenewConflictLatestItem(null);
          setRenewVersionConflict(false);
          setRenewSubmitError(null);
        }}
        onSyncLatest={() => {
          setRenewalItem(null);
          setRenewConflictLatestItem(null);
          void loadOwnerList(activeTab, page);
        }}
        onClose={() => {
          setRenewalItem(null);
          setRenewConflictLatestItem(null);
          setRenewVersionConflict(false);
          setRenewSubmitError(null);
        }}
        onConfirm={handleConfirmRenewal}
      />

      {/* 삭제 확인 모달 */}
      <ModalDialog
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        size="sm"
        title="일정 삭제 확인"
        description="일정과 연결된 대기 알림이 모두 삭제되며 되돌릴 수 없습니다."
        footer={
          <div className="schedule-modal-footer-actions">
            <Button
              variant="secondary"
              size="md"
              disabled={isDeleting}
              onClick={() => setDeleteTarget(null)}
            >
              취소
            </Button>
            <Button
              variant="danger"
              size="md"
              isLoading={isDeleting}
              onClick={() => void handleConfirmDelete()}
            >
              삭제 확인
            </Button>
          </div>
        }
      >
        <p>
          <strong>{deleteTarget?.definition.title}</strong> 항목을
          삭제하시겠습니까?
        </p>
      </ModalDialog>
    </section>
  );
};

export default SchedulesPage;
