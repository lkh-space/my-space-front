import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { isMandatoryOfflineRoute } from '../../shared/pwa/offlinePolicy';
import { ToolsHubPage } from './ToolsHubPage';
import { TOOLS_CATALOG } from './toolsCatalog';

describe('ToolsHubPage (SCR-050)', () => {
  const renderHub = (initialEntry = '/tools') =>
    render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <ToolsHubPage />
      </MemoryRouter>,
    );

  it('전체 카테고리 진입 시 카탈로그의 모든 도구를 렌더링해야 한다', () => {
    renderHub('/tools');

    expect(screen.getByRole('heading', { name: '도구 목록' })).toBeTruthy();
    expect(
      screen.getByText(`총 ${TOOLS_CATALOG.length}개 도구 · 로컬 우선`),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Cron 해석·생성 열기' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'PDF 병합 열기' })).toBeTruthy();
  });

  it('카테고리 탭 전환 시 해당 분야 도구만 필터링되어야 한다', () => {
    renderHub('/tools');

    const devTab = screen.getByRole('tab', { name: '개발 도구' });
    fireEvent.click(devTab);

    expect(devTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('link', { name: 'JWT 디코더·검증 열기' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'PDF 병합 열기' })).toBeNull();
  });

  it('URL ?q= 검색 결과 필터링 및 결과 없음 상태 초기화를 지원해야 한다', () => {
    renderHub('/tools?q=없는도구키워드');

    expect(
      screen.getByText('조건에 일치하는 도구가 없습니다'),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: '검색 필터 초기화' }),
    );
    expect(screen.getByRole('link', { name: 'PDF 병합 열기' })).toBeTruthy();
  });

  it('오프라인 프리캐시(precache) 도구는 offlinePolicy 필수 오프라인 경로와 일치하며 3종 배지를 구분 표시해야 한다', () => {
    const precachePaths = TOOLS_CATALOG.filter(
      (tool) => tool.offlineMode === 'precache',
    )
      .map((tool) => tool.path)
      .sort();
    const policyMandatoryToolPaths = TOOLS_CATALOG.filter((tool) =>
      isMandatoryOfflineRoute(tool.path),
    )
      .map((tool) => tool.path)
      .sort();

    expect(precachePaths).toEqual(policyMandatoryToolPaths);
    expect(precachePaths).toHaveLength(9);

    renderHub('/tools');

    expect(screen.getAllByText('오프라인 보장')).toHaveLength(9);
    expect(screen.getAllByText('첫 방문 후 오프라인')).toHaveLength(8);
    expect(screen.getAllByText('온라인 필요')).toHaveLength(1);
  });
});
