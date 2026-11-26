import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createGuestSandboxStore } from './guestSandboxStore';

describe('GuestSandboxStore (FE-005, ADR-0007)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('노트·피드·일정·알림·AI 샘플의 생성·수정·삭제·검색 및 초기화를 인메모리에서 처리한다', () => {
    const store = createGuestSandboxStore(true);
    const initialCount = store.getSnapshot().notes.length;

    const created = store.createNote({
      title: '체험 메모 추가',
      content: '새로고침 전까지 유지되는 메모',
      tags: ['메모'],
    });
    expect(store.getSnapshot().notes.length).toBe(initialCount + 1);
    expect(store.searchNotes('체험 메모')).toHaveLength(1);

    const updated = store.updateNote(created.id, {
      title: '수정된 체험 메모',
    });
    expect(updated?.title).toBe('수정된 체험 메모');

    store.markFeedAsRead('sample-item-1');
    expect(
      store.getSnapshot().feedItems.find((i) => i.id === 'sample-item-1')
        ?.isRead,
    ).toBe(true);

    store.markAllFeedsAsRead();
    expect(store.getSnapshot().feedItems.every((i) => i.isRead)).toBe(true);

    const sched = store.createSchedule({
      title: '신규 체험 일정',
      type: 'dday',
      targetDate: '2026-12-31',
    });
    expect(store.getSnapshot().schedules.some((s) => s.id === sched.id)).toBe(
      true,
    );

    const aiTurn = store.appendAiSampleTurn('일정 보여줘');
    expect(aiTurn.assistantMessage.content).toContain('체험 모의 응답');

    store.markAllNotificationsAsRead();
    expect(store.getSnapshot().notifications.every((n) => n.isRead)).toBe(
      true,
    );

    store.deleteNote(created.id);
    store.deleteSchedule(sched.id);

    // 초기화 시 초기 번들 시드 데이터로 즉각 복원되어야 함
    store.resetToInitialSeed();
    const resetState = store.getSnapshot();
    expect(resetState.notes.length).toBe(initialCount);
    expect(resetState.feedItems.some((i) => !i.isRead)).toBe(true);
    expect(resetState.notifications.some((n) => !n.isRead)).toBe(true);
    expect(resetState.aiMessages).toHaveLength(1);
    expect(resetState.isGuest).toBe(true);
  });

  it('브라우저 영속 저장소(localStorage, sessionStorage)에는 어떤 데이터도 기록하지 않는다', () => {
    const localSetSpy = vi.spyOn(Storage.prototype, 'setItem');
    const store = createGuestSandboxStore(true);

    store.createNote({ title: '비밀 테스트', content: '본문' });
    store.createSchedule({
      title: '일정',
      type: 'expiry',
      targetDate: '2026-12-20',
    });
    store.markAllFeedsAsRead();
    store.appendAiSampleTurn('노트 저장해줘');
    store.resetToInitialSeed();

    expect(localSetSpy).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('두 스토어(탭) 인스턴스 간 변경은 서로 완전히 격리되어야 한다', () => {
    const tabA = createGuestSandboxStore(true);
    const tabB = createGuestSandboxStore(true);

    tabA.createNote({ title: '탭 A 전용 노트', content: 'tabA' });
    tabA.markAllFeedsAsRead();

    expect(tabA.searchNotes('탭 A 전용')).toHaveLength(1);
    expect(tabB.searchNotes('탭 A 전용')).toHaveLength(0);
    expect(tabB.getSnapshot().feedItems.some((i) => !i.isRead)).toBe(true);
  });

  it('applyServerSample로 서버 읽기 전용 샘플을 반영한 뒤 resetToInitialSeed로 초기화할 수 있다', () => {
    const store = createGuestSandboxStore(true);

    store.applyServerSample('notes', {
      space: 'notes',
      sampleVersion: 'srv-2026-11',
      data: {
        folders: {
          items: [{ id: 'f-1', parentId: null, name: '서버 샘플 폴더' }],
        },
        documents: [
          {
            id: 'srv-doc-1',
            title: '서버 제공 샘플 노트',
            content: '읽기 전용 시드',
            folderId: 'f-1',
            tags: ['server'],
            updatedAt: '2026-11-22T10:00:00.000Z',
          },
        ],
      },
    });

    expect(store.getSnapshot().sampleVersion).toBe('srv-2026-11');
    expect(store.getSnapshot().isHydratedFromServer).toBe(true);
    expect(store.getSnapshot().notes[0].title).toBe('서버 제공 샘플 노트');

    store.resetToInitialSeed();
    expect(store.getSnapshot().isHydratedFromServer).toBe(false);
    expect(store.searchNotes('서버 제공 샘플 노트')).toHaveLength(0);
  });

  it('setNotificationRead 토글, renewSchedule 갱신 및 OpenAPI ManagementSample 중첩 구조 하이드레이션을 지원한다', () => {
    const store = createGuestSandboxStore(true);

    store.applyServerSample('management', {
      space: 'management',
      sampleVersion: 'srv-mgmt-v2',
      data: {
        items: [
          {
            id: 'srv-exp-1',
            definition: {
              scheduleType: 'EXPIRATION',
              title: 'SSL 인증서',
              category: '인프라',
              baseDate: '2026-12-01',
              daysBefore: [30, 7],
              isActive: true,
            },
            targetDate: '2026-12-01',
            daysDifference: 9,
            status: 'DUE_SOON',
            version: 2,
          },
          {
            id: 'srv-sub-1',
            definition: {
              scheduleType: 'RECURRING_PAYMENT',
              title: '클라우드',
              category: '인프라',
              baseDate: '2026-11-10',
              daysBefore: [3],
              isActive: true,
              amountKrw: 14900,
              cycleUnit: 'MONTH',
              cycleInterval: 1,
            },
            targetDate: '2026-12-10',
            daysDifference: 18,
            status: 'ACTIVE',
            version: 1,
          },
        ],
        notifications: [
          {
            id: 'srv-noti-1',
            scheduleItemId: 'srv-exp-1',
            targetDate: '2026-12-01',
            daysBefore: 9,
            title: 'SSL 인증서 D-9',
            message: '갱신 필요',
            targetRoute: '/spaces/schedules?tab=expiry',
            isRead: false,
            isCatchup: true,
            createdAt: '2026-11-22T09:00:00.000Z',
          },
        ],
      },
    });

    const hydrated = store.getSnapshot();
    expect(hydrated.schedules).toHaveLength(2);
    expect(hydrated.schedules[0]).toMatchObject({
      id: 'srv-exp-1',
      type: 'expiry',
      category: '인프라',
      version: 2,
    });
    expect(hydrated.schedules[1]).toMatchObject({
      id: 'srv-sub-1',
      type: 'subscription',
      amountKrw: 14900,
      cycleUnit: 'MONTH',
    });

    const renewed = store.renewSchedule('srv-exp-1', '2027-12-01');
    expect(renewed).toMatchObject({
      baseDate: '2027-12-01',
      targetDate: '2027-12-01',
      version: 3,
    });

    store.setNotificationRead('srv-noti-1', true);
    expect(store.getSnapshot().notifications[0].isRead).toBe(true);
    store.setNotificationRead('srv-noti-1', false);
    expect(store.getSnapshot().notifications[0].isRead).toBe(false);
  });

  it('피드 출처 등록/중지/삭제(소속 글 연쇄 삭제), 키워드 필터 규칙 CRUD 및 FeedsSample 하이드레이션을 지원한다', () => {
    const store = createGuestSandboxStore(true);

    const addedSource = store.addFeedSource(
      'https://tech.example.invalid/rss.xml',
      '기술 블로그',
    );
    expect(
      store.getSnapshot().feeds.some((f) => f.id === addedSource.id),
    ).toBe(true);

    const paused = store.toggleFeedSourceActive(addedSource.id, false);
    expect(paused?.status).toBe('PAUSED');

    const rule = store.createFilterRule({
      keyword: 'TypeScript',
      ruleType: 'INCLUDE',
      weight: 9,
      isActive: true,
    });
    expect(
      store.getSnapshot().filterRules.some((r) => r.id === rule.id),
    ).toBe(true);

    const updatedRule = store.updateFilterRule(rule.id, {
      keyword: 'TypeScript',
      ruleType: 'EXCLUDE',
      weight: 5,
      isActive: true,
    });
    // EXCLUDE 전환 시 weight는 0으로 강제
    expect(updatedRule?.weight).toBe(0);

    store.deleteFilterRule(rule.id);
    expect(
      store.getSnapshot().filterRules.some((r) => r.id === rule.id),
    ).toBe(false);

    // FeedsSample 하이드레이션 후 출처 삭제 시 소속 아티클도 함께 삭제
    store.applyServerSample('feeds', {
      space: 'feeds',
      sampleVersion: 'srv-feeds-v2',
      data: {
        sources: [
          {
            id: 'srv-src-1',
            url: 'https://srv.invalid/rss.xml',
            title: '서버 샘플 피드',
            status: 'ACTIVE',
            lastSuccessAt: '2026-11-22T09:00:00.000Z',
          },
        ],
        items: [
          {
            id: 'srv-fi-1',
            sourceId: 'srv-src-1',
            title: '서버 샘플 아티클 1',
            url: 'https://srv.invalid/1',
            summary: '요약',
            content: '본문 내용',
            contentStatus: 'EXTRACTED',
            classification: 'PRIORITY',
            score: 7,
            isRead: false,
            isStarred: false,
            collectedAt: '2026-11-22T09:00:00.000Z',
            matchedKeywords: ['pwa'],
          },
        ],
        rules: [
          {
            id: 'srv-rule-1',
            keyword: 'pwa',
            ruleType: 'INCLUDE',
            weight: 7,
            isActive: true,
          },
        ],
      },
    });

    expect(store.getSnapshot().feedItems).toHaveLength(1);
    const readCount = store.markFilteredFeedsAsRead(
      (item) => item.sourceId === 'srv-src-1',
    );
    expect(readCount).toBe(1);
    expect(store.getSnapshot().feedItems[0].isRead).toBe(true);

    store.deleteFeedSource('srv-src-1');
    expect(store.getSnapshot().feeds).toHaveLength(0);
    expect(store.getSnapshot().feedItems).toHaveLength(0);
  });

  it('폴더 생성·수정(순환 부모 차단)·삭제(소속 노트 루트 승격) 및 AI 대화 초기화를 처리한다', () => {
    const store = createGuestSandboxStore(true);

    const parent = store.createFolder('상위 폴더');
    const child = store.createFolder('하위 폴더', parent.id);
    const note = store.createNote({
      title: '하위 폴더 노트',
      content: '내용',
      folderId: child.id,
    });

    // 순환 참조(자기 하위 폴더를 부모로 지정) 시도 시 기존 부모(null) 유지
    const circularAttempt = store.updateFolder(parent.id, {
      name: '상위 폴더 리네임',
      parentId: child.id,
    });
    expect(circularAttempt?.name).toBe('상위 폴더 리네임');
    expect(circularAttempt?.parentId).toBeNull();

    // 상위 폴더 삭제 시 하위 폴더도 함께 제거되고 노트는 루트(folderId: null)로 승격
    store.deleteFolder(parent.id);
    expect(
      store.getSnapshot().folders.some((f) => f.id === parent.id || f.id === child.id),
    ).toBe(false);
    expect(
      store.getSnapshot().notes.find((n) => n.id === note.id)?.folderId,
    ).toBeNull();

    // AI 대화 추가 후 초기화
    store.appendAiSampleTurn('노트 요약해줘');
    expect(store.getSnapshot().aiMessages.length).toBe(3);
    store.resetAiMessages();
    expect(store.getSnapshot().aiMessages).toHaveLength(1);
    expect(store.getSnapshot().aiMessages[0].role).toBe('assistant');
  });

  it('백엔드 v2 노트 샘플(body, tags 객체 배열)과 AI 샘플(USER/ASSISTANT, text)을 정규화하여 반영한다', () => {
    const store = createGuestSandboxStore(true);

    store.applyServerSample('notes', {
      space: 'notes',
      sampleVersion: 'srv-notes-v2',
      data: {
        folders: {
          items: [{ id: 'f-v2', parentId: null, name: 'v2 샘플 폴더' }],
        },
        tags: {
          items: [{ id: 't-1', name: 'architecture' }],
        },
        documents: [
          {
            id: 'srv-doc-v2',
            title: 'v2 노트 샘플',
            body: '# v2 본문',
            folderId: 'f-v2',
            tags: [{ id: 't-1', name: 'architecture' }, 'notes'],
            updatedAt: '2026-11-26T10:00:00.000Z',
          },
        ],
      },
    });

    expect(store.getSnapshot().notes[0]).toMatchObject({
      id: 'srv-doc-v2',
      title: 'v2 노트 샘플',
      content: '# v2 본문',
      tags: ['architecture', 'notes'],
    });

    store.applyServerSample('ai', {
      space: 'ai',
      sampleVersion: 'srv-ai-v2',
      data: {
        messages: [
          {
            id: 'ai-m1',
            role: 'USER',
            text: '시스템 상태 알려줘',
            createdAt: '2026-11-26T10:01:00.000Z',
          },
          {
            id: 'ai-m2',
            role: 'ASSISTANT',
            content: '모든 서비스가 정상입니다.',
            createdAt: '2026-11-26T10:01:05.000Z',
          },
        ],
      },
    });

    expect(store.getSnapshot().aiMessages).toEqual([
      {
        id: 'ai-m1',
        role: 'user',
        content: '시스템 상태 알려줘',
        createdAt: '2026-11-26T10:01:00.000Z',
      },
      {
        id: 'ai-m2',
        role: 'assistant',
        content: '모든 서비스가 정상입니다.',
        createdAt: '2026-11-26T10:01:05.000Z',
      },
    ]);
  });
});
