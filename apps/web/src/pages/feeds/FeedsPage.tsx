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
  createFeedSource,
  createFilterRule,
  deleteFeedSource,
  deleteFilterRule,
  evaluateFeedItemsWithRules,
  formatFeedTimestamp,
  getFeedItem,
  isSafeExternalHttpUrl,
  listFeedItems,
  listFeedSources,
  listFilterRules,
  markAllFeedItemsRead,
  markFeedItemRead,
  syncFeedSource,
  toggleFeedItemStar,
  updateFeedSource,
  updateFilterRule,
  type FeedClassification,
  type FeedItem,
  type FeedReadAllInput,
  type FeedReadFilter,
  type FeedSource,
  type FeedViewFilter,
  type FilterRule,
  type FilterRuleWrite,
} from '../../entities/feed';
import {
  fetchSpaceSample,
  useGuestSandbox,
  type SandboxFeedChannelEntity,
  type SandboxFeedItemEntity,
  type SandboxFilterRuleEntity,
} from '../../entities/sandbox';
import {
  Button,
  FilterChip,
  InlineCallout,
  SegmentedControl,
  Skeleton,
  StateView,
  StatusBadge,
  useOnlineStatus,
  useOptionalToast,
} from '../../shared/ui';
import FeedSourcesModal from './FeedSourcesModal';
import KeywordFilterModal from './KeywordFilterModal';
import './feeds.css';

const PAGE_LIMIT = 30;
const GUEST_TOAST_MESSAGE = '체험 데이터가 임시 반영되었습니다. (서버 미저장)';

function parseReadFilterParam(raw: string | null): FeedReadFilter {
  if (raw === 'unread' || raw === 'starred') {
    return raw;
  }
  return 'all';
}

function parseViewFilterParam(raw: string | null): FeedViewFilter {
  if (raw === 'priority' || raw === 'excluded') {
    return raw;
  }
  return 'default';
}

function mapSandboxSource(entity: SandboxFeedChannelEntity): FeedSource {
  return {
    id: entity.id,
    url: entity.feedUrl,
    title: entity.title,
    status: entity.status ?? 'ACTIVE',
    lastSuccessAt: entity.lastSuccessAt ?? null,
  };
}

function mapSandboxRule(entity: SandboxFilterRuleEntity): FilterRule {
  return {
    id: entity.id,
    keyword: entity.keyword,
    ruleType: entity.ruleType,
    weight: entity.weight,
    isActive: entity.isActive,
  };
}

