import { describe, it, expect } from 'vitest';
import {
  WORKSPACE_NAV_ENTRIES,
  INSTALLED_UTILITIES,
  SPACE_NAV_ITEMS,
  TOOL_NAV_ITEMS,
  BOTTOM_NAV_ITEMS,
  normalizePathname,
  isNavItemActive,
  getBreadcrumbByPath,
  type WorkspaceNavEntry,
} from './navigation';

describe('navigation constants & utilities', () => {
  describe('WORKSPACE_NAV_ENTRIES (Legacy 호환)', () => {
    it('필수 레거시 네비게이션 항목이 정의되어 있어야 한다', () => {
      const ids = WORKSPACE_NAV_ENTRIES.map((entry: WorkspaceNavEntry) => entry.id);
      expect(ids).toContain('dashboard');
      expect(ids).toContain('pdf-tools');
      expect(ids).toContain('dbml-tools');
      expect(ids).toContain('docs');
    });

    it('INSTALLED_UTILITIES는 대시보드를 제외한 유틸리티 목록을 반환해야 한다', () => {
      expect(INSTALLED_UTILITIES.length).toBeGreaterThan(0);
      const dashboardInUtils = INSTALLED_UTILITIES.find(
        (u: WorkspaceNavEntry) => u.id === 'dashboard',
      );
      expect(dashboardInUtils).toBeUndefined();
    });
  });

  describe('v2 2단 내비게이션 상수', () => {
    it('SPACE_NAV_ITEMS는 5개 공간(홈, 노트, 피드, 관리, AI)을 포함해야 한다', () => {
      expect(SPACE_NAV_ITEMS.map((item) => item.defaultLabel)).toEqual([
        '홈',
        '노트',
        '피드',
        '관리',
        'AI',
      ]);
    });

    it('TOOL_NAV_ITEMS는 4개 도구 군(문서 도구, 이미지 도구, 개발 도구, 계산기)을 포함해야 한다', () => {
      expect(TOOL_NAV_ITEMS.map((item) => item.defaultLabel)).toEqual([
        '문서 도구',
        '이미지 도구',
        '개발 도구',
        '계산기',
      ]);
    });

    it('BOTTOM_NAV_ITEMS는 모바일 하단 5탭(홈, 노트, 피드, 관리, 도구)을 포함해야 한다', () => {
      expect(BOTTOM_NAV_ITEMS.map((item) => item.defaultLabel)).toEqual([
        '홈',
        '노트',
        '피드',
        '관리',
        '도구',
      ]);
    });
  });

  describe('normalizePathname & isNavItemActive (Single Active Route)', () => {
    it('끝 슬래시를 정규화해야 한다', () => {
      expect(normalizePathname('/')).toBe('/');
      expect(normalizePathname('/spaces/notes/')).toBe('/spaces/notes');
      expect(normalizePathname('/tools/')).toBe('/tools');
    });

    it('각 경로에서 단 하나의 사이드바 항목만 활성화되어야 한다', () => {
      const allSidebarItems = [...SPACE_NAV_ITEMS, ...TOOL_NAV_ITEMS];

      const pathsToCheck = [
        { pathname: '/', search: '', expectedId: 'home' },
        { pathname: '/spaces/notes/', search: '', expectedId: 'notes' },
        { pathname: '/spaces/feeds', search: '', expectedId: 'feeds' },
        { pathname: '/tools', search: '?category=images', expectedId: 'tools-images' },
        {
          pathname: '/tools/development/jwt',
          search: '',
          expectedId: 'tools-dev',
        },
        {
          pathname: '/tools/documents/pdf/merge',
          search: '',
          expectedId: 'tools-documents',
        },
        {
          pathname: '/tools/calculator/date',
          search: '',
          expectedId: 'tools-calc',
        },
      ];

      pathsToCheck.forEach(({ pathname, search, expectedId }) => {
        const activeIds = allSidebarItems
          .filter((item) => isNavItemActive(item, pathname, search))
          .map((item) => item.id);
        expect(activeIds).toEqual([expectedId]);
      });
    });

    it('/tools?q=cron 검색 시 특정 카테고리 메뉴가 잘못 활성화되지 않아야 한다', () => {
      const activeToolItems = TOOL_NAV_ITEMS.filter((item) =>
        isNavItemActive(item, '/tools', '?q=cron'),
      );
      expect(activeToolItems).toHaveLength(0);
    });
  });

  describe('getBreadcrumbByPath', () => {
    it('v2 경로와 쿼리 및 끝 슬래시에 맞는 브레드크럼 정보를 반환해야 한다', () => {
      expect(getBreadcrumbByPath('/')).toEqual({
        category: '공간',
        page: '홈',
      });

      expect(getBreadcrumbByPath('/notifications')).toEqual({
        category: '공간',
        page: '알림함',
      });

      expect(getBreadcrumbByPath('/spaces/notes/')).toEqual({
        category: '공간',
        page: '노트 스튜디오',
      });

      expect(getBreadcrumbByPath('/tools', undefined, '?category=dev')).toEqual({
        category: '도구',
        page: '개발 도구',
      });

      expect(getBreadcrumbByPath('/tools/documents/pdf/unlock')).toEqual({
        category: '문서 도구',
        page: 'PDF 암호 해제',
      });

      expect(getBreadcrumbByPath('/tools/development/jwt')).toEqual({
        category: '개발 도구',
        page: 'JWT 디코더·검증',
      });

      expect(getBreadcrumbByPath('/guest')).toEqual({
        category: '체험',
        page: '외부 방문자 체험 안내',
      });
    });

    it('레거시 v1 경로에 대해서도 유효한 브레드크럼 정보를 반환해야 한다', () => {
      expect(getBreadcrumbByPath('/pdf-tools')).toEqual({
        category: '문서 도구',
        page: 'PDF 처리 엔진',
      });

      expect(getBreadcrumbByPath('/dbml-tools')).toEqual({
        category: '개발 도구',
        page: 'DBML 스키마',
      });

      expect(getBreadcrumbByPath('/docs')).toEqual({
        category: '공간',
        page: '마크다운 문서',
      });
    });

    it('등록되지 않은 알 수 없는 경로에 대해서는 기본 fallback을 반환해야 한다', () => {
      expect(getBreadcrumbByPath('/unknown-random-route')).toEqual({
        category: '탐색',
        page: '페이지',
      });
    });
  });
});
