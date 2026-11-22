import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import './toast.css';

export type ToastVariant = 'info' | 'success' | 'warning' | 'danger';

export interface ToastOptions {
  message: string;
  variant?: ToastVariant;
  durationMs?: number;
}

export interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

export interface ToastContextValue {
  showToast: (options: ToastOptions) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const TOAST_ICONS: Record<ToastVariant, string> = {
  info: 'info',
  success: 'check_circle',
  warning: 'warning',
  danger: 'error',
};

const DEFAULT_DURATION_MS = 3000;

/**
 * 비침해적 토스트 알림 프로바이더 (DESIGN.md §5.4, FE-009)
 */
export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const seqRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
    timersRef.current.forEach((timer) => clearTimeout(timer));
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const showToast = useCallback(
    ({
      message,
      variant = 'info',
      durationMs = DEFAULT_DURATION_MS,
    }: ToastOptions): string => {
      seqRef.current += 1;
      const id = `toast-${Date.now()}-${seqRef.current}`;

      setToasts((prev) => [...prev, { id, message, variant }]);

      if (durationMs > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismissToast],
  );

  useEffect(() => {
    const activeTimers = timersRef.current;
    return () => {
      activeTimers.forEach((timer) => clearTimeout(timer));
      activeTimers.clear();
    };
  }, []);

  const contextValue = useMemo<ToastContextValue>(
    () => ({ showToast, dismissToast, clearToasts }),
    [showToast, dismissToast, clearToasts],
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      {toasts.length > 0 && (
        <section className="ui-toast-viewport" aria-label="알림 메시지">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              role={toast.variant === 'danger' ? 'alert' : 'status'}
              aria-live={toast.variant === 'danger' ? 'assertive' : 'polite'}
              className={`ui-toast ui-toast--${toast.variant}`}
            >
              <span
                className="material-symbols-outlined ui-toast-icon"
                aria-hidden="true"
              >
                {TOAST_ICONS[toast.variant]}
              </span>
              <span className="ui-toast-message">{toast.message}</span>
              <button
                type="button"
                className="ui-toast-close"
                onClick={() => dismissToast(toast.id)}
                aria-label="알림 닫기"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
          ))}
        </section>
      )}
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast는 ToastProvider 내부에서만 사용할 수 있습니다.');
  }
  return context;
}

/**
 * ToastProvider 외부(단독 위젯 테스트 등)에서도 안전하게 호출 가능한 선택적 토스트 훅
 */
export function useOptionalToast(): ToastContextValue | null {
  return useContext(ToastContext) ?? null;
}

export default ToastProvider;
