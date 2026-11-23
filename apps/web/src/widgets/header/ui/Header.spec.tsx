import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { Header } from './Header';
import { AuthProvider, CurrentUser } from '../../../entities/auth';
import * as authApi from '../../../entities/auth/api/authApi';
import {
  resetOwnerUnreadNotifications,
  setOwnerHasUnreadNotifications,
} from '../../../entities/notification';
import { guestSandboxStore } from '../../../entities/sandbox';
import { setAppLanguage, LOCALE_STORAGE_KEY } from '../../../shared/i18n';

const LocationProbe = () => {
  const location = useLocation();
  return <div data-testid="location-search">{location.search}</div>;
};

describe('Header & UserProfileBadge Component', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetOwnerUnreadNotifications();
    guestSandboxStore.setGuestMode(false);
    guestSandboxStore.resetToInitialSeed();
    await setAppLanguage('ko');
  });

  const renderWithProviders = (
    user: CurrentUser | null,
    initialEntries: string[] = ['/'],
  ) => {
    return render(
      <MemoryRouter initialEntries={initialEntries}>
        <AuthProvider initialUser={user} initialLoading={false}>
          <Header />
          <LocationProbe />
        </AuthProvider>
      </MemoryRouter>,
    );
  };

  it('게스트 유저(guest)일 때 "[체험 모드] Guest Reviewer" 배지가 노출되어야 한다', () => {
    const guestUser: CurrentUser = {
      username: 'guest',
      displayName: 'Guest Reviewer',
      email: 'guest@homelab.local',
      groups: ['guests'],
    };

    renderWithProviders(guestUser);

    expect(screen.getByText('[체험 모드] Guest Reviewer')).toBeTruthy();
  });

  it('관리자 유저(admin)일 때 "[관리자] Administrator" 배지가 노출되어야 한다', () => {
    const adminUser: CurrentUser = {
      username: 'admin',
      displayName: 'Administrator',
      email: 'admin@homelab.local',
      groups: ['admins'],
    };

    renderWithProviders(adminUser);

    expect(screen.getByText('[관리자] Administrator')).toBeTruthy();
  });

  it('로컬 개발 유저(local-admin)일 때 "[로컬 개발]" 배지가 노출되어야 한다', () => {
    const localUser: CurrentUser = {
      username: 'local-admin',
      displayName: 'Local Developer',
      email: 'dev@homelab.local',
      groups: ['admins', 'dev'],
    };

    renderWithProviders(localUser);

    expect(screen.getByText('[로컬 개발]')).toBeTruthy();
  });

  it('로그아웃 버튼 클릭 시 performLogout을 호출해야 한다', () => {
    const logoutSpy = vi
      .spyOn(authApi, 'performLogout')
      .mockImplementation(() => undefined);

    const localUser: CurrentUser = {
      username: 'local-admin',
      displayName: 'Local Developer',
      email: 'dev@homelab.local',
      groups: ['admins', 'dev'],
    };

    renderWithProviders(localUser);

    const logoutBtn = screen.getByRole('button', { name: '로그아웃' });
    fireEvent.click(logoutBtn);

    expect(logoutSpy).toHaveBeenCalledTimes(1);
  });

  it('프로필 칩 클릭 시 상세 드롭다운 메뉴가 열리고 이메일 및 소속 그룹이 표시되어야 한다', () => {
    const localUser: CurrentUser = {
      username: 'local-admin',
      displayName: 'Local Developer',
      email: 'dev@homelab.local',
      groups: ['admins', 'dev'],
    };

    renderWithProviders(localUser);

    const profileChip = screen.getByRole('button', {
      name: /로컬 개발/,
    });
    fireEvent.click(profileChip);

    expect(screen.getByText('@local-admin')).toBeTruthy();
    expect(screen.getByText('dev@homelab.local')).toBeTruthy();
    expect(screen.getByText('admins')).toBeTruthy();
    expect(screen.getByText('dev')).toBeTruthy();
  });

  it('상단 언어 전환 버튼(EN / KR) 클릭 시 v2 브레드크럼과 배지 라벨이 즉시 전환되어야 한다', async () => {
    const localUser: CurrentUser = {
      username: 'local-admin',
      displayName: 'Local Developer',
      email: 'dev@homelab.local',
      groups: ['admins', 'dev'],
    };

    renderWithProviders(localUser);

    expect(screen.getByText('공간')).toBeTruthy();
    const homeBreadcrumb = screen.getByText('홈');
    expect(homeBreadcrumb.getAttribute('aria-current')).toBe('page');
    expect(screen.getByText('[로컬 개발]')).toBeTruthy();

    const enButton = screen.getByRole('button', { name: 'EN' });
    fireEvent.click(enButton);

    expect(await screen.findByText('Spaces')).toBeTruthy();
    expect(screen.getByText('Home')).toBeTruthy();
    expect(screen.getByText('[Local Dev]')).toBeTruthy();
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');

    const krButton = screen.getByRole('button', { name: 'KR' });
    fireEvent.click(krButton);

    expect(await screen.findByText('공간')).toBeTruthy();
    expect(screen.getByText('홈')).toBeTruthy();
    expect(screen.getByText('[로컬 개발]')).toBeTruthy();
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('ko');
  });

  it('알림함 링크가 /notifications로 연결되고 dark_mode 테마 버튼은 제거되어야 한다', () => {
    renderWithProviders(null);

    const notificationsLink = screen.getByRole('link', { name: '알림함' });
    expect(notificationsLink.getAttribute('href')).toBe('/notifications');
    expect(screen.queryByRole('button', { name: /테마/ })).toBeNull();
  });

  it('도구 검색창은 /tools 경로에서만 표시되고 URL ?q= 쿼리와 동기화되어야 한다', () => {
    const { unmount } = renderWithProviders(null, ['/']);
    expect(screen.queryByRole('search')).toBeNull();
    unmount();

    renderWithProviders(null, ['/tools?category=dev']);
    const searchInput = screen.getByRole('searchbox', { name: '도구 검색' });
    fireEvent.change(searchInput, { target: { value: 'jwt' } });
    expect(screen.getByTestId('location-search').textContent).toContain(
      'q=jwt',
    );
    expect(screen.getByTestId('location-search').textContent).toContain(
      'category=dev',
    );

    const clearBtn = screen.getByRole('button', { name: '검색어 지우기' });
    fireEvent.click(clearBtn);
    expect(screen.getByTestId('location-search').textContent).toBe(
      '?category=dev',
    );
  });

  it('알림 점은 미인증 시 숨기고 OWNER/GUEST 미읽음 알림 상태에 따라 조건부로 표시해야 한다', () => {
    const { container: anonContainer, unmount: unmountAnon } = renderWithProviders(
      null,
    );
    expect(anonContainer.querySelector('.header-notification-dot')).toBeNull();
    unmountAnon();

    const localUser: CurrentUser = {
      username: 'local-admin',
      displayName: 'Local Developer',
      email: 'dev@homelab.local',
      groups: ['admins', 'dev'],
    };
    const { container: ownerContainer, unmount: unmountOwner } = renderWithProviders(
      localUser,
    );
    expect(ownerContainer.querySelector('.header-notification-dot')).toBeNull();

    act(() => {
      setOwnerHasUnreadNotifications(true, 0);
    });
    expect(ownerContainer.querySelector('.header-notification-dot')).toBeTruthy();

    act(() => {
      setOwnerHasUnreadNotifications(false, 0);
    });
    expect(ownerContainer.querySelector('.header-notification-dot')).toBeNull();
    unmountOwner();

    const guestUser: CurrentUser = {
      username: 'guest',
      displayName: 'Guest Reviewer',
      email: 'guest@homelab.local',
      groups: ['guests'],
    };
    guestSandboxStore.setGuestMode(true);
    const { container: guestContainer } = renderWithProviders(guestUser);
    expect(guestContainer.querySelector('.header-notification-dot')).toBeTruthy();

    act(() => {
      guestSandboxStore.markAllNotificationsAsRead();
    });
    expect(guestContainer.querySelector('.header-notification-dot')).toBeNull();
  });

  it('모바일 전용 AI 어시스턴트 진입 링크(/spaces/ai)를 포함하고 활성 경로에서 aria-current="page"를 설정해야 한다', () => {
    renderWithProviders(null, ['/spaces/ai']);

    const aiLink = screen.getByRole('link', { name: 'AI 어시스턴트' });
    expect(aiLink.getAttribute('href')).toBe('/spaces/ai');
    expect(aiLink.className).toContain('mobile-only-action');
    expect(aiLink.getAttribute('aria-current')).toBe('page');
  });
});
