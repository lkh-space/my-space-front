import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ShellLayout } from './ShellLayout';
import { GUEST_SANDBOX_RESET_EVENT } from './GuestNoticeBar';
import { AuthProvider, CurrentUser } from '../../entities/auth';
import { setAppLanguage } from '../../shared/i18n';

const localUser: CurrentUser = {
  username: 'local-admin',
  displayName: 'Local Developer',
  email: 'dev@homelab.local',
  groups: ['admins', 'dev'],
};

const guestUser: CurrentUser = {
  username: 'guest',
  displayName: 'Guest Reviewer',
  email: 'guest@homelab.local',
  groups: ['guests'],
};

function renderShell(
  user: CurrentUser | null = localUser,
  initialEntries: string[] = ['/'],
) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider initialUser={user} initialLoading={false}>
        <Routes>
          <Route path="/" element={<ShellLayout />}>
            <Route index element={<div>홈 콘텐츠</div>} />
            <Route path="spaces/*" element={<div>공간 콘텐츠</div>} />
            <Route path="tools" element={<div>도구 허브</div>} />
            <Route path="tools/*" element={<div>도구 콘텐츠</div>} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('v2 ShellLayout, SideNavBar, BottomNavBar & GuestNoticeBar', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    await setAppLanguage('ko');
  });

  it('SideNavBar는 v2 브랜드(my-space v2)와 2단 메뉴(공간 5개, 도구 4개)를 렌더링하고 v1 엔진 카드 및 숫자 배지를 제거해야 한다', () => {
    renderShell(localUser, ['/']);

    const sidebar = screen.getByRole('complementary', {
      name: '메인 사이드바 네비게이션',
    });

    expect(within(sidebar).getByText('my-space')).toBeTruthy();
    expect(within(sidebar).getByText('개인 생산성 공간')).toBeTruthy();
    expect(within(sidebar).queryByText('Engine Instance')).toBeNull();
    expect(within(sidebar).queryByText('v0.1.0')).toBeNull();

    expect(within(sidebar).getByText('공간')).toBeTruthy();
    expect(within(sidebar).getByText('도구')).toBeTruthy();
    expect(within(sidebar).getByText('전체')).toBeTruthy();

    const expectedLabels = [
      '홈',
      '노트',
      '피드',
      '관리',
      'AI',
      '문서 도구',
      '이미지 도구',
      '개발 도구',
      '계산기',
    ];
    expectedLabels.forEach((label) => {
      expect(within(sidebar).getByRole('link', { name: label })).toBeTruthy();
    });
  });

  it('단일 활성 경로(Single Active Route) 규칙에 따라 사이드바에서 오직 1개 항목만 aria-current="page"를 가져야 한다', () => {
    renderShell(localUser, ['/tools?category=dev']);

    const sidebar = screen.getByRole('complementary', {
      name: '메인 사이드바 네비게이션',
    });
    const navLinks = within(sidebar)
      .getAllByRole('link')
      .filter((el) => el.getAttribute('aria-current') === 'page');

    expect(navLinks).toHaveLength(1);
    expect(navLinks[0].textContent).toContain('개발 도구');
  });

  it('+ 빠른 추가 버튼 클릭 시 팝오버 메뉴가 열리고 Escape로 닫히며 트리거 버튼으로 포커스가 복귀해야 한다', () => {
    renderShell(localUser, ['/']);

    const triggerBtn = screen.getByRole('button', {
      name: '빠른 추가 메뉴 열기',
    });
    fireEvent.click(triggerBtn);

    const menu = screen.getByRole('menu', { name: '빠른 추가 항목 선택' });
    expect(within(menu).getByRole('menuitem', { name: /새 노트 작성/ })).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: /새 일정 등록/ })).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: /RSS 피드 추가/ })).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: /도구 목록 열기/ })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(triggerBtn);
  });

  it('GuestNoticeBar는 guest 사용자에게만 노출되고 샘플 초기화 클릭 시 리셋 이벤트를 발행해야 한다', () => {
    const { unmount } = renderShell(localUser, ['/']);
    expect(
      screen.queryByRole('status', { name: '체험 모드 안내' }),
    ).toBeNull();
    unmount();

    const resetListener = vi.fn();
    window.addEventListener(GUEST_SANDBOX_RESET_EVENT, resetListener);

    renderShell(guestUser, ['/']);
    const notice = screen.getByRole('status', { name: '체험 모드 안내' });
    expect(
      within(notice).getByText(
        /체험 중 변경한 내용은 이 화면에서만 유지되며 새로고침하면 초기화됩니다/,
      ),
    ).toBeTruthy();

    const resetBtn = within(notice).getByRole('button', {
      name: /샘플 데이터 초기화/,
    });
    fireEvent.click(resetBtn);

    expect(resetListener).toHaveBeenCalledTimes(1);
    expect(
      within(notice).getByText('샘플 데이터가 초기화되었습니다.'),
    ).toBeTruthy();

    window.removeEventListener(GUEST_SANDBOX_RESET_EVENT, resetListener);
  });

  it('BottomNavBar는 5개 모바일 탭(홈, 노트, 피드, 관리, 도구)을 렌더링하고 도구 하위 경로에서 도구 탭을 활성화해야 한다', () => {
    renderShell(localUser, ['/tools/calculator/dutchpay']);

    const bottomNav = screen.getByRole('navigation', {
      name: '모바일 하단 네비게이션',
    });

    const tabs = ['홈', '노트', '피드', '관리', '도구'];
    tabs.forEach((label) => {
      expect(within(bottomNav).getByRole('link', { name: label })).toBeTruthy();
    });

    const toolsTab = within(bottomNav).getByRole('link', { name: '도구' });
    expect(toolsTab.getAttribute('aria-current')).toBe('page');
  });
});
