import type { TFunction } from 'i18next';

export interface WorkspaceNavEntry {
  id: 'dashboard' | 'pdf-tools' | 'dbml-tools' | 'docs' | 'ai-workspace';
  path: string;
  title: string;
  shortLabel: string;
  icon: string;
  category: '워크스페이스' | '유틸리티' | '시스템' | '탐색';
  categoryKey: 'workspace' | 'utility' | 'system' | 'explore';
  breadcrumbPage: string;
  badge?: string;
  end?: boolean;
  commandDescription: string;
  // 벤토 그리드(설치된 유틸리티) 전용 메타데이터
  isInstalledUtility: boolean;
  utilityTitle?: string;
  description?: string;
  statusTag?: string;
  lastUsed?: string;
}

/**
 * v1 대시보드(InstalledUtilitiesGrid) 호환용 레거시 내비게이션 목록 (Step 3 전환 후 제거)
 */
export const WORKSPACE_NAV_ENTRIES: WorkspaceNavEntry[] = [
  {
    id: 'dashboard',
    path: '/',
    title: '대시보드',
    shortLabel: '대시보드',
    icon: 'dashboard',
    category: '워크스페이스',
    categoryKey: 'workspace',
    breadcrumbPage: '대시보드',
    end: true,
    commandDescription: '대시보드 (Workspace Overview)',
    isInstalledUtility: false,
  },
  {
    id: 'pdf-tools',
    path: '/pdf-tools',
    title: 'PDF 유틸리티',
    shortLabel: 'PDF 도구',
    icon: 'picture_as_pdf',
    category: '유틸리티',
    categoryKey: 'utility',
    breadcrumbPage: 'PDF 처리 엔진',
    commandDescription: 'PDF 처리 엔진 (Merge, Split, Compress)',
    isInstalledUtility: true,
    utilityTitle: 'PDF 처리 엔진',
    description: 'PDF 문서 병합, 페이지 분할, 메타데이터 제거 및 로컬 최적화 처리',
    statusTag: 'ACTIVE',
    lastUsed: '12분 전 사용',
  },
  {
    id: 'dbml-tools',
    path: '/dbml-tools',
    title: 'DBML 유틸리티',
    shortLabel: 'DBML',
    icon: 'schema',
    category: '유틸리티',
    categoryKey: 'utility',
    breadcrumbPage: 'DBML 스키마',
    commandDescription: 'DBML 스키마 변환기 (PostgreSQL, MySQL, DDL)',
    isInstalledUtility: true,
    utilityTitle: 'DBML 스키마 변환기',
    description: 'DBML 기반 ERD 시각화 및 PostgreSQL/MySQL DDL 스키마 양방향 코드 생성',
    statusTag: 'READY',
    lastUsed: '1시간 전 사용',
  },
  {
    id: 'docs',
    path: '/docs',
    title: '마크다운 문서',
    shortLabel: '문서',
    icon: 'description',
    category: '워크스페이스',
    categoryKey: 'workspace',
    breadcrumbPage: '마크다운 문서',
    commandDescription: '마크다운 문서 뷰어',
    isInstalledUtility: true,
    utilityTitle: '마크다운 문서 뷰어',
    description: '로컬 개발 명세(Spec) 및 아키텍처 결정(ADR) 실시간 GFM 렌더링',
    statusTag: 'READY',
    lastUsed: '3시간 전 사용',
  },
  {
    id: 'ai-workspace',
    path: '/ai',
    title: 'AI Workspace',
    shortLabel: 'AI',
    icon: 'smart_toy',
    category: '워크스페이스',
    categoryKey: 'workspace',
    breadcrumbPage: 'AI Workspace',
    commandDescription: 'AI 워크스페이스 (로컬 지식 기반 AI 어시스턴트)',
    isInstalledUtility: true,
    utilityTitle: 'AI Workspace',
    description: '로컬 마크다운 문서 및 웹 리서치를 결합한 온디바이스 AI 에이전트',
    statusTag: 'ACTIVE',
    lastUsed: '방금 전 사용',
  },
];

/**
 * 대시보드 벤토 그리드에 노출되는 설치된 유틸리티 목록
 */
