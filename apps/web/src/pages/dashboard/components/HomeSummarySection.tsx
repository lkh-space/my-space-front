import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUser } from '../../../entities/auth';
import {
  getHomeSummary,
  type HomeDocumentSummary,
  type HomeSectionKey,
  type HomeSectionState,
  type HomeSummaryResponse,
} from '../../../entities/home';
import {
  formatNotificationDday,
  formatNotificationRelativeTime,
  setOwnerHasUnreadNotifications,
  type NotificationItem,
} from '../../../entities/notification';
import {
  fetchSpaceSample,
  useGuestSandbox,
} from '../../../entities/sandbox';
import {
  calculateActiveMonthlyTotalKrw,
  computeScheduleDerivedState,
  formatDaysDifference,
  formatKrw,
  type ScheduleItem,
} from '../../../entities/schedule';
import {
  Button,
  InlineCallout,
  Skeleton,
  StateView,
  StatusBadge,
  WidgetErrorBoundary,
  useOnlineStatus,
} from '../../../shared/ui';

const QUICK_TOOLS = [
  {
    path: '/tools/documents/pdf/merge',
    label: 'PDF 도구',
    desc: '병합·분할·암호 해제',
    icon: 'picture_as_pdf',
  },
  {
    path: '/tools/images/compress',
    label: '이미지 압축',
    desc: 'Web Worker 로컬 최적화',
    icon: 'compress',
  },
  {
    path: '/tools/development/cron',
    label: 'Cron 생성기',
    desc: '실행 주기 미리보기',
    icon: 'schedule',
  },
  {
    path: '/tools/calculator/salary',
    label: '급여 계산기',
    desc: '4대보험 실수령액 산출',
    icon: 'calculate',
  },
] as const;

function buildGuestHomeSummary(
  notes: ReturnType<typeof useGuestSandbox>['notes'],
  feedItems: ReturnType<typeof useGuestSandbox>['feedItems'],
  schedules: ReturnType<typeof useGuestSandbox>['schedules'],
  notifications: ReturnType<typeof useGuestSandbox>['notifications'],
): HomeSummaryResponse {
  const recentDocuments: HomeDocumentSummary[] = [...notes]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, 4)
    .map((n) => ({
      id: n.id,
      folderId: n.folderId,
      title: n.title,
      tags: n.tags,
      currentVersion: 1,
      updatedAt: n.updatedAt,
    }));

  const scheduleItems: ScheduleItem[] = schedules.map((s) => {
    const def =
      s.type === 'subscription'
        ? {
            scheduleType: 'RECURRING_PAYMENT' as const,
            title: s.title,
            category: s.category ?? '구독',
            baseDate: s.baseDate ?? s.targetDate,
            daysBefore: s.daysBefore ?? [3],
            isActive: s.isActive ?? true,
            amountKrw: s.amountKrw ?? 0,
            cycleUnit: s.cycleUnit ?? ('MONTH' as const),
            cycleInterval: s.cycleInterval ?? 1,
          }
        : s.type === 'expiry'
          ? {
              scheduleType: 'EXPIRATION' as const,
              title: s.title,
              category: s.category ?? '만료',
              baseDate: s.baseDate ?? s.targetDate,
              daysBefore: s.daysBefore ?? [7],
              isActive: s.isActive ?? true,
            }
          : {
              scheduleType: 'SINGLE_DATE' as const,
              title: s.title,
              category: s.category ?? '기념일',
              baseDate: s.baseDate ?? s.targetDate,
              daysBefore: s.daysBefore ?? [7],
              isActive: s.isActive ?? true,
              annualRepeat: s.annualRepeat ?? false,
            };

    const derived = computeScheduleDerivedState(def);
    return {
      id: s.id,
      definition: def,
      targetDate: derived.targetDate,
      daysDifference: derived.daysDifference,
      status: derived.status,
      version: s.version ?? 1,
    };
  });

  const upcomingSchedules = scheduleItems.filter(
    (item) => item.status === 'DUE' || item.status === 'DUE_SOON',
  );
  const overdueSchedules = scheduleItems.filter(
    (item) => item.status === 'EXPIRED',
  );
  const monthlyTotalKrw = calculateActiveMonthlyTotalKrw(scheduleItems);
  const unreadPriorityFeedCount = feedItems.filter(
    (item) => item.classification === 'PRIORITY' && !item.isRead,
  ).length;
  const unreadNotifications: NotificationItem[] = notifications
    .filter((n) => !n.isRead)
    .map((n) => ({
      id: n.id,
      scheduleItemId: n.scheduleItemId ?? '',
      targetDate: n.targetDate ?? '',
      daysBefore: n.daysBefore ?? 0,
      title: n.title,
      message: n.message,
      targetRoute: n.targetRoute ?? '/notifications',
      isRead: n.isRead,
      isCatchup: Boolean(n.isCatchup),
      createdAt: n.createdAt,
    }));

  return {
    recentDocuments: { status: 'SUCCESS', data: recentDocuments },
    upcomingSchedules: { status: 'SUCCESS', data: upcomingSchedules },
    overdueSchedules: { status: 'SUCCESS', data: overdueSchedules },
    monthlyTotalKrw: { status: 'SUCCESS', data: monthlyTotalKrw },
    unreadPriorityFeedCount: {
      status: 'SUCCESS',
      data: unreadPriorityFeedCount,
    },
    unreadNotifications: { status: 'SUCCESS', data: unreadNotifications },
    updatedAt: new Date().toISOString(),
  };
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

