import type { GuestSandboxSnapshot } from './types';

export const DEFAULT_SAMPLE_VERSION = 'v2-seed-1';

/**
 * 개인정보·실제 백엔드 ID를 포함하지 않는 방문자 인메모리 체험용 초기 시드 데이터를 생성합니다.
 * 호출 시마다 깊은 복사본을 반환하여 탭/스토어 인스턴스 간 참조 공유를 차단합니다.
 */
export function createInitialSandboxSeed(
  isGuest = false,
): GuestSandboxSnapshot {
  return {
    isGuest,
    sampleVersion: DEFAULT_SAMPLE_VERSION,
    isHydratedFromServer: false,
    revision: 0,
    folders: [
      { id: 'sample-folder-docs', parentId: null, name: '가이드 노트' },
      { id: 'sample-folder-notes', parentId: null, name: '작업 메모' },
    ],
    notes: [
      {
        id: 'sample-note-1',
        title: 'my-space 체험 워크스페이스 안내',
        content:
          '# 체험 모드 시작하기\n\n이 공간의 모든 노트, 피드, 일정 수정은 브라우저 메모리에서만 유지됩니다.',
        folderId: 'sample-folder-docs',
        tags: ['안내', '체험'],
        updatedAt: '2026-11-22T09:00:00.000Z',
      },
      {
        id: 'sample-note-2',
        title: '주간 홈랩 점검 체크리스트',
        content:
          '- Traefik 인증서 갱신 상태 확인\n- 백업 스냅샷 정합성 검증\n- 로컬 도구 PWA 오프라인 동작 테스트',
        folderId: 'sample-folder-notes',
        tags: ['체크리스트', '홈랩'],
        updatedAt: '2026-11-21T18:30:00.000Z',
      },
      {
        id: 'sample-note-3',
        title: '로컬 브라우저 도구 15종 요약',
        content:
          '계산기 5종, 개발 도구 5종, 이미지 도구 4종, 문서 도구(PDF/마크다운)를 외부 업로드 없이 체험해 보세요.',
        folderId: 'sample-folder-docs',
        tags: ['도구', '로컬'],
        updatedAt: '2026-11-20T12:15:00.000Z',
      },
    ],
    feeds: [
      {
        id: 'sample-feed-1',
        title: '웹 플랫폼 릴리스 노트',
        feedUrl: 'https://example.invalid/feeds/web-platform.xml',
        status: 'ACTIVE',
        lastSuccessAt: '2026-11-22T08:00:00.000Z',
      },
      {
        id: 'sample-feed-2',
        title: '보안 및 아키텍처 다이제스트',
        feedUrl: 'https://example.invalid/feeds/security.xml',
        status: 'ACTIVE',
        lastSuccessAt: '2026-11-22T07:45:00.000Z',
      },
    ],
    feedItems: [
      {
        id: 'sample-item-1',
        sourceId: 'sample-feed-1',
        title: 'PWA 오프라인 캐시 전략과 정적 에셋 격리',
        summary:
          '인증 API와 개인 데이터를 제외하고 로컬 유틸리티 번들을 프리캐시하는 패턴을 소개합니다.',
        content:
          '로컬 도구 번들과 폰트·스타일 에셋은 Cache-First로 프리캐시하고, /api/v1/* 인증 및 개인 공간 응답은 Network-Only로 격리하면 오프라인 내성과 보안성을 동시에 확보할 수 있습니다.\n\n특히 Service Worker 업데이트 시 이전 캐시를 안전하게 정리하는 버전 관리 전략이 중요합니다.',
        contentStatus: 'EXTRACTED',
        classification: 'PRIORITY',
        score: 8,
        matchedKeywords: ['pwa'],
        url: 'https://example.invalid/articles/pwa-cache',
        isRead: false,
        isStarred: true,
        publishedAt: '2026-11-22T08:00:00.000Z',
      },
      {
        id: 'sample-item-2',
        sourceId: 'sample-feed-2',
        title: 'ForwardAuth 동일 출처 CSRF 방어 가이드',
        summary:
          'SameSite 쿠키와 Origin 헤더 검증을 결합해 상태 변경 요청을 보호하는 체크리스트입니다.',
        content: null,
        contentStatus: 'FAILED',
        classification: 'NORMAL',
        score: 0,
        matchedKeywords: [],
        url: 'https://example.invalid/articles/csrf-origin',
        isRead: false,
        isStarred: false,
        publishedAt: '2026-11-21T15:00:00.000Z',
      },
      {
        id: 'sample-item-3',
        sourceId: 'sample-feed-1',
        title: 'Web Worker 이미지 처리 성능 측정',
        summary:
          '메인 스레드 50ms 이하 유지를 위한 ArrayBuffer Transferable 전환 사례입니다.',
        content:
          '브라우저 메인 스레드에서 10MB 이상 고해상도 이미지를 압축하거나 리사이즈할 때는 Transferable ArrayBuffer를 통해 소유권을 워커로 이전하여 복사 비용을 0에 가깝게 줄일 수 있습니다.',
        contentStatus: 'EXTRACTED',
        classification: 'NORMAL',
        score: 0,
        matchedKeywords: [],
        url: 'https://example.invalid/articles/worker-images',
        isRead: true,
        isStarred: false,
        publishedAt: '2026-11-19T11:20:00.000Z',
      },
    ],
    filterRules: [
      {
        id: 'sample-rule-1',
        keyword: 'pwa',
        ruleType: 'INCLUDE',
        weight: 8,
        isActive: true,
      },
      {
        id: 'sample-rule-2',
        keyword: '광고',
        ruleType: 'EXCLUDE',
        weight: 0,
        isActive: true,
      },
    ],
    schedules: [
      {
        id: 'sample-sched-1',
        title: '도메인 인증서 만료 확인',
        type: 'expiry',
        targetDate: '2026-12-01',
        category: '인증서/도메인',
        baseDate: '2026-12-01',
        daysBefore: [30, 7, 1],
        isActive: true,
        version: 1,
      },
      {
        id: 'sample-sched-2',
        title: '클라우드 백업 스토리지 결제일',
        type: 'subscription',
        targetDate: '2026-12-05',
        amountLabel: '월 9,900원',
        category: '클라우드/인프라',
        baseDate: '2026-11-05',
        daysBefore: [3, 1],
        isActive: true,
        amountKrw: 9900,
        cycleUnit: 'MONTH',
        cycleInterval: 1,
        version: 1,
      },
      {
        id: 'sample-sched-3',
        title: 'v2 마일스톤 회고 D-day',
        type: 'dday',
        targetDate: '2026-12-15',
        category: '기념일',
        baseDate: '2026-12-15',
        daysBefore: [7, 0],
        isActive: true,
        annualRepeat: true,
        version: 1,
      },
    ],
    notifications: [
      {
        id: 'sample-noti-1',
        title: '도메인 인증서 만료 D-9',
        message: '체험 샘플 알림: 만료 예정 항목을 관리 공간에서 확인하세요.',
        isRead: false,
        createdAt: '2026-11-22T07:30:00.000Z',
        scheduleItemId: 'sample-sched-1',
        targetDate: '2026-12-01',
        daysBefore: 9,
        targetRoute: '/spaces/schedules?tab=expiry',
        isCatchup: false,
      },
      {
        id: 'sample-noti-2',
        title: '클라우드 백업 스토리지 결제 예정',
        message: '체험 샘플 알림: 정기 결제 예정일 D-3입니다.',
        isRead: false,
        createdAt: '2026-11-22T06:45:00.000Z',
        scheduleItemId: 'sample-sched-2',
        targetDate: '2026-12-05',
        daysBefore: 3,
        targetRoute: '/spaces/schedules?tab=subscription',
        isCatchup: true,
      },
    ],
    aiMessages: [
      {
        id: 'sample-ai-1',
        role: 'assistant',
        content:
          '안녕하세요! 외부 방문자 체험 AI 모의 어시스턴트입니다. 체험 모드에서는 실제 외부 LLM 호출 없이 미리 정의된 시나리오 응답을 제공합니다.',
        createdAt: '2026-11-22T09:00:00.000Z',
      },
    ],
  };
}