export const INSTALLED_UTILITIES = WORKSPACE_NAV_ENTRIES.filter(
  (entry) => entry.isInstalledUtility,
);

/* ==========================================================================
   my-space v2 2단 내비게이션 및 라우팅 규격 (DESIGN.md, FE-003)
   ========================================================================== */

export type ToolCategorySlug = 'documents' | 'images' | 'dev' | 'calc';

export interface V2NavItem {
  id: string;
  path: string;
  labelKey: string;
  defaultLabel: string;
  icon: string;
  group: 'spaces' | 'tools' | 'bottom';
  matchPathPrefixes?: string[];
  matchToolCategory?: ToolCategorySlug;
  exact?: boolean;
}

export interface QuickAddItem {
  id: string;
  path: string;
  labelKey: string;
  defaultLabel: string;
  icon: string;
}

export const SPACE_NAV_ITEMS: V2NavItem[] = [
  {
    id: 'home',
    path: '/',
    labelKey: 'nav.v2.home',
    defaultLabel: '홈',
    icon: 'home',
    group: 'spaces',
    exact: true,
  },
  {
    id: 'notes',
    path: '/spaces/notes',
    labelKey: 'nav.v2.notes',
    defaultLabel: '노트',
    icon: 'menu_book',
    group: 'spaces',
    matchPathPrefixes: ['/spaces/notes', '/docs'],
  },
  {
    id: 'feeds',
    path: '/spaces/feeds',
    labelKey: 'nav.v2.feeds',
    defaultLabel: '피드',
    icon: 'rss_feed',
    group: 'spaces',
    matchPathPrefixes: ['/spaces/feeds'],
  },
  {
    id: 'schedules',
    path: '/spaces/schedules',
    labelKey: 'nav.v2.schedules',
    defaultLabel: '관리',
    icon: 'folder',
    group: 'spaces',
    matchPathPrefixes: ['/spaces/schedules'],
  },
  {
    id: 'ai',
    path: '/spaces/ai',
    labelKey: 'nav.v2.ai',
    defaultLabel: 'AI',
    icon: 'smart_toy',
    group: 'spaces',
    matchPathPrefixes: ['/spaces/ai', '/ai'],
  },
];

export const TOOL_NAV_ITEMS: V2NavItem[] = [
  {
    id: 'tools-documents',
    path: '/tools?category=documents',
    labelKey: 'nav.v2.toolsDocuments',
    defaultLabel: '문서 도구',
    icon: 'description',
    group: 'tools',
    matchToolCategory: 'documents',
    matchPathPrefixes: ['/tools/documents', '/pdf-tools'],
  },
  {
    id: 'tools-images',
    path: '/tools?category=images',
    labelKey: 'nav.v2.toolsImages',
    defaultLabel: '이미지 도구',
    icon: 'image',
    group: 'tools',
    matchToolCategory: 'images',
    matchPathPrefixes: ['/tools/images'],
  },
  {
    id: 'tools-dev',
    path: '/tools?category=dev',
    labelKey: 'nav.v2.toolsDev',
    defaultLabel: '개발 도구',
    icon: 'terminal',
    group: 'tools',
    matchToolCategory: 'dev',
    matchPathPrefixes: ['/tools/development', '/dbml-tools'],
  },
  {
    id: 'tools-calc',
    path: '/tools?category=calc',
    labelKey: 'nav.v2.toolsCalc',
    defaultLabel: '계산기',
    icon: 'calculate',
    group: 'tools',
    matchToolCategory: 'calc',
    matchPathPrefixes: ['/tools/calculator'],
  },
];

export const BOTTOM_NAV_ITEMS: V2NavItem[] = [
  {
    id: 'home',
    path: '/',
    labelKey: 'nav.v2.home',
    defaultLabel: '홈',
    icon: 'home',
    group: 'bottom',
    exact: true,
  },
  {
    id: 'notes',
    path: '/spaces/notes',
    labelKey: 'nav.v2.notes',
    defaultLabel: '노트',
    icon: 'menu_book',
    group: 'bottom',
    matchPathPrefixes: ['/spaces/notes', '/docs'],
  },
  {
    id: 'feeds',
    path: '/spaces/feeds',
    labelKey: 'nav.v2.feeds',
    defaultLabel: '피드',
    icon: 'rss_feed',
    group: 'bottom',
    matchPathPrefixes: ['/spaces/feeds'],
  },
  {
    id: 'schedules',
    path: '/spaces/schedules',
    labelKey: 'nav.v2.schedules',
    defaultLabel: '관리',
    icon: 'folder',
    group: 'bottom',
    matchPathPrefixes: ['/spaces/schedules'],
  },
  {
    id: 'tools',
    path: '/tools',
    labelKey: 'nav.categories.tools',
    defaultLabel: '도구',
    icon: 'build',
    group: 'bottom',
    matchPathPrefixes: ['/tools', '/pdf-tools', '/dbml-tools'],
  },
];

