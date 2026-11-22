import React from 'react';
import './feedback.css';

export type InlineCalloutVariant = 'info' | 'success' | 'warning' | 'danger';

export interface InlineCalloutProps {
  variant?: InlineCalloutVariant;
  title?: string;
  icon?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

const CALLOUT_ICONS: Record<InlineCalloutVariant, string> = {
  info: 'info',
  success: 'check_circle',
  warning: 'warning',
  danger: 'error',
};

/**
 * DESIGN.md(DSN-006-07) 인라인 콜아웃 박스
 */
export const InlineCallout: React.FC<InlineCalloutProps> = ({
  variant = 'info',
  title,
  icon,
  children,
  action,
  className = '',
}) => {
  const iconName = icon ?? CALLOUT_ICONS[variant];

  return (
    <div
      role={variant === 'danger' ? 'alert' : 'status'}
      className={`ui-callout ui-callout--${variant} ${className}`}
    >
      <span
        className="material-symbols-outlined ui-callout-icon"
        aria-hidden="true"
      >
        {iconName}
      </span>
      <div className="ui-callout-body">
        {title && <div className="ui-callout-title">{title}</div>}
        <div className="ui-callout-message">{children}</div>
      </div>
      {action && <div className="ui-callout-action">{action}</div>}
    </div>
  );
};

export default InlineCallout;
