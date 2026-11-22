import React from 'react';
import { Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../../shared/i18n';
import { SideNavBar } from './SideNavBar';
import { Header } from '../header';
import { GuestNoticeBar } from './GuestNoticeBar';
import { BottomNavBar } from './BottomNavBar';
import { ErrorBoundary } from '../../shared/components/error/ErrorBoundary';
import { OfflineBanner } from '../../shared/ui';
import './layout.css';

export const ShellLayout: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="shell-container">
      <a href="#main-content" className="skip-to-content-link">
        {t('sidebar.skipToContent')}
      </a>

      {/* 1. Left Sidebar (Desktop 240px, Tablet 64px rail, Mobile Hidden) */}
      <SideNavBar />

      {/* 2. Main Content Canvas */}
      <div className="main-canvas-area">
        <Header />
        <OfflineBanner />
        <GuestNoticeBar />
        <main id="main-content" className="workspace-content" tabIndex={-1}>
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>

      {/* 3. Mobile Fixed Bottom Navigation Bar (< 768px only) */}
      <BottomNavBar />
    </div>
  );
};
