import React, { useEffect, useState } from 'react';
import './feedback.css';

/**
 * 브라우저 온라인/오프라인 상태 감지 훅 (FE-009)
 */
export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export interface OfflineBannerProps {
  className?: string;
}

/**
 * FE-009 네트워크 단절(오프라인) 상단 배너
 */
export const OfflineBanner: React.FC<OfflineBannerProps> = ({
  className = '',
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="오프라인 상태 안내"
      className={`ui-offline-banner ${className}`}
    >
      <span
        className="material-symbols-outlined ui-offline-banner-icon"
        aria-hidden="true"
      >
        wifi_off
      </span>
      <span>
        현재 오프라인 상태입니다. 단가 비교, 계산기 및 로컬 개발 도구만 사용
        가능합니다.
      </span>
    </aside>
  );
};

export default OfflineBanner;