/**
 * 외부 LLM·RAG 호출 없이 사전 정의된 체험 시나리오 응답을 생성합니다 (ADR-0007).
 */
export function generateSampleAiReply(prompt: string): string {
  const normalized = prompt.trim().toLowerCase();
  if (normalized.includes('노트') || normalized.includes('문서')) {
    return '[체험 모의 응답] 작성하신 내용은 브라우저 인메모리 샌드박스 노트에 임시 저장되며, 새로고침 시 샘플 데이터로 복원됩니다.';
  }
  if (normalized.includes('일정') || normalized.includes('구독')) {
    return '[체험 모의 응답] 현재 샘플 일정 3건(만료 1건, 구독 1건, D-day 1건)이 브라우저 메모리에 로드되어 있습니다.';
  }
  if (normalized.includes('피드') || normalized.includes('rss')) {
    return '[체험 모의 응답] 샘플 RSS 피드 읽음/별표 처리는 서버 DB에 기록되지 않고 현재 탭에서만 반영됩니다.';
  }
  return '[체험 모의 응답] 외부 방문자 모드에서는 실제 개인 데이터 RAG와 외부 AI 모델 호출이 비활성화되어 있으며, 로컬 15종 유틸리티와 샘플 시나리오를 자유롭게 테스트할 수 있습니다.';
}
