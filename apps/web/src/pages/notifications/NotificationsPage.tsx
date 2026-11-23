import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '../../entities/auth';
import {
  formatNotificationDday,
  formatNotificationRelativeTime,
  isSafeInternalRoute,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  setOwnerHasUnreadNotifications,
  type NotificationFilter,
  type NotificationItem,
} from '../../entities/notification';
import {
  fetchSpaceSample,
  useGuestSandbox,
  type SandboxNotificationEntity,
} from '../../entities/sandbox';
import {
  getCatchupAuditLog,
  type CatchupExecution,
} from '../../entities/schedule';
import {
  Button,
  InlineCallout,
  SegmentedControl,
  Skeleton,
  StateView,
  StatusBadge,
  useOnlineStatus,
  useOptionalToast,
} from '../../shared/ui';
import './notifications.css';

const PAGE_SIZE = 30;
const GUEST_TOAST_MESSAGE = '체험 데이터가 임시 반영되었습니다. (서버 미저장)';

function parseFilterParam(raw: string | null): NotificationFilter {
  return raw === 'unread' ? 'unread' : 'all';
}

function mapSandboxNotification(
  entity: SandboxNotificationEntity,
): NotificationItem {
  return {
    id: entity.id,
    scheduleItemId: entity.scheduleItemId ?? '',
    targetDate: entity.targetDate ?? '',
    daysBefore: entity.daysBefore ?? 0,
    title: entity.title,
    message: entity.message,
    targetRoute: entity.targetRoute ?? '/spaces/schedules',
    isRead: entity.isRead,
    isCatchup: Boolean(entity.isCatchup),
    createdAt: entity.createdAt,
  };
}

function getCatchupStatusLabel(status: CatchupExecution['status']): string {
  switch (status) {
    case 'RUNNING':
      return '실행 중';
    case 'COMPLETED':
      return '완료';
    case 'FAILED':
      return '실패';
  }
}

