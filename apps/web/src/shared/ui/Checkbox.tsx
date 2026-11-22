import React, { forwardRef, useEffect, useId, useRef } from 'react';
import './form-controls.css';

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  description?: string;
  indeterminate?: boolean;
}

/**
 * DESIGN.md(DSN-006-04) 표준 체크박스 컴포넌트
 * - 4가지 상태: 미선택 / 선택됨 / 일부 선택(indeterminate) / 비활성
 */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  (
    {
      id,
      label,
      description,
      indeterminate = false,
      checked,
      disabled = false,
      className = '',
      ...rest
    },
    ref,
  ) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const internalRef = useRef<HTMLInputElement | null>(null);

    const setRefs = (element: HTMLInputElement | null) => {
      internalRef.current = element;
      if (typeof ref === 'function') {
        ref(element);
      } else if (ref) {
        ref.current = element;
      }
    };

    useEffect(() => {
      if (internalRef.current) {
        internalRef.current.indeterminate = Boolean(indeterminate);
      }
    }, [indeterminate]);

    return (
      <label
        htmlFor={inputId}
        className={`ui-checkbox-wrapper ${disabled ? 'is-disabled' : ''} ${className}`}
      >
        <span className="ui-checkbox-control">
          <input
            ref={setRefs}
            id={inputId}
            type="checkbox"
            checked={checked}
            disabled={disabled}
            aria-checked={indeterminate ? 'mixed' : undefined}
            className="ui-checkbox-native"
            {...rest}
          />
          <span
            className={`ui-checkbox-box ${indeterminate ? 'is-indeterminate' : ''} ${
              checked ? 'is-checked' : ''
            }`}
            aria-hidden="true"
          >
            {indeterminate ? (
              <span className="material-symbols-outlined ui-checkbox-icon">
                remove
              </span>
            ) : (
              checked && (
                <span className="material-symbols-outlined ui-checkbox-icon">
                  check
                </span>
              )
            )}
          </span>
        </span>

        <span className="ui-checkbox-text">
          <span className="ui-checkbox-label">{label}</span>
          {description && (
            <span className="ui-checkbox-desc">{description}</span>
          )}
        </span>
      </label>
    );
  },
);

Checkbox.displayName = 'Checkbox';
export default Checkbox;
