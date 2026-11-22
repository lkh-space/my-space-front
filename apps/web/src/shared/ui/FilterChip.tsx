import React from 'react';
import './navigation-controls.css';

export interface FilterChipProps {
  label: string;
  selected?: boolean;
  icon?: string;
  onClick?: () => void;
  onRemove?: () => void;
  removeAriaLabel?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * DESIGN.md(DSN-006-05) 필터 및 키워드 칩
 * - 중첩 버튼 금지 준수를 위해 선택 버튼과 삭제 버튼을 형제 요소로 분리
 */
export const FilterChip: React.FC<FilterChipProps> = ({
  label,
  selected = false,
  icon,
  onClick,
  onRemove,
  removeAriaLabel,
  disabled = false,
  className = '',
}) => {
  return (
    <div
      className={`ui-filter-chip ${selected ? 'is-selected' : ''} ${
        disabled ? 'is-disabled' : ''
      } ${className}`}
    >
      {onClick ? (
        <button
          type="button"
          className="ui-filter-chip-btn"
          aria-pressed={selected}
          disabled={disabled}
          onClick={onClick}
        >
          {icon && (
            <span
              className="material-symbols-outlined ui-filter-chip-icon"
              aria-hidden="true"
            >
              {icon}
            </span>
          )}
          <span>{label}</span>
        </button>
      ) : (
        <span className="ui-filter-chip-static">
          {icon && (
            <span
              className="material-symbols-outlined ui-filter-chip-icon"
              aria-hidden="true"
            >
              {icon}
            </span>
          )}
          <span>{label}</span>
        </span>
      )}

      {onRemove && (
        <button
          type="button"
          className="ui-filter-chip-remove"
          disabled={disabled}
          onClick={onRemove}
          aria-label={removeAriaLabel ?? `${label} 제거`}
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            close
          </span>
        </button>
      )}
    </div>
  );
};

export default FilterChip;
