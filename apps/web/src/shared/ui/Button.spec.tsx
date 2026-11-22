import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Button } from './Button';

describe('Button Component', () => {
  it('6가지 variant와 2가지 size(sm, md) 클래스를 올바르게 적용해야 한다', () => {
    const variants = [
      'primary',
      'secondary',
      'ghost',
      'danger',
      'dangerGhost',
      'iconOnly',
    ] as const;

    variants.forEach((variant) => {
      const { unmount } = render(
        <Button variant={variant} size="sm" aria-label={variant}>
          {variant === 'iconOnly' ? undefined : variant}
        </Button>,
      );
      const btn = screen.getByRole('button', { name: variant });
      expect(btn.className).toContain(`ui-btn--${variant}`);
      expect(btn.className).toContain('ui-btn--sm');
      expect(btn.getAttribute('type')).toBe('button');
      unmount();
    });

    render(<Button>기본 버튼</Button>);
    const defaultBtn = screen.getByRole('button', { name: '기본 버튼' });
    expect(defaultBtn.className).toContain('ui-btn--primary');
    expect(defaultBtn.className).toContain('ui-btn--md');
  });

  it('isLoading 상태일 때 aria-busy="true", 비활성화 및 중복 클릭 차단을 수행해야 한다', () => {
    const handleClick = vi.fn();
    render(
      <Button isLoading onClick={handleClick}>
        저장하기
      </Button>,
    );

    const btn = screen.getByRole('button', { name: '저장하기' });
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect(btn.hasAttribute('disabled')).toBe(true);
    expect(btn.querySelector('.ui-btn-spinner')).toBeTruthy();

    fireEvent.click(btn);
    expect(handleClick).not.toHaveBeenCalled();
  });

  it('leftIcon 및 rightIcon 슬롯을 렌더링해야 한다', () => {
    render(
      <Button
        leftIcon={<span data-testid="left-ico">L</span>}
        rightIcon={<span data-testid="right-ico">R</span>}
      >
        다운로드
      </Button>,
    );

    expect(screen.getByTestId('left-ico')).toBeTruthy();
    expect(screen.getByTestId('right-ico')).toBeTruthy();
  });
});