export const QUICK_ADD_ITEMS: QuickAddItem[] = [
  {
    id: 'new-note',
    path: '/spaces/notes?action=new',
    labelKey: 'sidebar.quickAddItems.newNote',
    defaultLabel: '새 노트 작성',
    icon: 'edit_note',
  },
  {
    id: 'new-schedule',
    path: '/spaces/schedules?modal=schedule-form',
    labelKey: 'sidebar.quickAddItems.newSchedule',
    defaultLabel: '새 일정 등록',
    icon: 'event_available',
  },
  {
    id: 'add-feed',
    path: '/spaces/feeds?modal=feed-sources',
    labelKey: 'sidebar.quickAddItems.addFeed',
    defaultLabel: 'RSS 피드 추가',
    icon: 'rss_feed',
  },
  {
    id: 'open-tools',
    path: '/tools',
    labelKey: 'sidebar.quickAddItems.openTools',
    defaultLabel: '도구 목록 열기',
    icon: 'build',
  },
];

/**
 * 끝 슬래시 제거 정규화 (FE-003 규격)
 */
export function normalizePathname(pathname: string): string {
  if (!pathname || pathname === '/') {
    return '/';
  }
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

function matchesPrefix(pathname: string, prefix: string): boolean {
  const normalizedPrefix = normalizePathname(prefix);
  return (
    pathname === normalizedPrefix ||
    pathname.startsWith(`${normalizedPrefix}/`)
  );
}

/**
 * Single Active Route 규칙에 따라 단일 활성 메뉴 여부를 판별합니다.
 */
export function isNavItemActive(
  item: V2NavItem,
  pathname: string,
  search = '',
): boolean {
  const normalizedPath = normalizePathname(pathname);

  if (item.exact) {
    return normalizedPath === item.path;
  }

  if (item.matchToolCategory && normalizedPath === '/tools') {
    const params = new URLSearchParams(search);
    return params.get('category') === item.matchToolCategory;
  }

  if (item.matchPathPrefixes && item.matchPathPrefixes.length > 0) {
    return item.matchPathPrefixes.some((prefix) =>
      matchesPrefix(normalizedPath, prefix),
    );
  }

  return normalizedPath === normalizePathname(item.path);
}

interface BreadcrumbRule {
  exact?: string;
  prefix?: string;
  categoryKey: string;
  defaultCategory: string;
  pageKey: string;
  defaultPage: string;
}

const BREADCRUMB_RULES: BreadcrumbRule[] = [
  {
    exact: '/',
    categoryKey: 'nav.categories.spaces',
    defaultCategory: '공간',
    pageKey: 'nav.v2.home',
    defaultPage: '홈',
  },
  {
    exact: '/notifications',
    categoryKey: 'nav.categories.spaces',
    defaultCategory: '공간',
    pageKey: 'nav.v2.notifications',
    defaultPage: '알림함',
  },
  {
    prefix: '/spaces/notes',
    categoryKey: 'nav.categories.spaces',
    defaultCategory: '공간',
    pageKey: 'nav.v2.notesBreadcrumb',
    defaultPage: '노트 스튜디오',
  },
  {
    prefix: '/docs',
    categoryKey: 'nav.categories.spaces',
    defaultCategory: '공간',
    pageKey: 'nav.entries.docs.breadcrumbPage',
    defaultPage: '마크다운 문서',
  },
  {
    prefix: '/spaces/feeds',
    categoryKey: 'nav.categories.spaces',
    defaultCategory: '공간',
    pageKey: 'nav.v2.feedsBreadcrumb',
    defaultPage: '피드 리더',
  },
  {
    prefix: '/spaces/schedules',
    categoryKey: 'nav.categories.spaces',
    defaultCategory: '공간',
    pageKey: 'nav.v2.schedulesBreadcrumb',
    defaultPage: '일정·구독 관리',
  },
  {
    prefix: '/spaces/ai',
    categoryKey: 'nav.categories.spaces',
    defaultCategory: '공간',
    pageKey: 'nav.v2.aiBreadcrumb',
    defaultPage: 'AI 어시스턴트',
  },
  {
    prefix: '/ai',
    categoryKey: 'nav.categories.spaces',
    defaultCategory: '공간',
    pageKey: 'nav.v2.aiBreadcrumb',
    defaultPage: 'AI 어시스턴트',
  },
  {
    exact: '/tools/documents/pdf',
    categoryKey: 'nav.categories.documents',
    defaultCategory: '문서 도구',
    pageKey: 'nav.v2.pdfMerge',
    defaultPage: 'PDF 병합',
  },
  {
    exact: '/tools/documents/pdf/merge',
    categoryKey: 'nav.categories.documents',
    defaultCategory: '문서 도구',
    pageKey: 'nav.v2.pdfMerge',
    defaultPage: 'PDF 병합',
  },
  {
    exact: '/tools/documents/pdf/split',
    categoryKey: 'nav.categories.documents',
    defaultCategory: '문서 도구',
    pageKey: 'nav.v2.pdfSplit',
    defaultPage: 'PDF 페이지 추출·분할',
  },
  {
    exact: '/tools/documents/pdf/unlock',
    categoryKey: 'nav.categories.documents',
    defaultCategory: '문서 도구',
    pageKey: 'nav.v2.pdfUnlock',
    defaultPage: 'PDF 암호 해제',
  },
  {
    exact: '/pdf-tools',
    categoryKey: 'nav.categories.documents',
    defaultCategory: '문서 도구',
    pageKey: 'nav.entries.pdf-tools.breadcrumbPage',
    defaultPage: 'PDF 처리 엔진',
  },
  {
    exact: '/tools/documents/markdown',
    categoryKey: 'nav.categories.documents',
    defaultCategory: '문서 도구',
    pageKey: 'nav.v2.markdownConvert',
    defaultPage: '마크다운 변환',
  },
  {
    exact: '/tools/images/compress',
    categoryKey: 'nav.categories.images',
    defaultCategory: '이미지 도구',
    pageKey: 'nav.v2.imageCompress',
    defaultPage: '이미지 압축',
  },
  {
    exact: '/tools/images/resize',
    categoryKey: 'nav.categories.images',
    defaultCategory: '이미지 도구',
    pageKey: 'nav.v2.imageResize',
    defaultPage: '이미지 크기 조절',
  },
  {
    exact: '/tools/images/convert',
    categoryKey: 'nav.categories.images',
    defaultCategory: '이미지 도구',
    pageKey: 'nav.v2.imageConvert',
    defaultPage: '이미지 포맷 변환',
  },
  {
    exact: '/tools/images/exif',
    categoryKey: 'nav.categories.images',
    defaultCategory: '이미지 도구',
    pageKey: 'nav.v2.imageExif',
    defaultPage: 'EXIF 조회·제거',
  },
  {
    exact: '/tools/development/schema',
    categoryKey: 'nav.categories.development',
    defaultCategory: '개발 도구',
    pageKey: 'nav.v2.devSchema',
    defaultPage: 'RDB·NoSQL 스키마',
  },
  {
    exact: '/dbml-tools',
    categoryKey: 'nav.categories.development',
    defaultCategory: '개발 도구',
    pageKey: 'nav.entries.dbml-tools.breadcrumbPage',
    defaultPage: 'DBML 스키마',
  },
  {
    exact: '/tools/development/cron',
    categoryKey: 'nav.categories.development',
    defaultCategory: '개발 도구',
    pageKey: 'nav.v2.devCron',
    defaultPage: 'Cron 해석·생성',
  },
  {
    exact: '/tools/development/regex',
    categoryKey: 'nav.categories.development',
    defaultCategory: '개발 도구',
    pageKey: 'nav.v2.devRegex',
    defaultPage: '정규식 테스터',
  },
  {
    exact: '/tools/development/jwt',
    categoryKey: 'nav.categories.development',
    defaultCategory: '개발 도구',
    pageKey: 'nav.v2.devJwt',
    defaultPage: 'JWT 디코더·검증',
  },
  {
    exact: '/tools/development/timestamp',
    categoryKey: 'nav.categories.development',
    defaultCategory: '개발 도구',
    pageKey: 'nav.v2.devTimestamp',
    defaultPage: '타임스탬프 변환',
  },
  {
    exact: '/tools/calculator/dutchpay',
    categoryKey: 'nav.categories.calculator',
    defaultCategory: '계산기',
    pageKey: 'nav.v2.calcDutchpay',
    defaultPage: '더치페이 계산기',
  },
  {
    exact: '/tools/calculator/salary',
    categoryKey: 'nav.categories.calculator',
    defaultCategory: '계산기',
    pageKey: 'nav.v2.calcSalary',
    defaultPage: '급여·실수령액 계산기',
  },
  {
    exact: '/tools/calculator/loan',
    categoryKey: 'nav.categories.calculator',
    defaultCategory: '계산기',
    pageKey: 'nav.v2.calcLoan',
    defaultPage: '대출·예적금 계산기',
  },
  {
    exact: '/tools/calculator/unit-price',
    categoryKey: 'nav.categories.calculator',
    defaultCategory: '계산기',
    pageKey: 'nav.v2.calcUnitPrice',
    defaultPage: '단가 비교 계산기',
  },
  {
    exact: '/tools/calculator/date',
    categoryKey: 'nav.categories.calculator',
    defaultCategory: '계산기',
    pageKey: 'nav.v2.calcDate',
    defaultPage: '날짜·D-day 계산기',
  },
  {
    exact: '/guest',
    categoryKey: 'nav.categories.guest',
    defaultCategory: '체험',
    pageKey: 'nav.v2.guestGuide',
    defaultPage: '외부 방문자 체험 안내',
  },
];

const TOOL_CATEGORY_BREADCRUMBS: Record<
  string,
  { pageKey: string; defaultPage: string }
> = {
  documents: { pageKey: 'nav.v2.toolsDocuments', defaultPage: '문서 도구' },
  images: { pageKey: 'nav.v2.toolsImages', defaultPage: '이미지 도구' },
  dev: { pageKey: 'nav.v2.toolsDev', defaultPage: '개발 도구' },
  calc: { pageKey: 'nav.v2.toolsCalc', defaultPage: '계산기' },
};

/**
 * URL 경로(pathname) 및 쿼리 스트링에 대응하는 브레드크럼 정보 반환
 */
export function getBreadcrumbByPath(
  pathname: string,
  t?: TFunction,
  search = '',
): {
  category: string;
  page: string;
} {
  const normalizedPath = normalizePathname(pathname);

  if (normalizedPath === '/tools') {
    const categoryParam = new URLSearchParams(search).get('category');
    const matchedCategory = categoryParam
      ? TOOL_CATEGORY_BREADCRUMBS[categoryParam]
      : undefined;
    const pageKey = matchedCategory?.pageKey ?? 'nav.v2.toolsAll';
    const defaultPage = matchedCategory?.defaultPage ?? '도구 목록';

    return {
      category: t
        ? t('nav.categories.tools', { defaultValue: '도구' })
        : '도구',
      page: t ? t(pageKey, { defaultValue: defaultPage }) : defaultPage,
    };
  }

  const rule = BREADCRUMB_RULES.find((item) =>
    item.exact
      ? normalizedPath === item.exact
      : item.prefix
      ? matchesPrefix(normalizedPath, item.prefix)
      : false,
  );

  if (rule) {
    return {
      category: t
        ? t(rule.categoryKey, { defaultValue: rule.defaultCategory })
        : rule.defaultCategory,
      page: t
        ? t(rule.pageKey, { defaultValue: rule.defaultPage })
        : rule.defaultPage,
    };
  }

  return {
    category: t ? t('nav.categories.explore', { defaultValue: '탐색' }) : '탐색',
    page: t ? t('nav.fallbackPage', { defaultValue: '페이지' }) : '페이지',
  };
}
