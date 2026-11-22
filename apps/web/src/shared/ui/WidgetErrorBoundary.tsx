import React from 'react';
import { ErrorBoundary } from '../components/error/ErrorBoundary';
import { Button } from './Button';
import { StateView } from './StateView';

export interface WidgetErrorBoundaryProps {
  children: React.ReactNode;
  title?: string;
  description?: string;
  onReset?: () => void;
}

/**
 * FE-009 카드·위젯 단위 에러 바운더리 격리 래퍼
 * - 부분 장애 발생 시 전체 페이지 백화를 막고 국소 "다시 시도" UI를 표시합니다.
 */
export const WidgetErrorBoundary: React.FC<WidgetErrorBoundaryProps> = ({
  children,
  title = '데이터를 불러오지 못했습니다',
  description,
  onReset,
}) => {
  return (
    <ErrorBoundary
      onReset={onReset}
      fallback={({ error, reset }) => (
        <StateView
          kind="error"
          compact
          title={title}
          description={description ?? error.message}
          action={
            <Button
              size="sm"
              variant="secondary"
              leftIcon={
                <span className="material-symbols-outlined">refresh</span>
              }
              onClick={reset}
            >
              다시 시도
            </Button>
          }
        />
      )}
    >
      {children}
    </ErrorBoundary>
  );
};

export default WidgetErrorBoundary;
