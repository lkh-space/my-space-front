import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import './modal-dialog.css';

export type ModalDialogSize = 'sm' | 'md' | 'lg' | 'xl';

export interface ModalDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: ModalDialogSize;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  closeAriaLabel?: string;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
}

/**
 * DESIGN.md(DSN-006-08) 및 FE-006 §3 접근성 준수 모달 / 모바일 바텀 시트
 * - 데스크톱: 중앙 모달 (md 440px, lg 512px)
 * - 모바일(<= 767px): 하단 고정 슬라이드 바텀 시트 (max-height 85vh, Safe Area 대응)
 * - 열림 시 포커스 이동, Tab 포커스 트랩, Esc 닫기, 닫힘 시 트리거 포커스 복귀
 */
export const ModalDialog: React.FC<ModalDialogProps> = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  closeOnBackdropClick = true,
  closeOnEscape = true,
  closeAriaLabel = '닫기',
}) => {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const dialog = dialogRef.current;
    if (dialog) {
      const firstInput = dialog.querySelector<HTMLElement>(
        '.ui-modal-body input:not([disabled]), .ui-modal-body textarea:not([disabled]), .ui-modal-body select:not([disabled])',
      );
      const focusables = getFocusableElements(dialog);
      const initialTarget = firstInput ?? focusables[0] ?? dialog;
      initialTarget.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && closeOnEscape) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = getFocusableElements(dialogRef.current);
        if (focusables.length === 0) {
          event.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !dialogRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      const prevElement = previousFocusRef.current;
      if (prevElement && typeof prevElement.focus === 'function') {
        prevElement.focus();
      }
    };
  }, [isOpen, closeOnEscape]);

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const handleBackdropClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (closeOnBackdropClick && event.target === event.currentTarget) {
      onClose();
    }
  };

  return createPortal(
    <div
      className="ui-modal-backdrop"
      role="presentation"
      onClick={handleBackdropClick}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`ui-modal-panel ui-modal-panel--${size}`}
      >
        <div className="ui-modal-header">
          <div className="ui-modal-heading-group">
            <h2 id={titleId} className="ui-modal-title">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="ui-modal-description">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            className="ui-modal-close-btn"
            onClick={onClose}
            aria-label={closeAriaLabel}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="ui-modal-body">{children}</div>

        {footer && <div className="ui-modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
};

export default ModalDialog;
