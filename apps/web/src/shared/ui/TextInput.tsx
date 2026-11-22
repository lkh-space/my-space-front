import React, { forwardRef, useId, useState } from 'react';
import './form-controls.css';

export interface TextInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  errorMessage?: string;
  isInvalid?: boolean;
  isPasswordToggleable?: boolean;
  monospace?: boolean;
  suffix?: React.ReactNode;
}

/**
 * DESIGN.md(DSN-006-04) 및 FE-006 표준 텍스트 입력 컴포넌트
 * - 상단 라벨 + 4px 고정 간격의 도움말/오류 동일 슬롯(CLS 방지)
 */
export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(
  (
    {
      id,
      label,
      helperText,
      errorMessage,
      isInvalid = false,
      isPasswordToggleable = false,
      monospace = false,
      suffix,
      type = 'text',
      className = '',
      'aria-describedby': ariaDescribedBy,
      ...rest
    },
    ref,
  ) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const slotId = `${inputId}-slot`;
    const [showPassword, setShowPassword] = useState(false);

    const hasError = Boolean(isInvalid || errorMessage);
    const effectiveType = isPasswordToggleable
      ? showPassword
        ? 'text'
        : 'password'
      : type;

    const describedByIds = [
      ariaDescribedBy,
      helperText || errorMessage ? slotId : undefined,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div className={`ui-field ${className}`}>
        {label && (
          <label htmlFor={inputId} className="ui-field-label">
            {label}
          </label>
        )}

        <div
          className={`ui-input-box ${hasError ? 'is-invalid' : ''} ${
            rest.disabled ? 'is-disabled' : ''
          }`}
        >
          <input
            ref={ref}
            id={inputId}
            type={effectiveType}
            aria-invalid={hasError || undefined}
            aria-describedby={describedByIds || undefined}
            className={`ui-input-element ${
              monospace || isPasswordToggleable ? 'is-mono' : ''
            }`}
            {...rest}
          />

          {suffix && (
            <span className="ui-input-suffix" aria-hidden="true">
              {suffix}
            </span>
          )}

          {isPasswordToggleable && (
            <button
              type="button"
              className="ui-input-toggle-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 표시'}
              aria-pressed={showPassword}
              disabled={rest.disabled}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {showPassword ? 'visibility_off' : 'visibility'}
              </span>
            </button>
          )}
        </div>

        {/* CLS 방지: 도움말과 오류 메시지를 동일 슬롯에서 교체 렌더링 */}
        <div
          id={slotId}
          className={`ui-field-slot ${errorMessage ? 'is-error' : ''}`}
          role={errorMessage ? 'alert' : undefined}
        >
          {errorMessage || helperText || ''}
        </div>
      </div>
    );
  },
);

TextInput.displayName = 'TextInput';
export default TextInput;
