import React, { useEffect } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useOptionalCurrentUser } from '../../../entities/auth';
import {
  resetOwnerUnreadNotifications,
  useOwnerHasUnreadNotifications,
} from '../../../entities/notification';
import { useGuestSandbox } from '../../../entities/sandbox';
import {
  getBreadcrumbByPath,
  normalizePathname,
} from '../../../shared/constants/navigation';
import { setAppLanguage } from '../../../shared/i18n';
import { UserProfileBadge } from './UserProfileBadge';
import { VersionBadge } from './VersionBadge';
import './header.css';

export type HeaderProps = Record<string, never>;

export const Header: React.FC<HeaderProps> = () => {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const auth = useOptionalCurrentUser();
  const sandbox = useGuestSandbox();
  const ownerHasUnread = useOwnerHasUnreadNotifications(
    auth?.sessionGeneration ?? null,
  );
  const registerSessionCleanup = auth?.registerSessionCleanup;

  useEffect(() => {
    return registerSessionCleanup?.(resetOwnerUnreadNotifications);
  }, [registerSessionCleanup]);

  const currentLang = i18n.resolvedLanguage === 'en' ? 'EN' : 'KR';
  const normalizedPath = normalizePathname(location.pathname);
  const showToolsSearch = normalizedPath === '/tools';
  const isNotificationsActive = normalizedPath === '/notifications';
  const isAiActive =
    normalizedPath === '/spaces/ai' ||
    normalizedPath.startsWith('/spaces/ai/') ||
    normalizedPath === '/ai' ||
    normalizedPath.startsWith('/ai/');
  const hasUnreadNotifications = !auth?.user
    ? false
    : auth.isGuest && !auth.isOwner
      ? sandbox.notifications.some((item) => !item.isRead)
      : auth.isOwner
        ? ownerHasUnread
        : false;
  const searchQuery = searchParams.get('q') ?? '';
  const { category, page } = getBreadcrumbByPath(
    location.pathname,
    t,
    location.search,
  );

  const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    const nextParams = new URLSearchParams(searchParams);
    if (value) {
      nextParams.set('q', value);
    } else {
      nextParams.delete('q');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleClearSearch = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('q');
    setSearchParams(nextParams, { replace: true });
  };

  return (
    <header className="top-navbar" aria-label={t('header.ariaLabel')}>
      <div className="top-left-cluster">
        {/* 1-A. Desktop & Tablet Breadcrumbs */}
        <nav className="top-breadcrumbs" aria-label={t('header.breadcrumbAria')}>
          <span className="breadcrumb-category">{category}</span>
          <span className="breadcrumb-separator" aria-hidden="true">
            /
          </span>
          <span className="breadcrumb-current" aria-current="page">
            {page}
          </span>
        </nav>

        {/* 1-B. Mobile Brand Header (Shown on < 768px) */}
        <Link
          to="/"
          className="top-mobile-brand"
          aria-label="my-space 홈으로 이동"
        >
          <span
            className="brand-avatar mobile-brand-avatar"
            aria-hidden="true"
          >
            <span className="material-symbols-outlined">layers</span>
          </span>
          <span className="mobile-brand-title">my-space</span>
          <span className="brand-version-chip">v2</span>
        </Link>

        {/* 1-C. Conditional Inline Search (SCR-050 Tools Catalog) */}
        {showToolsSearch && (
          <div className="top-search-box" role="search">
            <span
              className="material-symbols-outlined top-search-icon"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              className="top-search-input"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder={t('header.searchPlaceholder')}
              aria-label={t('header.searchAria')}
            />
            {searchQuery && (
              <button
                type="button"
                className="top-search-clear"
                onClick={handleClearSearch}
                aria-label={t('header.clearSearchAria')}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 2. Right Action Cluster */}
      <div className="top-actions-cluster">
        {/* Language Switcher (Desktop & Tablet) */}
        <div
          className="lang-toggle-segment"
          role="group"
          aria-label={t('header.langSwitchAria')}
        >
          <button
            type="button"
            className={`lang-btn ${currentLang === 'KR' ? 'active' : ''}`}
            onClick={() => void setAppLanguage('ko')}
            aria-pressed={currentLang === 'KR'}
          >
            KR
          </button>
          <button
            type="button"
            className={`lang-btn ${currentLang === 'EN' ? 'active' : ''}`}
            onClick={() => void setAppLanguage('en')}
            aria-pressed={currentLang === 'EN'}
          >
            EN
          </button>
        </div>

        {/* Mobile-only AI Assistant Entry (<= 767px, DSN-002 / DSN-006) */}
        <Link
          to="/spaces/ai"
          className={`header-icon-btn mobile-only-action ${isAiActive ? 'active' : ''}`}
          title={t('header.aiTitle')}
          aria-label={t('header.aiAria')}
          aria-current={isAiActive ? 'page' : undefined}
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            smart_toy
          </span>
        </Link>

        {/* Notifications Link (/notifications, SCR-002) */}
        <Link
          to="/notifications"
          className={`header-icon-btn ${isNotificationsActive ? 'active' : ''}`}
          title={t('header.notificationsTitle')}
          aria-label={t('header.notificationsAria')}
          aria-current={isNotificationsActive ? 'page' : undefined}
          data-has-unread={hasUnreadNotifications ? 'true' : 'false'}
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            notifications
          </span>
          {hasUnreadNotifications && (
            <span className="header-notification-dot" aria-hidden="true" />
          )}
        </Link>

        {/* System Version & Service Health Chip */}
        <VersionBadge />

        {/* Authenticated User Profile Badge (Authelia ForwardAuth) */}
        <UserProfileBadge />
      </div>
    </header>
  );
};

export default Header;
