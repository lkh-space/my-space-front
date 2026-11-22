import React, { forwardRef } from 'react';
import './button.css';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'dangerGhost'
  | 'iconOnly';

export type ButtonSize = 'sm' | 'md';

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

/**
 * DESIGN.md(DSN-006-03) 및 FE-006 표준 버튼 컴포넌트
 * - 크기: sm(32px), md(40px)
 * - 변형: primary, secondary, ghost, danger, dangerGhost, iconOnly
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      isLoading = false,
      leftIcon,
      rightIcon,
      fullWidth = false,
      disabled,
      type = 'button',
      className = '',
      onClick,
      children,
      ...rest
    },
    ref,
  ) => {
    const isDisabled = Boolean(disabled || isLoading);

    const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
      if (isDisabled) {
        event.preventDefault();
        return;
      }
      onClick?.(event);
    };

    const classes = [
      'ui-btn',
      `ui-btn--${variant}`,
      `ui-btn--${size}`,
      fullWidth ? 'ui-btn--full' : '',
      isLoading ? 'ui-btn--loading' : '',
      className,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={isLoading || undefined}
        className={classes}
        onClick={handleClick}
        {...rest}
      >
        {isLoading ? (
          <span className="ui-btn-spinner" aria-hidden="true" />
        ) : (
          leftIcon && (
            <span className="ui-btn-icon" aria-hidden="true">
              {leftIcon}
            </span>
          )
        )}

        {children && <span className="ui-btn-label">{children}</span>}

        {!isLoading && rightIcon && (
          <span className="ui-btn-icon" aria-hidden="true">
            {rightIcon}
          </span>
        )}
      </button>
    );
  },
);

Button.displayName = 'Button';
export default Button;