function mapSandboxItem(entity: SandboxFeedItemEntity): FeedItem {
  return {
    id: entity.id,
    sourceId: entity.sourceId,
    title: entity.title,
    url: entity.url,
    summary: entity.summary,
    content: entity.content ?? null,
    contentStatus:
      entity.contentStatus ??
      (entity.content ? 'EXTRACTED' : 'SUMMARY'),
    classification: entity.classification,
    score: entity.score ?? 0,
    isRead: entity.isRead,
    isStarred: entity.isStarred,
    collectedAt: entity.publishedAt,
    matchedKeywords: entity.matchedKeywords ?? [],
  };
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function buildClassificationParam(
  view: FeedViewFilter,
): FeedClassification | undefined {
  if (view === 'priority') {
    return 'PRIORITY';
  }
  if (view === 'excluded') {
    return 'EXCLUDED';
  }
  return undefined;
}

export const FeedsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const sourceFilterId = searchParams.get('feedId') ?? '';
  const readFilter = parseReadFilterParam(searchParams.get('filter'));
  const viewFilter = parseViewFilterParam(searchParams.get('view'));
  const activeTag = searchParams.get('tag') ?? '';
  const modalParam = searchParams.get('modal');

  const { isGuest, isOwner, sessionGeneration } = useCurrentUser();
  const isOnline = useOnlineStatus();
  const toast = useOptionalToast();
  const sandbox = useGuestSandbox();

  const [ownerSources, setOwnerSources] = useState<FeedSource[]>([]);
  const [ownerRules, setOwnerRules] = useState<FilterRule[]>([]);
  const [ownerItems, setOwnerItems] = useState<FeedItem[]>([]);
  const [snapshotAt, setSnapshotAt] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(false);

  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [ownerDetailItem, setOwnerDetailItem] = useState<FeedItem | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);
  const [isModalBusy, setIsModalBusy] = useState<boolean>(false);
  const [isMarkingAll, setIsMarkingAll] = useState<boolean>(false);

  const sessionGenRef = useRef(sessionGeneration);
  sessionGenRef.current = sessionGeneration;
  const listControllerRef = useRef<AbortController | null>(null);
  const detailControllerRef = useRef<AbortController | null>(null);
  const sampleHydratedAttemptedRef = useRef(false);

  const loadOwnerSourcesAndRules = useCallback(async () => {
    if (!isOwner) {
      return;
    }
    const capturedGen = sessionGenRef.current;

    try {
      const [sourcesRes, rulesRes] = await Promise.all([
        listFeedSources({ page: 1, limit: 100 }),
        listFilterRules({ page: 1, limit: 100 }),
      ]);
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      setOwnerSources(sourcesRes.items);
      setOwnerRules(rulesRes.items);
    } catch {
      // 출처/규칙 부가 목록 오류는 본문 오류로 전파하지 않고 모달 등에서 재조회 가능하게 유지
    }
  }, [isOwner]);

  const loadOwnerFeedItems = useCallback(async () => {
    if (!isOwner) {
      return;
    }

    listControllerRef.current?.abort();
    const controller = new AbortController();
    listControllerRef.current = controller;
    const capturedGen = sessionGenRef.current;

    setIsLoadingList(true);
    setListError(null);
    setSnapshotAt(null);
    setNextCursor(null);
    setHasMore(false);

    try {
      const result = await listFeedItems(
        {
          limit: PAGE_LIMIT,
          sourceId: sourceFilterId || undefined,
          classification: buildClassificationParam(viewFilter),
          isRead: readFilter === 'unread' ? false : undefined,
          isStarred: readFilter === 'starred' ? true : undefined,
          tag: activeTag || undefined,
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
      setSnapshotAt(result.snapshotAt);
      setNextCursor(result.meta.nextCursor);
      setHasMore(result.meta.hasMore);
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
          : '피드 목록을 불러오는 데 실패했습니다.',
      );
    } finally {
      if (
        !controller.signal.aborted &&
        sessionGenRef.current === capturedGen
      ) {
        setIsLoadingList(false);
      }
    }
  }, [isOwner, sourceFilterId, viewFilter, readFilter, activeTag]);

  useEffect(() => {
    if (!isOwner) {
      return;
    }
    void loadOwnerSourcesAndRules();
  }, [isOwner, loadOwnerSourcesAndRules]);

  useEffect(() => {
    if (!isOwner) {
      return;
    }
    void loadOwnerFeedItems();
    return () => {
      listControllerRef.current?.abort();
    };
  }, [isOwner, loadOwnerFeedItems]);

  // GUEST 초기 서버 샘플 1회 하이드레이션
  useEffect(() => {
    if (!isGuest || isOwner || sampleHydratedAttemptedRef.current) {
      return;
    }
    if (sandbox.isHydratedFromServer) {
      return;
    }
    sampleHydratedAttemptedRef.current = true;
    const capturedGen = sessionGenRef.current;

    void fetchSpaceSample('feeds')
      .then((payload) => {
        if (sessionGenRef.current === capturedGen) {
          sandbox.store.applyServerSample('feeds', payload);
        }
      })
      .catch(() => {
        // 샘플 API 실패 시 번들 시드 유지
      });
  }, [isGuest, isOwner, sandbox.isHydratedFromServer, sandbox.store]);

  const effectiveSources = useMemo(() => {
    if (isGuest && !isOwner) {
      return sandbox.feeds.map(mapSandboxSource);
    }
    return ownerSources;
  }, [isGuest, isOwner, sandbox.feeds, ownerSources]);

  const sourceTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const src of effectiveSources) {
      map.set(src.id, src.title);
    }
    return map;
  }, [effectiveSources]);

  const effectiveRules = useMemo(() => {
    if (isGuest && !isOwner) {
      return sandbox.filterRules.map(mapSandboxRule);
    }
    return ownerRules;
  }, [isGuest, isOwner, sandbox.filterRules, ownerRules]);

  const guestEvaluatedAll = useMemo(() => {
    if (!(isGuest && !isOwner)) {
      return [];
    }
    return evaluateFeedItemsWithRules(
      sandbox.feedItems.map(mapSandboxItem),
      effectiveRules,
    );
  }, [isGuest, isOwner, sandbox.feedItems, effectiveRules]);

  const displayedItems = useMemo(() => {
    if (!(isGuest && !isOwner)) {
      return ownerItems;
    }
    return guestEvaluatedAll.filter((item) => {
      if (sourceFilterId && item.sourceId !== sourceFilterId) {
        return false;
      }
      if (viewFilter === 'default' && item.classification === 'EXCLUDED') {
        return false;
      }
      if (viewFilter === 'priority' && item.classification !== 'PRIORITY') {
        return false;
      }
      if (viewFilter === 'excluded' && item.classification !== 'EXCLUDED') {
        return false;
      }
      if (readFilter === 'unread' && item.isRead) {
        return false;
      }
      if (readFilter === 'starred' && !item.isStarred) {
        return false;
      }
      if (activeTag && !item.matchedKeywords.includes(activeTag)) {
        return false;
      }
      return true;
    });
  }, [
    isGuest,
    isOwner,
    ownerItems,
    guestEvaluatedAll,
    sourceFilterId,
    viewFilter,
    readFilter,
    activeTag,
  ]);

  // 선택 항목 동기화
  const selectedItem = useMemo(() => {
    if (!selectedItemId) {
      return displayedItems[0] ?? null;
    }
    if (isOwner && ownerDetailItem?.id === selectedItemId) {
      return ownerDetailItem;
    }
    return (
      displayedItems.find((item) => item.id === selectedItemId) ??
      displayedItems[0] ??
      null
    );
  }, [selectedItemId, displayedItems, isOwner, ownerDetailItem]);

  const updateQueryParams = (mutator: (params: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams);
    mutator(next);
    setSearchParams(next, { replace: true });
  };

  const handleSelectItem = async (item: FeedItem) => {
    setSelectedItemId(item.id);

    if (isGuest && !isOwner) {
      if (!item.isRead) {
        sandbox.setFeedRead(item.id, true);
        toast?.showToast({
          variant: 'info',
          message: GUEST_TOAST_MESSAGE,
        });
      }
      return;
    }

    if (!isOwner) {
      return;
    }

    detailControllerRef.current?.abort();
    const controller = new AbortController();
    detailControllerRef.current = controller;
    const capturedGen = sessionGenRef.current;

    setIsLoadingDetail(true);
    try {
      const detail = await getFeedItem(item.id, controller.signal);
      if (controller.signal.aborted || sessionGenRef.current !== capturedGen) {
        return;
      }
      setOwnerDetailItem(detail);

      if (!detail.isRead) {
        const readUpdated = await markFeedItemRead(item.id, true);
        if (sessionGenRef.current !== capturedGen) {
          return;
        }
        setOwnerDetailItem((prev) =>
          prev?.id === item.id ? { ...prev, isRead: readUpdated.isRead } : prev,
        );
        setOwnerItems((prev) => {
          const mapped = prev.map((entry) =>
            entry.id === item.id
              ? { ...entry, isRead: readUpdated.isRead }
              : entry,
          );
          return readFilter === 'unread'
            ? mapped.filter((entry) => !entry.isRead)
            : mapped;
        });
      }
    } catch {
      // 상세 로드 실패 시 목록 요약 정보 유지
    } finally {
      if (
        !controller.signal.aborted &&
        sessionGenRef.current === capturedGen
      ) {
        setIsLoadingDetail(false);
      }
    }
  };

  const handleToggleRead = async (item: FeedItem) => {
    const nextRead = !item.isRead;
    if (isGuest && !isOwner) {
      sandbox.setFeedRead(item.id, nextRead);
      toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      return;
    }
    if (!isOwner) {
      return;
    }

    const capturedGen = sessionGenRef.current;
    try {
      const updated = await markFeedItemRead(item.id, nextRead);
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      setOwnerDetailItem((prev) =>
        prev?.id === item.id ? { ...prev, isRead: updated.isRead } : prev,
      );
      setOwnerItems((prev) => {
        const mapped = prev.map((entry) =>
          entry.id === item.id ? { ...entry, isRead: updated.isRead } : entry,
        );
        return readFilter === 'unread' && updated.isRead
          ? mapped.filter((entry) => entry.id !== item.id)
          : mapped;
      });
    } catch (err) {
      toast?.showToast({
        variant: 'danger',
        message:
          err instanceof Error
            ? err.message
            : '읽음 상태를 변경하지 못했습니다.',
      });
    }
  };

  const handleToggleStar = async (item: FeedItem) => {
    const nextStar = !item.isStarred;
    if (isGuest && !isOwner) {
      sandbox.toggleFeedStar(item.id);
      toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      return;
    }
    if (!isOwner) {
      return;
    }

    const capturedGen = sessionGenRef.current;
    try {
      const updated = await toggleFeedItemStar(item.id, nextStar);
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      setOwnerDetailItem((prev) =>
        prev?.id === item.id
          ? { ...prev, isStarred: updated.isStarred }
          : prev,
      );
      setOwnerItems((prev) => {
        const mapped = prev.map((entry) =>
          entry.id === item.id
            ? { ...entry, isStarred: updated.isStarred }
            : entry,
        );
        return readFilter === 'starred' && !updated.isStarred
          ? mapped.filter((entry) => entry.id !== item.id)
          : mapped;
      });
    } catch (err) {
      toast?.showToast({
        variant: 'danger',
        message:
          err instanceof Error ? err.message : '북마크를 변경하지 못했습니다.',
      });
    }
  };

  const handleLoadMore = async () => {
    if (!isOwner || !nextCursor || isLoadingMore) {
      return;
    }
    const capturedGen = sessionGenRef.current;
    setIsLoadingMore(true);

    try {
      const result = await listFeedItems({
        cursor: nextCursor,
        limit: PAGE_LIMIT,
        sourceId: sourceFilterId || undefined,
        classification: buildClassificationParam(viewFilter),
        isRead: readFilter === 'unread' ? false : undefined,
        isStarred: readFilter === 'starred' ? true : undefined,
        tag: activeTag || undefined,
        snapshotAt: snapshotAt ?? undefined,
      });
      if (sessionGenRef.current !== capturedGen) {
        return;
      }

      setOwnerItems((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        const merged = [...prev];
        for (const item of result.items) {
          if (!seen.has(item.id)) {
            merged.push(item);
          }
        }
        return merged;
      });
      setNextCursor(result.meta.nextCursor);
      setHasMore(result.meta.hasMore);
    } catch (err) {
      toast?.showToast({
        variant: 'danger',
        message:
          err instanceof Error
            ? err.message
            : '추가 피드 글을 불러오지 못했습니다.',
      });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsLoadingMore(false);
      }
    }
  };

  const handleMarkAllRead = async () => {
    if (isGuest && !isOwner) {
      const targetIds = new Set(displayedItems.map((i) => i.id));
      sandbox.markFilteredFeedsAsRead((item) => targetIds.has(item.id));
      toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      return;
    }

    if (!isOwner || isMarkingAll || !snapshotAt) {
      return;
    }

    const payload: FeedReadAllInput = {
      snapshotAt,
      ...(sourceFilterId ? { sourceId: sourceFilterId } : {}),
      ...(buildClassificationParam(viewFilter)
        ? { classification: buildClassificationParam(viewFilter) }
        : {}),
      ...(readFilter === 'starred' ? { isStarred: true } : {}),
      ...(activeTag ? { tag: activeTag } : {}),
    };

    const capturedGen = sessionGenRef.current;
    setIsMarkingAll(true);

    try {
      const result = await markAllFeedItemsRead(payload);
      if (sessionGenRef.current !== capturedGen) {
        return;
      }

      setOwnerDetailItem((prev) => (prev ? { ...prev, isRead: true } : null));
      setOwnerItems((prev) =>
        readFilter === 'unread'
          ? []
          : prev.map((entry) => ({ ...entry, isRead: true })),
      );
      if (readFilter === 'unread') {
        setHasMore(false);
        setNextCursor(null);
      }
      toast?.showToast({
        variant: 'success',
        message: `현재 필터에 해당하는 글 ${result.updatedCount}건을 모두 읽음 처리했습니다.`,
      });
    } catch (err) {
      toast?.showToast({
        variant: 'danger',
        message:
          err instanceof Error
            ? err.message
            : '피드 일괄 읽음 처리에 실패했습니다.',
      });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsMarkingAll(false);
      }
    }
  };

  // 키워드 규칙 모달 핸들러
  const handleCreateRule = async (input: FilterRuleWrite) => {
    if (isGuest && !isOwner) {
      sandbox.createFilterRule(input);
      toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      return;
    }
    setIsModalBusy(true);
    try {
      const created = await createFilterRule(input);
      setOwnerRules((prev) => [...prev, created]);
      await loadOwnerFeedItems();
    } finally {
      setIsModalBusy(false);
    }
  };

  const handleUpdateRule = async (id: string, input: FilterRuleWrite) => {
    if (isGuest && !isOwner) {
      sandbox.updateFilterRule(id, input);
      toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      return;
    }
    setIsModalBusy(true);
    try {
      const updated = await updateFilterRule(id, input);
      setOwnerRules((prev) => prev.map((r) => (r.id === id ? updated : r)));
      await loadOwnerFeedItems();
    } finally {
      setIsModalBusy(false);
    }
  };

  const handleDeleteRule = async (id: string) => {
    if (isGuest && !isOwner) {
      sandbox.deleteFilterRule(id);
      toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      return;
    }
    setIsModalBusy(true);
    try {
      await deleteFilterRule(id);
      setOwnerRules((prev) => prev.filter((r) => r.id !== id));
      await loadOwnerFeedItems();
    } finally {
      setIsModalBusy(false);
    }
  };

  // 구독 출처 모달 핸들러
  const handleCreateSource = async (url: string) => {
    if (isGuest && !isOwner) {
      sandbox.addFeedSource(url);
      toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      return;
    }
    setIsModalBusy(true);
    try {
      const created = await createFeedSource(url);
      setOwnerSources((prev) => [...prev, created]);
      toast?.showToast({
        variant: 'success',
        message: `'${created.title}' 출처를 등록했습니다.`,
      });
      await loadOwnerFeedItems();
    } finally {
      setIsModalBusy(false);
    }
  };

  const handleToggleSourceActive = async (source: FeedSource) => {
    const nextActive = source.status === 'PAUSED';
    if (isGuest && !isOwner) {
      sandbox.toggleFeedSourceActive(source.id, nextActive);
      toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      return;
    }
    setIsModalBusy(true);
    try {
      const updated = await updateFeedSource(source.id, nextActive);
      setOwnerSources((prev) =>
        prev.map((s) => (s.id === source.id ? updated : s)),
      );
    } finally {
      setIsModalBusy(false);
    }
  };

  const handleSyncSource = async (source: FeedSource) => {
    if (!isOwner) {
      return;
    }
    setIsModalBusy(true);
    try {
      await syncFeedSource(source.id);
      toast?.showToast({
        variant: 'info',
        message: `'${source.title}' 피드 수집을 요청했습니다.`,
      });
      await loadOwnerSourcesAndRules();
      await loadOwnerFeedItems();
    } finally {
      setIsModalBusy(false);
    }
  };

  const handleDeleteSource = async (source: FeedSource) => {
    if (isGuest && !isOwner) {
      sandbox.deleteFeedSource(source.id);
      if (sourceFilterId === source.id) {
        updateQueryParams((p) => p.delete('feedId'));
      }
      toast?.showToast({ variant: 'info', message: GUEST_TOAST_MESSAGE });
      return;
    }
    setIsModalBusy(true);
    try {
      await deleteFeedSource(source.id);
      setOwnerSources((prev) => prev.filter((s) => s.id !== source.id));
      if (sourceFilterId === source.id) {
        updateQueryParams((p) => p.delete('feedId'));
      } else {
        await loadOwnerFeedItems();
      }
      toast?.showToast({
        variant: 'success',
        message: `'${source.title}' 출처와 소속 글을 삭제했습니다.`,
      });
    } finally {
      setIsModalBusy(false);
    }
  };

  const handleResetGuestSandbox = () => {
    sandbox.resetToInitialSeed();
    toast?.showToast({
      variant: 'info',
      message: '체험 피드 및 키워드 규칙을 초기 샘플로 복원했습니다.',
    });
  };

  const unreadDisplayedCount = useMemo(
    () => displayedItems.filter((item) => !item.isRead).length,
    [displayedItems],
  );

  const mobileViewMode = selectedItemId && selectedItem ? 'reader' : 'list';

  return (
    <section className="feeds-page" aria-labelledby="feeds-heading">
      <header className="feeds-header">
        <div className="feeds-title-group">
          <h1 id="feeds-heading" className="feeds-title">
            피드 리더
          </h1>
          <p className="feeds-subtitle">
            관심 키워드 가중치 우선순위와 원문 추출 본문을 한곳에서 읽고 관리합니다.
          </p>
        </div>

        <div className="feeds-header-actions">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<span className="material-symbols-outlined">tune</span>}
            onClick={() =>
              updateQueryParams((p) => p.set('modal', 'keyword-filter'))
            }
          >
            키워드 필터 설정
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={
              <span className="material-symbols-outlined">rss_feed</span>
            }
            onClick={() =>
              updateQueryParams((p) => p.set('modal', 'feed-sources'))
            }
          >
            구독 출처 관리
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={
              <span className="material-symbols-outlined">done_all</span>
            }
            isLoading={isMarkingAll}
            disabled={
              isMarkingAll ||
              unreadDisplayedCount === 0 ||
              (isOwner && (!isOnline || isLoadingList || !snapshotAt))
            }
            onClick={() => void handleMarkAllRead()}
          >
            모두 읽음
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
          구독 출처, 키워드 규칙, 읽음·별표 처리는 브라우저 메모리에만 임시 반영되며 서버 DB에는 저장되지 않습니다.
        </InlineCallout>
      )}

      {isOwner && !isOnline && (
        <InlineCallout variant="warning" title="오프라인 상태">
          네트워크가 끊어져 새 피드 수집 및 상태 동기화가 제한됩니다.
        </InlineCallout>
      )}

      {/* 상단 필터 툴바 */}
      <div className="feeds-toolbar">
        <div className="feeds-toolbar-controls">
          <SegmentedControl<FeedReadFilter>
            ariaLabel="읽음 상태 필터"
            size="sm"
            value={readFilter}
            onChange={(nextFilter) =>
              updateQueryParams((p) => p.set('filter', nextFilter))
            }
            options={[
              { value: 'all', label: '전체' },
              { value: 'unread', label: '안 읽음' },
              { value: 'starred', label: '별표 보관' },
            ]}
          />

          <SegmentedControl<FeedViewFilter>
            ariaLabel="키워드 분류 보기"
            size="sm"
            value={viewFilter}
            onChange={(nextView) =>
              updateQueryParams((p) => p.set('view', nextView))
            }
            options={[
              { value: 'default', label: '기본(숨김 제외)' },
              { value: 'priority', label: '관심 글만' },
              { value: 'excluded', label: '숨김 글' },
            ]}
          />
        </div>

        <div className="feeds-toolbar-controls">
          <select
            className="feeds-select"
            aria-label="구독 출처 필터"
            value={sourceFilterId}
            onChange={(e) => {
              const val = e.target.value;
              updateQueryParams((p) => {
                if (val) {
                  p.set('feedId', val);
                } else {
                  p.delete('feedId');
                }
              });
            }}
          >
            <option value="">전체 출처 ({effectiveSources.length})</option>
            {effectiveSources.map((src) => (
              <option key={src.id} value={src.id}>
                {src.title}
              </option>
            ))}
          </select>

          {isOwner && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={
                <span className="material-symbols-outlined">refresh</span>
              }
              disabled={isLoadingList || !isOnline}
              onClick={() => void loadOwnerFeedItems()}
            >
              새로고침
            </Button>
          )}
        </div>
      </div>

      {activeTag && (
        <div className="feeds-active-tag-bar" aria-label="활성 키워드 태그 필터">
          <FilterChip
            label={`관심 태그: #${activeTag}`}
            selected
            icon="sell"
            removeAriaLabel={`${activeTag} 태그 필터 해제`}
            onRemove={() => updateQueryParams((p) => p.delete('tag'))}
          />
        </div>
      )}

      {/* 2열 피드 목록 & 리더 본문 */}
      {isOwner && isLoadingList && ownerItems.length === 0 ? (
        <div
          className="feeds-split-layout"
          role="status"
          aria-label="피드 목록 불러오는 중"
        >
          <div className="feeds-list-panel">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="feed-item-card">
                <Skeleton variant="text" width="60%" height={18} />
                <Skeleton variant="text" lines={2} />
              </div>
            ))}
          </div>
          <div className="feeds-reader-panel">
            <Skeleton variant="text" width="55%" height={28} />
            <Skeleton variant="text" lines={5} />
          </div>
        </div>
      ) : isOwner && listError ? (
        <StateView
          kind="error"
          title="피드 목록을 불러오지 못했습니다"
          description={listError}
          action={
            <Button
              variant="primary"
              size="sm"
              onClick={() => void loadOwnerFeedItems()}
            >
              다시 시도
            </Button>
          }
        />
      ) : displayedItems.length === 0 ? (
        <StateView
          kind="empty"
          icon="rss_feed"
          title="조건에 맞는 피드 글이 없습니다"
          description="필터나 출처 선택을 변경하거나 새로운 RSS/Atom 기술 블로그 출처를 등록해 보세요."
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                updateQueryParams((p) => {
                  p.set('filter', 'all');
                  p.set('view', 'default');
                  p.delete('feedId');
                  p.delete('tag');
                });
              }}
            >
              필터 초기화
            </Button>
          }
          secondaryAction={
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                updateQueryParams((p) => p.set('modal', 'feed-sources'))
              }
            >
              구독 출처 관리
            </Button>
          }
        />
      ) : (
        <div className="feeds-split-layout" data-mobile-view={mobileViewMode}>
          <div className="feeds-list-panel">
            <ul className="feeds-article-list" aria-label="수집된 피드 글 목록">
              {displayedItems.map((item) => {
                const isSelected = selectedItem?.id === item.id;
                const sourceName =
                  sourceTitleMap.get(item.sourceId) ?? '구독 출처';

                return (
                  <li
                    key={item.id}
                    className={`feed-item-card ${item.isRead ? 'is-read' : 'is-unread'} ${isSelected ? 'is-selected' : ''}`}
                  >
                    <div className="feed-item-badges">
                      <div className="feed-item-badge-group">
                        {item.classification === 'PRIORITY' && (
                          <StatusBadge variant="info" icon="star">
                            관심 우선 ({item.score})
                          </StatusBadge>
                        )}
                        {item.classification === 'EXCLUDED' && (
                          <StatusBadge variant="warning" icon="visibility_off">
                            숨김 규칙 매칭
                          </StatusBadge>
                        )}
                        {item.isStarred && (
                          <StatusBadge variant="success" icon="bookmark">
                            별표
                          </StatusBadge>
                        )}
                      </div>

                      <div className="feed-item-badge-group">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={
                            item.isRead ? '안 읽음으로 변경' : '읽음 표시'
                          }
                          onClick={() => void handleToggleRead(item)}
                        >
                          {item.isRead ? '읽음' : '미읽음'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={
                            item.isStarred ? '별표 해제' : '별표 보관'
                          }
                          onClick={() => void handleToggleStar(item)}
                        >
                          {item.isStarred ? '★' : '☆'}
                        </Button>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="feed-item-select-btn"
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={() => void handleSelectItem(item)}
                    >
                      <span className="feed-item-title">{item.title}</span>
                      <span className="feed-item-summary">{item.summary}</span>
                    </button>

                    {item.matchedKeywords.length > 0 && (
                      <div className="feed-item-tags">
                        {item.matchedKeywords.map((kw) => (
                          <FilterChip
                            key={kw}
                            label={`#${kw}`}
                            selected={activeTag === kw}
                            onClick={() =>
                              updateQueryParams((p) => {
                                if (activeTag === kw) {
                                  p.delete('tag');
                                } else {
                                  p.set('tag', kw);
                                }
                              })
                            }
                          />
                        ))}
                      </div>
                    )}

                    <div className="feed-item-meta">
                      <span>{sourceName}</span>
                      <span>{formatFeedTimestamp(item.collectedAt)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>

            {isOwner && hasMore && (
              <div className="feeds-load-more">
                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={isLoadingMore}
                  disabled={isLoadingMore || !isOnline}
                  onClick={() => void handleLoadMore()}
                >
                  피드 더 불러오기
                </Button>
              </div>
            )}
          </div>

          <article className="feeds-reader-panel" aria-label="아티클 본문 리더">
            {selectedItem ? (
              <>
                <div className="feeds-reader-mobile-back">
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={
                      <span className="material-symbols-outlined">
                        arrow_back
                      </span>
                    }
                    onClick={() => setSelectedItemId(null)}
                  >
                    목록으로
                  </Button>
                </div>

                <header className="feeds-reader-header">
                  <div className="feed-item-badge-group">
                    {selectedItem.classification === 'PRIORITY' && (
                      <StatusBadge variant="info" icon="star">
                        관심 우선 ({selectedItem.score})
                      </StatusBadge>
                    )}
                    <StatusBadge
                      variant={
                        selectedItem.contentStatus === 'FAILED'
                          ? 'warning'
                          : 'neutral'
                      }
                      icon="article"
                    >
                      {selectedItem.contentStatus === 'EXTRACTED'
                        ? '원문 본문 추출됨'
                        : selectedItem.contentStatus === 'FAILED'
                          ? '원문 추출 제한 (요약 표시)'
                          : '피드 요약본'}
                    </StatusBadge>
                  </div>

                  <h2 className="feeds-reader-title">{selectedItem.title}</h2>

                  <div className="feeds-reader-meta-row">
                    <span>
                      {sourceTitleMap.get(selectedItem.sourceId) ?? '구독 출처'}{' '}
                      · {formatFeedTimestamp(selectedItem.collectedAt)}
                    </span>

                    <div className="feeds-reader-actions">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleToggleRead(selectedItem)}
                      >
                        {selectedItem.isRead ? '안 읽음으로 변경' : '읽음 완료'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleToggleStar(selectedItem)}
                      >
                        {selectedItem.isStarred ? '★ 별표 해제' : '☆ 별표 보관'}
                      </Button>
                      {isSafeExternalHttpUrl(selectedItem.url) && (
                        <a
                          href={selectedItem.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="feeds-reader-link-btn"
                        >
                          <span>원문 사이트 새 탭 열기</span>
                          <span
                            className="material-symbols-outlined"
                            aria-hidden="true"
                          >
                            open_in_new
                          </span>
                        </a>
                      )}
                    </div>
                  </div>
                </header>

                {isLoadingDetail ? (
                  <Skeleton variant="text" lines={6} />
                ) : selectedItem.contentStatus === 'FAILED' ||
                  !selectedItem.content?.trim() ? (
                  <>
                    <InlineCallout
                      variant="warning"
                      title="원문 본문을 직접 추출할 수 없습니다"
                    >
                      원본 사이트가 본문 추출을 제한하거나 동적 렌더링(SPA)을 사용 중입니다. 피드 기본 요약문을 표시하며 상단 버튼으로 원문 사이트를 열 수 있습니다.
                    </InlineCallout>
                    <div className="feeds-reader-body">
                      {splitParagraphs(
                        selectedItem.summary || '요약 내용이 없습니다.',
                      ).map((paragraph, idx) => (
                        <p key={idx}>{paragraph}</p>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="feeds-reader-body">
                    {splitParagraphs(selectedItem.content).map(
                      (paragraph, idx) => (
                        <p key={idx}>{paragraph}</p>
                      ),
                    )}
                  </div>
                )}
              </>
            ) : (
              <StateView
                kind="empty"
                icon="menu_book"
                title="읽을 글을 선택하세요"
                description="좌측 목록에서 아티클을 선택하면 본문과 원문 링크가 여기에 표시됩니다."
              />
            )}
          </article>
        </div>
      )}

      <KeywordFilterModal
        isOpen={modalParam === 'keyword-filter'}
        rules={effectiveRules}
        isBusy={isModalBusy}
        onClose={() => updateQueryParams((p) => p.delete('modal'))}
        onCreateRule={handleCreateRule}
        onUpdateRule={handleUpdateRule}
        onDeleteRule={async (id) => handleDeleteRule(id)}
      />

      <FeedSourcesModal
        isOpen={modalParam === 'feed-sources'}
        sources={effectiveSources}
        isGuest={isGuest && !isOwner}
        isBusy={isModalBusy}
        onClose={() => updateQueryParams((p) => p.delete('modal'))}
        onCreateSource={handleCreateSource}
        onToggleSourceActive={handleToggleSourceActive}
        onSyncSource={handleSyncSource}
        onDeleteSource={handleDeleteSource}
      />
    </section>
  );
};

export default FeedsPage;
