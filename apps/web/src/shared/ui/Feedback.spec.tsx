import { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { StatusBadge } from './StatusBadge';
import { InlineCallout } from './InlineCallout';
import { StateView } from './StateView';
import { Skeleton } from './Skeleton';
import { WidgetErrorBoundary } from './WidgetErrorBoundary';
import { OfflineBanner } from './OfflineBanner';
import { ToastProvider, useToast } from './ToastProvider';

const originalOnLineDescriptor = Object.getOwnPropertyDescriptor(
  window.navigator,
  'onLine',
);

const ToastTrigger = () => {
  const { showToast } = useToast();
  return (
    <button
      type="button"
      onClick={() =>
        showToast({ message: 'PDF 병합이 완료되었습니다.', variant: 'success' })
      }
    >
      토스트 실행
    </button>
  );
};

describe('Feedback, Overlay States, Toast & Error Isolation', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalOnLineDescriptor) {
      Object.defineProperty(
        window.navigator,
        'onLine',
        originalOnLineDescriptor,
      );
    } else {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        value: true,
      });
    }
  });

  it('StatusBadge와 InlineCallout은 아이콘과 의미 role을 올바르게 렌더링해야 한다', () => {
    render(
      <>
        <StatusBadge variant="success">서버 저장됨</StatusBadge>
        <InlineCallout variant="danger" title="저장 오류">
          서버와 연결할 수 없습니다.
        </InlineCallout>
      </>,
    );

    expect(screen.getByText('서버 저장됨')).toBeTruthy();
    expect(screen.getByText('check_circle')).toBeTruthy();
    const callout = screen.getByRole('alert');
    expect(callout.textContent).toContain('저장 오류');
    expect(callout.textContent).toContain('서버와 연결할 수 없습니다.');
  });

  it('StateView와 Skeleton이 빈 상태/스켈레톤 구조를 렌더링해야 한다', () => {
    const { container } = render(
      <>
        <StateView
          kind="empty"
          title="작성된 노트가 없습니다"
          description="첫 노트를 작성해보세요."
        />
        <Skeleton variant="text" lines={3} />
      </>,
    );

    expect(screen.getByText('작성된 노트가 없습니다')).toBeTruthy();
    expect(container.querySelectorAll('.ui-skeleton--text')).toHaveLength(3);
  });

  it('WidgetErrorBoundary는 카드 내부 오류를 격리하고 다시 시도로 복구할 수 있어야 한다', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const RecoverableWidget = () => {
      const [shouldThrow, setShouldThrow] = useState(true);
      const ThrowingChild = () => {
        if (shouldThrow) {
          throw new Error('피드 API 응답 실패');
        }
        return <div>정상 위젯 콘텐츠</div>;
      };

      return (
        <div>
          <button type="button" onClick={() => setShouldThrow(false)}>
            오류 원인 해소
          </button>
          <WidgetErrorBoundary title="피드를 불러오지 못했습니다">
            <ThrowingChild />
          </WidgetErrorBoundary>
        </div>
      );
    };

    render(<RecoverableWidget />);
    expect(screen.getByRole('alert').textContent).toContain(
      '피드를 불러오지 못했습니다',
    );

    fireEvent.click(screen.getByRole('button', { name: '오류 원인 해소' }));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));

    expect(screen.getByText('정상 위젯 콘텐츠')).toBeTruthy();
  });

  it('OfflineBanner는 offline/online 브라우저 이벤트에 따라 안내 배지를 토글해야 한다', () => {
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: true,
    });

    render(<OfflineBanner />);
    expect(screen.queryByRole('status', { name: '오프라인 상태 안내' })).toBeNull();

    act(() => {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        value: false,
      });
      fireEvent(window, new Event('offline'));
    });

    const banner = screen.getByRole('status', { name: '오프라인 상태 안내' });
    expect(banner.textContent).toContain(
      '현재 오프라인 상태입니다. 단가 비교, 계산기 및 로컬 개발 도구만 사용 가능합니다.',
    );

    act(() => {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        value: true,
      });
      fireEvent(window, new Event('online'));
    });

    expect(screen.queryByRole('status', { name: '오프라인 상태 안내' })).toBeNull();
  });

  it('ToastProvider는 알림을 노출하고 닫기 버튼 및 타이머 경과로 제거해야 한다', () => {
    vi.useFakeTimers();

    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: '토스트 실행' }));
    expect(screen.getByText('PDF 병합이 완료되었습니다.')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.queryByText('PDF 병합이 완료되었습니다.')).toBeNull();

    // 수동 닫기 검증
    fireEvent.click(screen.getByRole('button', { name: '토스트 실행' }));
    expect(screen.getByText('PDF 병합이 완료되었습니다.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '알림 닫기' }));
    expect(screen.queryByText('PDF 병합이 완료되었습니다.')).toBeNull();
  });
});
