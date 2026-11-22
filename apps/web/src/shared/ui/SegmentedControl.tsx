import React, { useRef } from 'react';
import './navigation-controls.css';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * DESIGN.md(DSN-006-05) 세그먼트 컨트롤
 * - role="tablist" + ArrowLeft/ArrowRight 키보드 탐색 지원
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className = '',
}: SegmentedControlProps<T>): React.ReactElement {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const findNextEnabledIndex = (startIndex: number, step: 1 | -1): number => {
    const total = options.length;
    for (let offset = 1; offset <= total; offset += 1) {
      const idx = (startIndex + offset * step + total) % total;
      if (!options[idx]?.disabled) {
        return idx;
      }
    }
    return startIndex;
  };

  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let targetIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      targetIndex = findNextEnabledIndex(index, 1);
    } else if (event.key === 'ArrowLeft') {
      targetIndex = findNextEnabledIndex(index, -1);
    } else if (event.key === 'Home') {
      targetIndex = options.findIndex((opt) => !opt.disabled);
    } else if (event.key === 'End') {
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i]?.disabled) {
          targetIndex = i;
          break;
        }
      }
    }

    if (targetIndex !== null && targetIndex >= 0 && options[targetIndex]) {
      event.preventDefault();
      onChange(options[targetIndex].value);
      tabRefs.current[targetIndex]?.focus();
    }
  };

  return (
    <div
      className={`ui-segmented ui-segmented--${size} ${className}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      {options.map((option, index) => {
        const isSelected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isSelected}
            tabIndex={isSelected ? 0 : -1}
            disabled={option.disabled}
            className={`ui-segmented-tab ${isSelected ? 'is-selected' : ''}`}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => handleKeyDown(e, index)}
          >
            {option.icon && (
              <span
                className="material-symbols-outlined ui-segmented-icon"
                aria-hidden="true"
              >
                {option.icon}
              </span>
            )}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export default SegmentedControl;