export const NotificationsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = parseFilterParam(searchParams.get('filter'));

  const { isGuest, isOwner, sessionGeneration } = useCurrentUser();
  const isOnline = useOnlineStatus();
  const toast = useOptionalToast();
  const sandbox = useGuestSandbox();

  const [ownerItems, setOwnerItems] = useState<NotificationItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [isMarkingAll, setIsMarkingAll] = useState<boolean>(false);

  const [catchupLogs, setCatchupLogs] = useState<CatchupExecution[]>([]);
  const [isCatchupExpanded, setIsCatchupExpanded] = useState<boolean>(false);

  const sessionGenRef = useRef(sessionGeneration);
  sessionGenRef.current = sessionGeneration;
  const ownerItemsRef = useRef<NotificationItem[]>(ownerItems);
  ownerItemsRef.current = ownerItems;
  const activeFetchControllerRef = useRef<AbortController | null>(null);
  const sampleHydratedAttemptedRef = useRef<boolean>(false);

  const loadOwnerNotifications = useCallback(
    async (currentFilter: NotificationFilter) => {
      if (!isOwner) {
        return;
      }

      activeFetchControllerRef.current?.abort();
      const controller = new AbortController();
      activeFetchControllerRef.current = controller;

      const capturedGen = sessionGenRef.current;
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const result = await listNotifications(
          {
            limit: PAGE_SIZE,
            isRead: currentFilter === 'unread' ? false : undefined,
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
        setNextCursor(result.meta.nextCursor);
        setHasMore(result.meta.hasMore);
        setOwnerHasUnreadNotifications(
          currentFilter === 'unread'
            ? result.items.length > 0
            : result.items.some((item) => !item.isRead),
          capturedGen,
        );
      } catch (err) {
        if (
          controller.signal.aborted ||
          sessionGenRef.current !== capturedGen
        ) {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : '알림 목록을 불러오는 중 오류가 발생했습니다.';
        setErrorMessage(message);
      } finally {
        if (
          !controller.signal.aborted &&
          sessionGenRef.current === capturedGen
        ) {
          setIsLoading(false);
        }
      }
    },
    [isOwner],
  );

  // OWNER 초기 목록 및 ?filter 변경 시 로드
  useEffect(() => {
    if (!isOwner) {
      return;
    }

    void loadOwnerNotifications(filter);

    return () => {
      activeFetchControllerRef.current?.abort();
    };
  }, [isOwner, filter, loadOwnerNotifications]);

  // OWNER Catch-up 감사 기록 독립 조회 (실패해도 알림함 본문 영향 없음)
  useEffect(() => {
    if (!isOwner) {
      setCatchupLogs([]);
      return;
    }

    const controller = new AbortController();
    const capturedGen = sessionGenRef.current;

    void getCatchupAuditLog({ page: 1, limit: 3 }, controller.signal)
      .then((res) => {
        if (
          !controller.signal.aborted &&
          sessionGenRef.current === capturedGen
        ) {
          setCatchupLogs(res.items);
        }
      })
      .catch(() => {
        // 부가 감사 정보 실패 시 조용히 무시
      });

    return () => {
      controller.abort();
    };
  }, [isOwner, sessionGeneration]);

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
        // 샘플 API 실패 시 초기 번들 시드 유지
      });
  }, [isGuest, isOwner, sandbox.isHydratedFromServer, sandbox.store]);

  const handleFilterChange = (nextFilter: NotificationFilter) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('filter', nextFilter);
    setSearchParams(nextParams, { replace: true });
  };

  const sandboxMappedAll = useMemo(
    () => sandbox.notifications.map(mapSandboxNotification),
    [sandbox.notifications],
  );

  const displayedItems = useMemo(() => {
    if (isGuest && !isOwner) {
      if (filter === 'unread') {
        return sandboxMappedAll.filter((item) => !item.isRead);
      }
      return sandboxMappedAll;
    }
    return ownerItems;
  }, [isGuest, isOwner, filter, sandboxMappedAll, ownerItems]);

  const unreadCount = useMemo(() => {
    if (isGuest && !isOwner) {
      return sandboxMappedAll.filter((item) => !item.isRead).length;
    }
    return ownerItems.filter((item) => !item.isRead).length;
  }, [isGuest, isOwner, sandboxMappedAll, ownerItems]);

  const handleLoadMore = async () => {
    if (!isOwner || !nextCursor || isLoadingMore) {
      return;
    }
    const capturedGen = sessionGenRef.current;
    setIsLoadingMore(true);

    try {
      const result = await listNotifications({
        cursor: nextCursor,
        limit: PAGE_SIZE,
        isRead: filter === 'unread' ? false : undefined,
      });
      if (sessionGenRef.current !== capturedGen) {
        return;
      }

      setOwnerItems((prev) => {
        const seen = new Set(prev.map((item) => item.id));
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
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      toast?.showToast({
        variant: 'danger',
        message:
          err instanceof Error
            ? err.message
            : '추가 알림을 불러오지 못했습니다.',
      });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsLoadingMore(false);
      }
    }
  };

  const handleToggleRead = async (item: NotificationItem) => {
    const nextRead = !item.isRead;

    if (isGuest && !isOwner) {
      sandbox.setNotificationRead(item.id, nextRead);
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
    setPendingIds((prev) => {
      const next = new Set(prev);
      next.add(item.id);
      return next;
    });

    try {
      const updated = await markNotificationRead(item.id, nextRead);
      if (sessionGenRef.current !== capturedGen) {
        return;
      }

      const updatedList = ownerItemsRef.current.map((entry) =>
        entry.id === item.id
          ? { ...entry, isRead: updated.isRead }
          : entry,
      );
      const nextItems =
        filter === 'unread' && updated.isRead
          ? updatedList.filter((entry) => entry.id !== item.id)
          : updatedList;
      setOwnerItems(nextItems);
      setOwnerHasUnreadNotifications(
        !updated.isRead ||
          nextItems.some((entry) => !entry.isRead) ||
          (filter === 'unread' && hasMore),
        capturedGen,
      );
    } catch (err) {
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      toast?.showToast({
        variant: 'danger',
        message:
          err instanceof Error
            ? err.message
            : '알림 상태를 변경하지 못했습니다.',
      });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setPendingIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    }
  };

  const handleMarkAllRead = async () => {
    if (isGuest && !isOwner) {
      sandbox.markAllNotificationsAsRead();
      toast?.showToast({
        variant: 'info',
        message: GUEST_TOAST_MESSAGE,
      });
      return;
    }

    if (!isOwner || isMarkingAll) {
      return;
    }

    const capturedGen = sessionGenRef.current;
    setIsMarkingAll(true);

    try {
      const result = await markAllNotificationsRead();
      if (sessionGenRef.current !== capturedGen) {
        return;
      }

      setOwnerItems((prev) => {
        if (filter === 'unread') {
          return [];
        }
        return prev.map((entry) => ({ ...entry, isRead: true }));
      });
      setOwnerHasUnreadNotifications(false, capturedGen);

      toast?.showToast({
        variant: 'success',
        message:
          result.count > 0
            ? `모든 알림(${result.count}건)을 읽음 처리했습니다.`
            : '모든 알림을 읽음 처리했습니다.',
      });
    } catch (err) {
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      toast?.showToast({
        variant: 'danger',
        message:
          err instanceof Error
            ? err.message
            : '전체 읽음 처리에 실패했습니다.',
      });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setIsMarkingAll(false);
      }
    }
  };

  const handleOpenTargetRoute = async (item: NotificationItem) => {
    if (!isSafeInternalRoute(item.targetRoute)) {
      return;
    }

    if (!item.isRead) {
      if (isGuest && !isOwner) {
        sandbox.setNotificationRead(item.id, true);
        toast?.showToast({
          variant: 'info',
          message: GUEST_TOAST_MESSAGE,
        });
      } else if (isOwner) {
        const capturedGen = sessionGenRef.current;
        try {
          await markNotificationRead(item.id, true);
          if (sessionGenRef.current === capturedGen) {
            setOwnerHasUnreadNotifications(
              ownerItemsRef.current.some(
                (entry) => entry.id !== item.id && !entry.isRead,
              ) ||
                (filter === 'unread' && hasMore),
              capturedGen,
            );
          }
        } catch {
          // 읽음 처리 실패 시에도 대상 화면 이동은 유지
        }
      }
    }

    navigate(item.targetRoute);
  };

  const handleResetGuestSandbox = () => {
    sandbox.resetToInitialSeed();
    toast?.showToast({
      variant: 'info',
      message: '체험 알림 데이터를 초기 샘플로 복원했습니다.',
    });
  };

  const latestCatchup = catchupLogs[0] ?? null;

  return (
    <section className="notifications-page" aria-labelledby="notifications-heading">
      <header className="notifications-header">
        <div className="notifications-title-group">
          <div className="notifications-title-row">
            <h1 id="notifications-heading" className="notifications-title">
              알림함
            </h1>
            <span className="notifications-unread-pill" aria-live="polite">
              미읽음 {unreadCount}건
            </span>
          </div>
          <p className="notifications-subtitle">
            정기 결제·만료 일정 임박 알림과 지연 보정(Catch-up) 알림을 모아보고 관리합니다.
          </p>
        </div>

        <div className="notifications-header-actions">
          {isOwner && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={
                <span className="material-symbols-outlined">refresh</span>
              }
              disabled={isLoading || !isOnline}
              onClick={() => void loadOwnerNotifications(filter)}
            >
              새로고침
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            leftIcon={
              <span className="material-symbols-outlined">done_all</span>
            }
            disabled={
              isMarkingAll ||
              unreadCount === 0 ||
              (isOwner && !isOnline)
            }
            isLoading={isMarkingAll}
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
          현재 표시된 알림은 서버 DB에 저장되지 않는 브라우저 메모리 샘플입니다. 읽음 처리를 테스트해도 실제 개인 데이터는 변경되지 않습니다.
        </InlineCallout>
      )}

      {isOwner && !isOnline && (
        <InlineCallout variant="warning" title="오프라인 상태">
          네트워크가 끊어져 최신 알림 동기화와 읽음 변경 요청이 제한됩니다. 연결이 복구된 뒤 새로고침을 눌러 주세요.
        </InlineCallout>
      )}

      {isOwner && latestCatchup && (
        <InlineCallout
          variant={latestCatchup.status === 'FAILED' ? 'warning' : 'info'}
          title="최근 재시작 복구(Catch-up) 감사 요약"
          className="notifications-catchup-panel"
        >
          <div className="notifications-catchup-summary">
            <span>
              마지막 실행 ({latestCatchup.taskKey}):{' '}
              <strong>{getCatchupStatusLabel(latestCatchup.status)}</strong> · 처리{' '}
              {latestCatchup.processedCount}건 (
              {formatNotificationRelativeTime(latestCatchup.toAt)})
            </span>
            {catchupLogs.length > 0 && (
              <button
                type="button"
                className="notifications-catchup-toggle"
                aria-expanded={isCatchupExpanded}
                onClick={() => setIsCatchupExpanded((prev) => !prev)}
              >
                <span>
                  {isCatchupExpanded
                    ? '감사 상세 접기'
                    : `최근 실행 이력 ${catchupLogs.length}건 보기`}
                </span>
                <span className="material-symbols-outlined" aria-hidden="true">
                  {isCatchupExpanded ? 'expand_less' : 'expand_more'}
                </span>
              </button>
            )}
            {isCatchupExpanded && (
              <ul className="notifications-catchup-list">
                {catchupLogs.map((log) => (
                  <li key={log.id} className="notifications-catchup-row">
                    <span>
                      {log.taskKey} · {getCatchupStatusLabel(log.status)}
                    </span>
                    <span>
                      처리 {log.processedCount}건 ·{' '}
                      {formatNotificationRelativeTime(log.toAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </InlineCallout>
      )}

      <div className="notifications-toolbar">
        <SegmentedControl<NotificationFilter>
          ariaLabel="알림 필터"
          size="sm"
          value={filter}
          onChange={handleFilterChange}
          options={[
            { value: 'all', label: '전체', icon: 'notifications' },
            {
              value: 'unread',
              label: '안 읽음',
              icon: 'mark_email_unread',
            },
          ]}
        />

        <span className="notifications-toolbar-meta">
          표시 {displayedItems.length}건
          {filter === 'unread' ? ' (안 읽음 필터 적용)' : ''}
        </span>
      </div>

      {isOwner && isLoading && ownerItems.length === 0 ? (
        <div
          className="notifications-skeleton-list"
          aria-label="알림 목록 불러오는 중"
          role="status"
        >
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="notifications-skeleton-card">
              <Skeleton variant="text" width="42%" height={18} />
              <Skeleton variant="text" lines={2} />
            </div>
          ))}
        </div>
      ) : isOwner && errorMessage ? (
        <StateView
          kind="error"
          title="알림 목록을 불러오지 못했습니다"
          description={errorMessage}
          action={
            <Button
              variant="primary"
              size="sm"
              onClick={() => void loadOwnerNotifications(filter)}
            >
              다시 시도
            </Button>
          }
        />
      ) : displayedItems.length === 0 ? (
        <StateView
          kind="empty"
          icon="notifications_paused"
          title={
            filter === 'unread'
              ? '읽지 않은 알림이 없습니다'
              : '표시할 알림이 없습니다'
          }
          description={
            filter === 'unread'
              ? '모든 예정 일정 알림을 확인했습니다. 전체 보기로 전환해 이전 알림을 확인할 수 있습니다.'
              : '일정·구독 관리에서 사전 알림을 등록하면 D-day 전후로 이곳에 알림이 도착합니다.'
          }
          action={
            filter === 'unread' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleFilterChange('all')}
              >
                전체 알림 보기
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/spaces/schedules')}
              >
                일정·구독 관리로 이동
              </Button>
            )
          }
        />
      ) : (
        <>
          <ul className="notifications-list">
            {displayedItems.map((item) => {
              const isItemPending = pendingIds.has(item.id);
              const canNavigate = isSafeInternalRoute(item.targetRoute);

              return (
                <li
                  key={item.id}
                  className={`notification-card ${item.isRead ? '' : 'is-unread'}`}
                >
                  <div className="notification-card-top">
                    <div className="notification-card-main">
                      <div className="notification-card-badges">
                        {!item.isRead && (
                          <span
                            className="notification-unread-dot"
                            aria-label="읽지 않은 알림"
                          />
                        )}
                        <StatusBadge
                          variant={item.isRead ? 'neutral' : 'info'}
                          icon="event"
                        >
                          {formatNotificationDday(item.daysBefore)}
                        </StatusBadge>
                        {item.isCatchup && (
                          <StatusBadge variant="warning" icon="history">
                            지연 보정(Catch-up)
                          </StatusBadge>
                        )}
                        {item.isRead ? (
                          <StatusBadge variant="success" icon="done">
                            읽음
                          </StatusBadge>
                        ) : (
                          <StatusBadge variant="info" icon="fiber_new">
                            새 알림
                          </StatusBadge>
                        )}
                      </div>

                      <h2 className="notification-card-title">{item.title}</h2>
                      <p className="notification-card-message">
                        {item.message}
                      </p>
                    </div>

                    <div className="notification-card-meta">
                      {item.targetDate && <span>예정일 {item.targetDate}</span>}
                      <span>
                        {formatNotificationRelativeTime(item.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div className="notification-card-actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isItemPending || (isOwner && !isOnline)}
                      isLoading={isItemPending}
                      onClick={() => void handleToggleRead(item)}
                    >
                      {item.isRead ? '안 읽음으로 표시' : '읽음 표시'}
                    </Button>
                    {canNavigate && (
                      <Button
                        variant="secondary"
                        size="sm"
                        rightIcon={
                          <span className="material-symbols-outlined">
                            arrow_forward
                          </span>
                        }
                        onClick={() => void handleOpenTargetRoute(item)}
                      >
                        바로가기
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {isOwner && hasMore && (
            <div className="notifications-load-more">
              <Button
                variant="secondary"
                size="md"
                isLoading={isLoadingMore}
                disabled={isLoadingMore || !isOnline}
                onClick={() => void handleLoadMore()}
              >
                알림 더 불러오기
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
};

export default NotificationsPage;
