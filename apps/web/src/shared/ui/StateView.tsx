import React from 'react';
import './feedback.css';

export type StateViewKind = 'empty' | 'error' | 'success';

export interface StateViewProps {
  kind: StateViewKind;
  title: string;
  description?: string;
  icon?: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

const DEFAULT_STATE_ICONS: Record<StateViewKind, string> = {
  empty: 'inbox',
  error: 'error_outline',
  success: 'task_alt',
};

/**
 * DESIGN.md(DSN-009-01) 및 FE-009 4대 표준 화면 상태 중 빈 화면·오류·완료 뷰
 */
export const StateView: React.FC<StateViewProps> = ({
  kind,
  title,
  description,
  icon,
  action,
  secondaryAction,
  compact = false,
  className = '',
}) => {
  const iconName = icon ?? DEFAULT_STATE_ICONS[kind];

  return (
    <div
      role={kind === 'error' ? 'alert' : undefined}
      className={`ui-state-view ui-state-view--${kind} ${
        compact ? 'is-compact' : ''
      } ${className}`}
    >
      <div className="ui-state-icon-box" aria-hidden="true">
        <span className="material-symbols-outlined">{iconName}</span>
      </div>
      <h3 className="ui-state-title">{title}</h3>
      {description && <p className="ui-state-desc">{description}</p>}
      {(action || secondaryAction) && (
        <div className="ui-state-actions">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
};

export default StateView;