interface SectionErrorCardProps {
  title: string;
  errorMessage?: string;
  isRetrying: boolean;
  onRetry: () => void;
}

const SectionErrorInline: React.FC<SectionErrorCardProps> = ({
  title,
  errorMessage,
  isRetrying,
  onRetry,
}) => (
  <StateView
    kind="error"
    compact
    title={title}
    description={errorMessage ?? '데이터를 불러오지 못했습니다.'}
    action={
      <Button
        variant="secondary"
        size="sm"
        isLoading={isRetrying}
        onClick={onRetry}
      >
        다시 시도
      </Button>
    }
  />
);

function renderScheduleCardContent(
  upcoming: HomeSectionState<ScheduleItem[]> | undefined,
  overdue: HomeSectionState<ScheduleItem[]> | undefined,
  monthly: HomeSectionState<number> | undefined,
  retryingSections: Set<HomeSectionKey>,
  onRetrySections: (sections: HomeSectionKey[]) => void,
): React.ReactNode {
  const anyError =
    upcoming?.status === 'ERROR' ||
    overdue?.status === 'ERROR' ||
    monthly?.status === 'ERROR';

  if (anyError && !upcoming && !overdue && !monthly) {
    return null;
  }

  return (
    <div className="home-summary-card-body">
      {monthly?.status === 'ERROR' ? (
        <SectionErrorInline
          title="월 구독 합계 조회 실패"
          errorMessage={monthly.error.detail}
          isRetrying={retryingSections.has('monthlyTotalKrw')}
          onRetry={() => onRetrySections(['monthlyTotalKrw'])}
        />
      ) : (
        <div className="home-summary-stat-row">
          <span className="home-summary-stat-label">월 환산 구독 합계</span>
          <strong className="home-summary-stat-value">
            {monthly?.status === 'SUCCESS' ? formatKrw(monthly.data) : '0원'}
          </strong>
        </div>
      )}

      {overdue?.status === 'ERROR' ? (
        <SectionErrorInline
          title="만료 경과 일정 조회 실패"
          errorMessage={overdue.error.detail}
          isRetrying={retryingSections.has('overdueSchedules')}
          onRetry={() => onRetrySections(['overdueSchedules'])}
        />
      ) : (
        overdue?.status === 'SUCCESS' &&
        overdue.data.length > 0 && (
          <div className="home-summary-alert-chip">
            <StatusBadge variant="danger" icon="warning">
              만료 경과 {overdue.data.length}건
            </StatusBadge>
          </div>
        )
      )}

      {upcoming?.status === 'ERROR' ? (
        <SectionErrorInline
          title="임박 일정 조회 실패"
          errorMessage={upcoming.error.detail}
          isRetrying={retryingSections.has('upcomingSchedules')}
          onRetry={() => onRetrySections(['upcomingSchedules'])}
        />
      ) : upcoming?.status === 'SUCCESS' && upcoming.data.length > 0 ? (
        <ul className="home-summary-list">
          {upcoming.data.slice(0, 3).map((item) => (
            <li key={item.id} className="home-summary-list-row">
              <span className="home-summary-list-title">
                {item.definition.title}
              </span>
              <span className="home-summary-list-meta">
                {formatDaysDifference(item.daysDifference)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        upcoming?.status === 'SUCCESS' && (
          <p className="home-summary-empty-hint">임박한 일정이 없습니다.</p>
        )
      )}
    </div>
  );
}

export const HOME_REVALIDATE_INTERVAL_MS = 5 * 60 * 1000;

export const HomeSummarySection: React.FC = () => {
  const { user, isOwner, isGuest, isLoading: isAuthLoading, sessionGeneration, redirectToLogin } =
    useCurrentUser();
  const isOnline = useOnlineStatus();
  const sandbox = useGuestSandbox();

  const [ownerSummary, setOwnerSummary] = useState<HomeSummaryResponse | null>(
    null,
  );
  const [isLoadingSummary, setIsLoadingSummary] = useState<boolean>(false);
  const [summaryFatalError, setSummaryFatalError] = useState<string | null>(
    null,
  );
  const [retryingSections, setRetryingSections] = useState<
    Set<HomeSectionKey>
  >(() => new Set());

  const sessionGenRef = useRef(sessionGeneration);
  sessionGenRef.current = sessionGeneration;
  const controllerRef = useRef<AbortController | null>(null);
  const isFetchingRef = useRef(false);
  const guestHydrateRef = useRef(false);

  const loadAllOwnerSummary = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (!isOwner) {
        return;
      }
      if (silent && isFetchingRef.current) {
        return;
      }

      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      isFetchingRef.current = true;
      const capturedGen = sessionGenRef.current;

      if (!silent) {
        setIsLoadingSummary(true);
        setSummaryFatalError(null);
      }

      try {
        const result = await getHomeSummary(undefined, controller.signal);
        if (
          controller.signal.aborted ||
          sessionGenRef.current !== capturedGen
        ) {
          return;
        }
        setOwnerSummary(result);
        setSummaryFatalError(null);
        if (result.unreadNotifications?.status === 'SUCCESS') {
          setOwnerHasUnreadNotifications(
            result.unreadNotifications.data.length > 0,
            capturedGen,
          );
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          sessionGenRef.current !== capturedGen
        ) {
          return;
        }
        if (!silent) {
          setSummaryFatalError(
            err instanceof Error
              ? err.message
              : '홈랩 백엔드 서버에 연결할 수 없습니다.',
          );
        }
      } finally {
        if (controllerRef.current === controller) {
          isFetchingRef.current = false;
        }
        if (
          !controller.signal.aborted &&
          sessionGenRef.current === capturedGen &&
          !silent
        ) {
          setIsLoadingSummary(false);
        }
      }
    },
    [isOwner],
  );

  useEffect(() => {
    if (!isOwner) {
      controllerRef.current?.abort();
      isFetchingRef.current = false;
      setOwnerSummary(null);
      return;
    }
    void loadAllOwnerSummary();
    return () => {
      controllerRef.current?.abort();
      isFetchingRef.current = false;
    };
  }, [isOwner, loadAllOwnerSummary]);

  // OWNER 활성 탭·온라인 상태일 때 5분 주기로 사일런트 백그라운드 재검증 (FE-001, FE-005, FE-009)
  useEffect(() => {
    if (!isOwner || !isOnline) {
      return;
    }
    const intervalId = window.setInterval(() => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      void loadAllOwnerSummary({ silent: true });
    }, HOME_REVALIDATE_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isOwner, isOnline, loadAllOwnerSummary]);

  // GUEST 홈 진입 시 읽기 전용 샘플 1회 시도 (실패 시 번들 시드 유지)
  useEffect(() => {
    if (!isGuest || isOwner || guestHydrateRef.current) {
      return;
    }
    if (sandbox.isHydratedFromServer) {
      return;
    }
    guestHydrateRef.current = true;
    const capturedGen = sessionGenRef.current;

    void fetchSpaceSample('home')
      .then((payload) => {
        if (sessionGenRef.current === capturedGen) {
          sandbox.store.applyServerSample('home', payload);
        }
      })
      .catch(() => {
        // 무시
      });
  }, [isGuest, isOwner, sandbox.isHydratedFromServer, sandbox.store]);

  const handleRetrySections = async (sections: HomeSectionKey[]) => {
    if (!isOwner || sections.length === 0) {
      return;
    }

    const capturedGen = sessionGenRef.current;
    setRetryingSections((prev) => {
      const next = new Set(prev);
      sections.forEach((s) => next.add(s));
      return next;
    });

    try {
      const partial = await getHomeSummary(sections);
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      setOwnerSummary((prev) => ({
        upcomingSchedules:
          partial.upcomingSchedules ?? prev?.upcomingSchedules,
        overdueSchedules: partial.overdueSchedules ?? prev?.overdueSchedules,
        monthlyTotalKrw: partial.monthlyTotalKrw ?? prev?.monthlyTotalKrw,
        unreadPriorityFeedCount:
          partial.unreadPriorityFeedCount ?? prev?.unreadPriorityFeedCount,
        recentDocuments: partial.recentDocuments ?? prev?.recentDocuments,
        unreadNotifications:
          partial.unreadNotifications ?? prev?.unreadNotifications,
        updatedAt: partial.updatedAt,
      }));
      if (partial.unreadNotifications?.status === 'SUCCESS') {
        setOwnerHasUnreadNotifications(
          partial.unreadNotifications.data.length > 0,
          capturedGen,
        );
      }
    } catch (err) {
      if (sessionGenRef.current !== capturedGen) {
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : '카드 데이터를 다시 불러오지 못했습니다.';
      setOwnerSummary((prev) => {
        if (!prev) {
          return prev;
        }
        const next = { ...prev };
        for (const section of sections) {
          (next as Record<string, unknown>)[section] = {
            status: 'ERROR',
            error: { detail: message },
          };
        }
        return next;
      });
    } finally {
      if (sessionGenRef.current === capturedGen) {
        setRetryingSections((prev) => {
          const next = new Set(prev);
          sections.forEach((s) => next.delete(s));
          return next;
        });
      }
    }
  };

  const guestSummary = useMemo(() => {
    if (!(isGuest && !isOwner)) {
      return null;
    }
    return buildGuestHomeSummary(
      sandbox.notes,
      sandbox.feedItems,
      sandbox.schedules,
      sandbox.notifications,
    );
  }, [
    isGuest,
    isOwner,
    sandbox.notes,
    sandbox.feedItems,
    sandbox.schedules,
    sandbox.notifications,
  ]);

  const activeSummary = isGuest && !isOwner ? guestSummary : ownerSummary;

  return (
    <section className="home-briefing-section" aria-label="개인 공간 브리핑 및 빠른 도구">
      <div className="home-briefing-header">
        <div className="home-briefing-title-row">
          <h2 className="home-briefing-heading">오늘의 브리핑</h2>
          {isGuest && !isOwner && (
            <StatusBadge variant="info" icon="visibility">
              체험 샌드박스 데이터
            </StatusBadge>
          )}
          {isOwner && !isOnline && (
            <StatusBadge variant="warning" icon="cloud_off">
              오프라인 모드
            </StatusBadge>
          )}
        </div>

        {isOwner && (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<span className="material-symbols-outlined">refresh</span>}
            isLoading={isLoadingSummary}
            disabled={isLoadingSummary || !isOnline}
            onClick={() => void loadAllOwnerSummary()}
          >
            브리핑 새로고침
          </Button>
        )}
      </div>

      {!isAuthLoading && !user ? (
        <InlineCallout
          variant="info"
          title="개인 공간 연동 안내"
          action={
            <Button variant="primary" size="sm" onClick={redirectToLogin}>
              Authelia 로그인
            </Button>
          }
        >
          로그인하면 최근 노트, 관심 피드, 임박한 일정 및 알림 요약이 여기에 표시됩니다. 로그인 없이도 아래 빠른 도구와 로컬 유틸리티 15종을 즉시 사용할 수 있습니다.
        </InlineCallout>
      ) : null}

      {isOwner && summaryFatalError && (
        <InlineCallout
          variant="warning"
          title="홈랩 백엔드 서버에 연결할 수 없습니다"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadAllOwnerSummary()}
            >
              전체 다시 시도
            </Button>
          }
        >
          {summaryFatalError} 서버 연결과 무관하게 아래 빠른 도구 및 로컬 유틸리티는 정상 사용할 수 있습니다.
        </InlineCallout>
      )}

      {isOwner && isLoadingSummary && !ownerSummary ? (
        <div className="home-briefing-top-grid" aria-label="홈 브리핑 불러오는 중" role="status">
          <div className="home-briefing-card">
            <Skeleton variant="text" width="40%" height={20} />
            <Skeleton variant="text" lines={3} />
          </div>
          <div className="home-briefing-card">
            <Skeleton variant="text" width="45%" height={20} />
            <Skeleton variant="text" lines={3} />
          </div>
        </div>
      ) : (
        user &&
        activeSummary && (
          <div className="home-briefing-top-grid">
            {/* 좌측(더 넓음): 최근 기록 (recentDocuments) */}
            <WidgetErrorBoundary title="최근 기록 카드 오류">
              <article className="home-briefing-card">
                <div className="home-briefing-card-header">
                  <h3 className="home-briefing-card-title">최근 노트 기록</h3>
                  <Link to="/spaces/notes" className="home-briefing-card-link">
                    노트 공간 열기 →
                  </Link>
                </div>

                {activeSummary.recentDocuments?.status === 'ERROR' ? (
                  <SectionErrorInline
                    title="최근 노트를 불러오지 못했습니다"
                    errorMessage={activeSummary.recentDocuments.error.detail}
                    isRetrying={retryingSections.has('recentDocuments')}
                    onRetry={() =>
                      void handleRetrySections(['recentDocuments'])
                    }
                  />
                ) : activeSummary.recentDocuments?.status === 'SUCCESS' &&
                  activeSummary.recentDocuments.data.length > 0 ? (
                  <ul className="home-summary-list">
                    {activeSummary.recentDocuments.data
                      .slice(0, 4)
                      .map((doc) => (
                        <li key={doc.id} className="home-summary-list-row">
                          <Link
                            to={`/spaces/notes/${doc.id}`}
                            className="home-summary-list-link"
                          >
                            <span className="home-summary-list-title">
                              {doc.title}
                            </span>
                            <span className="home-summary-list-meta">
                              v{doc.currentVersion} ·{' '}
                              {formatShortDate(doc.updatedAt)}
                            </span>
                          </Link>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="home-summary-empty-hint">
                    최근 수정한 노트가 없습니다.
                  </p>
                )}
              </article>
            </WidgetErrorBoundary>

            {/* 우측: 피드·알림 브리핑 */}
            <WidgetErrorBoundary title="피드 및 알림 카드 오류">
              <article className="home-briefing-card">
                <div className="home-briefing-card-header">
                  <h3 className="home-briefing-card-title">피드·알림 요약</h3>
                  <Link
                    to="/notifications"
                    className="home-briefing-card-link"
                  >
                    알림함 보기 →
                  </Link>
                </div>

                {activeSummary.unreadPriorityFeedCount?.status === 'ERROR' ? (
                  <SectionErrorInline
                    title="관심 피드 수 조회 실패"
                    errorMessage={
                      activeSummary.unreadPriorityFeedCount.error.detail
                    }
                    isRetrying={retryingSections.has('unreadPriorityFeedCount')}
                    onRetry={() =>
                      void handleRetrySections(['unreadPriorityFeedCount'])
                    }
                  />
                ) : (
                  <div className="home-summary-stat-row">
                    <span className="home-summary-stat-label">
                      미열람 관심 키워드 피드
                    </span>
                    <Link
                      to="/spaces/feeds?filter=unread&view=priority"
                      className="home-summary-stat-link"
                    >
                      {activeSummary.unreadPriorityFeedCount?.status === 'SUCCESS'
                        ? `${activeSummary.unreadPriorityFeedCount.data}건`
                        : '0건'}
                    </Link>
                  </div>
                )}

                {activeSummary.unreadNotifications?.status === 'ERROR' ? (
                  <SectionErrorInline
                    title="미확인 알림 조회 실패"
                    errorMessage={
                      activeSummary.unreadNotifications.error.detail
                    }
                    isRetrying={retryingSections.has('unreadNotifications')}
                    onRetry={() =>
                      void handleRetrySections(['unreadNotifications'])
                    }
                  />
                ) : activeSummary.unreadNotifications?.status === 'SUCCESS' &&
                  activeSummary.unreadNotifications.data.length > 0 ? (
                  <ul className="home-summary-list">
                    {activeSummary.unreadNotifications.data
                      .slice(0, 3)
                      .map((noti) => (
                        <li key={noti.id} className="home-summary-list-row">
                          <span className="home-summary-list-title">
                            {noti.title}
                          </span>
                          <span className="home-summary-list-meta">
                            {formatNotificationDday(noti.daysBefore)} ·{' '}
                            {formatNotificationRelativeTime(noti.createdAt)}
                          </span>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="home-summary-empty-hint">
                    읽지 않은 알림이 없습니다.
                  </p>
                )}
              </article>
            </WidgetErrorBoundary>
          </div>
        )
      )}

      {/* 하단 3열 카드: 일정·갱신 / AI 상태 / 빠른 도구 실행 (2x2 그리드) */}
      <div className="home-briefing-bottom-grid">
        <WidgetErrorBoundary title="일정·갱신 카드 오류">
          <article className="home-briefing-card">
            <div className="home-briefing-card-header">
              <h3 className="home-briefing-card-title">일정·갱신 현황</h3>
              <Link
                to="/spaces/schedules"
                className="home-briefing-card-link"
              >
                일정 관리 →
              </Link>
            </div>
            {activeSummary ? (
              renderScheduleCardContent(
                activeSummary.upcomingSchedules,
                activeSummary.overdueSchedules,
                activeSummary.monthlyTotalKrw,
                retryingSections,
                (sections) => void handleRetrySections(sections),
              )
            ) : (
              <p className="home-summary-empty-hint">
                로그인 후 정기 결제 합계 및 만료 임박 일정을 확인할 수 있습니다.
              </p>
            )}
          </article>
        </WidgetErrorBoundary>

        <article className="home-briefing-card">
          <div className="home-briefing-card-header">
            <h3 className="home-briefing-card-title">AI 워크스페이스 상태</h3>
            <Link to="/spaces/ai" className="home-briefing-card-link">
              AI 열기 →
            </Link>
          </div>
          <div className="home-summary-card-body">
            <StatusBadge
              variant={isGuest && !isOwner ? 'info' : 'success'}
              icon={isGuest && !isOwner ? 'smart_toy' : 'graphic_eq'}
            >
              {isGuest && !isOwner
                ? '체험 모의 응답 활성'
                : '음성 PTT · 텍스트 RAG 대기'}
            </StatusBadge>
            <p className="home-summary-empty-hint">
              {isGuest && !isOwner
                ? '방문자 모드에서는 외부 LLM 대신 사전 정의된 모의 어시스턴트가 응답합니다.'
                : '노트와 피드 컨텍스트 기반 대화 및 마크다운 저장을 지원합니다.'}
            </p>
          </div>
        </article>

        <article className="home-briefing-card">
          <div className="home-briefing-card-header">
            <h3 className="home-briefing-card-title">빠른 도구 실행</h3>
            <Link to="/tools" className="home-briefing-card-link">
              전체 도구 15종 →
            </Link>
          </div>
          <div className="home-quick-tools-grid">
            {QUICK_TOOLS.map((tool) => (
              <Link key={tool.path} to={tool.path} className="home-quick-tool-tile">
                <span
                  className="material-symbols-outlined home-quick-tool-icon"
                  aria-hidden="true"
                >
                  {tool.icon}
                </span>
                <span className="home-quick-tool-label">{tool.label}</span>
                <span className="home-quick-tool-desc">{tool.desc}</span>
              </Link>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
};

export default HomeSummarySection;
