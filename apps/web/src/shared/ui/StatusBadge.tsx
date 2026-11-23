import React from 'react';
import './feedback.css';

export type StatusBadgeVariant =
  | 'neutral'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger';

export interface StatusBadgeProps {
  variant?: StatusBadgeVariant;
  icon?: string;
  children: React.ReactNode;
  className?: string;
  title?: string;
}

const DEFAULT_BADGE_ICONS: Record<StatusBadgeVariant, string> = {
  neutral: 'label',
  info: 'info',
  success: 'check_circle',
  warning: 'warning',
  danger: 'error',
};

/**
 * DESIGN.md(DSN-006-07) 상태 배지 (Pill)
 * - 색상 단독 구분을 피하기 위해 항상 아이콘과 텍스트를 병기합니다.
 */
export const StatusBadge: React.FC<StatusBadgeProps> = ({
  variant = 'neutral',
  icon,
  children,
  className = '',
  title,
}) => {
  const iconName = icon ?? DEFAULT_BADGE_ICONS[variant];

  return (
    <span
      className={`ui-status-badge ui-status-badge--${variant} ${className}`}
      title={title}
    >
      <span
        className="material-symbols-outlined ui-status-badge-icon"
        aria-hidden="true"
      >
        {iconName}
      </span>
      <span>{children}</span>
    </span>
  );
};

export default StatusBadge;
