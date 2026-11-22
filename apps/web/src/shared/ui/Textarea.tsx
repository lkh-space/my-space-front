import React, { forwardRef, useId, useState } from 'react';
import './form-controls.css';

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  helperText?: string;
  errorMessage?: string;
  isInvalid?: boolean;
  showCharCount?: boolean;
  monospace?: boolean;
}

/**
 * DESIGN.md(DSN-006-04) 표준 텍스트영역 컴포넌트
 * - CLS 방지 도움말/오류 슬롯 + 우측 하단 글자 수 카운터
 */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      id,
      label,
      helperText,
      errorMessage,
      isInvalid = false,
      showCharCount = false,
      monospace = false,
      value,
      defaultValue,
      maxLength,
      onChange,
      className = '',
      'aria-describedby': ariaDescribedBy,
      ...rest
    },
    ref,
  ) => {
    const generatedId = useId();
    const textareaId = id ?? generatedId;
    const slotId = `${textareaId}-slot`;
    const [uncontrolledLength, setUncontrolledLength] = useState<number>(() =>
      typeof defaultValue === 'string' ? defaultValue.length : 0,
    );

    const isControlled = value !== undefined;
    const charLength = isControlled
      ? String(value).length
      : uncontrolledLength;
    const hasError = Boolean(isInvalid || errorMessage);

    const describedByIds = [
      ariaDescribedBy,
      helperText || errorMessage ? slotId : undefined,
    ]
      .filter(Boolean)
      .join(' ');

    const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      if (!isControlled) {
        setUncontrolledLength(event.target.value.length);
      }
      onChange?.(event);
    };

    return (
      <div className={`ui-field ${className}`}>
        {label && (
          <label htmlFor={textareaId} className="ui-field-label">
            {label}
          </label>
        )}

        <textarea
          ref={ref}
          id={textareaId}
          value={value}
          defaultValue={defaultValue}
          maxLength={maxLength}
          onChange={handleChange}
          aria-invalid={hasError || undefined}
          aria-describedby={describedByIds || undefined}
          className={`ui-textarea-element ${
            hasError ? 'is-invalid' : ''
          } ${monospace ? 'is-mono' : ''}`}
          {...rest}
        />

        <div className="ui-textarea-footer">
          <div
            id={slotId}
            className={`ui-field-slot ${errorMessage ? 'is-error' : ''}`}
            role={errorMessage ? 'alert' : undefined}
          >
            {errorMessage || helperText || ''}
          </div>

          {showCharCount && (
            <span className="ui-textarea-counter">
              {maxLength !== undefined
                ? `${charLength} / ${maxLength}`
                : `${charLength}자`}
            </span>
          )}
        </div>
      </div>
    );
  },
);

Textarea.displayName = 'Textarea';
export default Textarea;
