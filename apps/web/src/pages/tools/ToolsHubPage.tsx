import React, { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { ToolCategorySlug } from '../../shared/constants/navigation';
import {
  Button,
  SegmentedControl,
  StateView,
  StatusBadge,
} from '../../shared/ui';
import {
  TOOL_CATEGORY_OPTIONS,
  TOOLS_CATALOG,
  type ToolCatalogEntry,
  type ToolOfflineMode,
} from './toolsCatalog';
import type { StatusBadgeVariant } from '../../shared/ui/StatusBadge';
import './tools-hub.css';

const OFFLINE_BADGE_META: Record<
  ToolOfflineMode,
  { variant: StatusBadgeVariant; icon: string; label: string; title: string }
> = {
  precache: {
    variant: 'success',
    icon: 'offline_pin',
    label: '오프라인 보장',
    title: '최초 캐시 완료 시 네트워크 없이 즉시 실행 가능 (FN-016~023)',
  },
  'lazy-cache': {
    variant: 'info',
    icon: 'download_for_offline',
    label: '첫 방문 후 오프라인',
    title: '첫 방문 시 실행 자산을 브라우저에 캐시한 뒤 오프라인 사용 가능',
  },
  'online-only': {
    variant: 'neutral',
    icon: 'cloud_sync',
    label: '온라인 필요',
    title: '서버 처리가 필요해 오프라인 실행은 지원하지 않음',
  },
};

function isValidCategory(value: string | null): value is ToolCategorySlug {
  return (
    value === 'documents' ||
    value === 'images' ||
    value === 'dev' ||
    value === 'calc'
  );
}

/**
 * SCR-050: 도구 탐색 카탈로그 (FE-003, DESIGN.md §6.1)
 * - 카테고리 탭(?category=)과 상단 검색창(?q=) 실시간 동기화
 */
export const ToolsHubPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const rawCategory = searchParams.get('category');
  const activeCategory: 'all' | ToolCategorySlug = isValidCategory(rawCategory)
    ? rawCategory
    : 'all';
  const searchQuery = (searchParams.get('q') ?? '').trim();

  const handleCategoryChange = (nextCategory: 'all' | ToolCategorySlug) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextCategory === 'all') {
      nextParams.delete('category');
    } else {
      nextParams.set('category', nextCategory);
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleResetFilters = () => {
    setSearchParams({}, { replace: true });
  };

  const filteredTools = useMemo<ToolCatalogEntry[]>(() => {
    const normalizedQuery = searchQuery.toLowerCase();

    return TOOLS_CATALOG.filter((tool) => {
      if (activeCategory !== 'all' && tool.category !== activeCategory) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      const haystack = [
        tool.title,
        tool.description,
        tool.categoryLabel,
        tool.screenId,
        ...tool.keywords,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [activeCategory, searchQuery]);

  return (
    <div className="tools-hub-page">
      <header className="tools-hub-header">
        <div className="tools-hub-title-group">
          <h1 className="tools-hub-title">도구 목록</h1>
          <p className="tools-hub-subtitle">
            문서, 이미지, 개발, 계산기 도구를 브라우저 안에서 빠르게 실행하세요.
          </p>
        </div>
        <div className="tools-hub-meta">
          <StatusBadge variant="info" icon="shield_lock">
            총 {TOOLS_CATALOG.length}개 도구 · 로컬 우선
          </StatusBadge>
        </div>
      </header>

      <div className="tools-hub-toolbar">
        <SegmentedControl
          ariaLabel="도구 카테고리 필터"
          value={activeCategory}
          onChange={handleCategoryChange}
          options={TOOL_CATEGORY_OPTIONS}
        />

        {(activeCategory !== 'all' || searchQuery) && (
          <div className="tools-hub-filter-summary">
            <span>
              검색 결과 <strong>{filteredTools.length}</strong>건
              {searchQuery ? ` (검색어: "${searchQuery}")` : ''}
            </span>
            {filteredTools.length > 0 && (
              <Button size="sm" variant="ghost" onClick={handleResetFilters}>
                검색 필터 초기화
              </Button>
            )}
          </div>
        )}
      </div>

      {filteredTools.length === 0 ? (
        <StateView
          kind="empty"
          icon="search_off"
          title="조건에 일치하는 도구가 없습니다"
          description="다른 키워드로 검색하거나 카테고리 필터를 전체로 초기화해 보세요."
          action={
            <Button variant="secondary" onClick={handleResetFilters}>
              검색 필터 초기화
            </Button>
          }
        />
      ) : (
        <div className="tools-catalog-grid">
          {filteredTools.map((tool) => {
            const offlineMeta = OFFLINE_BADGE_META[tool.offlineMode];
            return (
              <Link
                key={tool.id}
                to={tool.path}
                className="tool-catalog-card"
                aria-label={`${tool.title} 열기`}
              >
                <div className="tool-card-top">
                  <div className="tool-card-icon-box" aria-hidden="true">
                    <span className="material-symbols-outlined">{tool.icon}</span>
                  </div>
                  <div className="tool-card-badges">
                    <span className="tool-category-tag">
                      {tool.categoryLabel}
                    </span>
                    <StatusBadge
                      variant={offlineMeta.variant}
                      icon={offlineMeta.icon}
                      title={offlineMeta.title}
                    >
                      {offlineMeta.label}
                    </StatusBadge>
                    {tool.status === 'planned' && (
                      <StatusBadge variant="warning" icon="construction">
                        구현 예정
                      </StatusBadge>
                    )}
                  </div>
                </div>

                <div className="tool-card-body">
                  <h2 className="tool-card-title">{tool.title}</h2>
                  <p className="tool-card-desc">{tool.description}</p>
                </div>

                <div className="tool-card-footer">
                  <span
                    className={`tool-scope-text ${
                      tool.offlineMode === 'online-only' ? 'is-online-only' : ''
                    }`}
                  >
                    <span
                      className="material-symbols-outlined"
                      aria-hidden="true"
                    >
                      {tool.offlineMode === 'online-only'
                        ? 'cloud'
                        : 'shield_lock'}
                    </span>
                    <span>{tool.processingScope}</span>
                  </span>
                  <span className="tool-open-label">
                    <span>열기</span>
                    <span
                      className="material-symbols-outlined"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ToolsHubPage;
