import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../../shared/i18n';
import { useCurrentUser } from '../../entities/auth';
import { guestSandboxStore } from '../../entities/sandbox';
import { useOptionalToast } from '../../shared/ui';
import { resetInMemoryRecentTasks } from '../../shared/utils/storage';

export const GUEST_SANDBOX_RESET_EVENT = 'my-space:guest-sandbox-reset';

export const GuestNoticeBar: React.FC = () => {
  const { t } = useTranslation();
  const { isGuest } = useCurrentUser();
  const toast = useOptionalToast();
  const location = useLocation();
  const [resetDone, setResetDone] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!isGuest) {
    return null;
  }

  const handleResetSandbox = () => {
    guestSandboxStore.resetToInitialSeed();
    resetInMemoryRecentTasks();
    window.dispatchEvent(new CustomEvent(GUEST_SANDBOX_RESET_EVENT));
    toast?.showToast({
      message: t('guest.resetSuccess'),
      variant: 'success',
    });
    setResetDone(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      setResetDone(false);
    }, 3000);
  };

  return (
    <aside
      role="status"
      aria-label={t('guest.noticeAria')}
      className="guest-notice-bar"
    >
      <div className="guest-notice-content">
        <span
          className="material-symbols-outlined guest-notice-icon"
          aria-hidden="true"
        >
          info
        </span>
        <span className="guest-notice-message">{t('guest.noticeMessage')}</span>
      </div>

      <div className="guest-notice-actions">
        {resetDone && (
          <span className="guest-reset-feedback" aria-live="polite">
            {t('guest.resetSuccess')}
          </span>
        )}
        {location.pathname !== '/guest' && (
          <Link to="/guest" className="guest-guide-link">
            {t('guest.guideLink')}
          </Link>
        )}
        <button
          type="button"
          className="guest-reset-btn"
          onClick={handleResetSandbox}
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            restart_alt
          </span>
          <span>{t('guest.resetBtn')}</span>
        </button>
      </div>
    </aside>
  );
};

export default GuestNoticeBar;
