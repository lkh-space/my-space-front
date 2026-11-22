import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TextInput } from './TextInput';
import { Textarea } from './Textarea';
import { Checkbox } from './Checkbox';
import { SegmentedControl } from './SegmentedControl';
import { FilterChip } from './FilterChip';

describe('Form & Navigation Controls (shared/ui)', () => {
  describe('TextInput', () => {
    it('도움말과 오류 메시지를 동일 슬롯(CLS 방지)에서 교체하고 입력값을 유지해야 한다', () => {
      const { rerender } = render(
        <TextInput
          label="노트 제목"
          value="기존 입력 내용"
          onChange={() => undefined}
          helperText="최대 100자까지 입력할 수 있습니다."
        />,
      );

      const input = screen.getByLabelText('노트 제목') as HTMLInputElement;
      expect(input.value).toBe('기존 입력 내용');
      expect(
        screen.getByText('최대 100자까지 입력할 수 있습니다.'),
      ).toBeTruthy();

      rerender(
        <TextInput
          label="노트 제목"
          value="기존 입력 내용"
          onChange={() => undefined}
          helperText="최대 100자까지 입력할 수 있습니다."
          errorMessage="제목은 비워둘 수 없습니다."
        />,
      );

      expect(input.value).toBe('기존 입력 내용');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByRole('alert').textContent).toBe(
        '제목은 비워둘 수 없습니다.',
      );
      expect(
        screen.queryByText('최대 100자까지 입력할 수 있습니다.'),
      ).toBeNull();
    });

    it('isPasswordToggleable 지정 시 비밀번호 표시/숨기기를 토글해야 한다', () => {
      render(<TextInput label="API 토큰" isPasswordToggleable />);

      const input = screen.getByLabelText('API 토큰') as HTMLInputElement;
      expect(input.type).toBe('password');

      const toggleBtn = screen.getByRole('button', { name: '비밀번호 표시' });
      fireEvent.click(toggleBtn);
      expect(input.type).toBe('text');
      expect(
        screen.getByRole('button', { name: '비밀번호 숨기기' }),
      ).toBeTruthy();
    });
  });

  describe('Textarea', () => {
    it('showCharCount가 true면 글자 수 카운터와 오류 상태를 함께 표시해야 한다', () => {
      render(
        <Textarea
          label="메모"
          value="안녕하세요"
          onChange={() => undefined}
          maxLength={200}
          showCharCount
          errorMessage="내용이 너무 짧습니다."
        />,
      );

      expect(screen.getByText('5 / 200')).toBeTruthy();
      expect(screen.getByRole('alert').textContent).toBe(
        '내용이 너무 짧습니다.',
      );
    });
  });

  describe('Checkbox', () => {
    it('미선택, 선택됨, 일부 선택(indeterminate), 비활성 4가지 상태를 지원해야 한다', () => {
      const { rerender } = render(<Checkbox label="전체 선택" checked={false} onChange={() => undefined} />);
      const box = screen.getByRole('checkbox', { name: '전체 선택' }) as HTMLInputElement;
      expect(box.checked).toBe(false);
      expect(box.indeterminate).toBe(false);

      rerender(
        <Checkbox
          label="전체 선택"
          checked={false}
          indeterminate
          onChange={() => undefined}
        />,
      );
      expect(box.indeterminate).toBe(true);
      expect(box.getAttribute('aria-checked')).toBe('mixed');

      rerender(
        <Checkbox
          label="전체 선택"
          checked
          disabled
          onChange={() => undefined}
        />,
      );
      expect(box.checked).toBe(true);
      expect(box.disabled).toBe(true);
    });
  });

  describe('SegmentedControl', () => {
    it('ArrowRight / ArrowLeft 키보드 탐색으로 활성 탭을 전환해야 한다', () => {
      const onChange = vi.fn();
      render(
        <SegmentedControl
          ariaLabel="보기 모드"
          value="edit"
          onChange={onChange}
          options={[
            { value: 'edit', label: '편집만' },
            { value: 'split', label: '나란히 보기' },
            { value: 'preview', label: '미리보기' },
          ]}
        />,
      );

      const firstTab = screen.getByRole('tab', { name: '편집만' });
      expect(firstTab.getAttribute('aria-selected')).toBe('true');

      fireEvent.keyDown(firstTab, { key: 'ArrowRight' });
      expect(onChange).toHaveBeenCalledWith('split');

      fireEvent.keyDown(firstTab, { key: 'ArrowLeft' });
      expect(onChange).toHaveBeenCalledWith('preview');
    });
  });

  describe('FilterChip', () => {
    it('aria-pressed 및 제거 버튼 콜백이 정상 동작해야 한다', () => {
      const onClick = vi.fn();
      const onRemove = vi.fn();
      render(
        <FilterChip
          label="Rust"
          selected
          onClick={onClick}
          onRemove={onRemove}
        />,
      );

      const chipBtn = screen.getByRole('button', { name: 'Rust' });
      expect(chipBtn.getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(chipBtn);
      expect(onClick).toHaveBeenCalledTimes(1);

      const removeBtn = screen.getByRole('button', { name: 'Rust 제거' });
      fireEvent.click(removeBtn);
      expect(onRemove).toHaveBeenCalledTimes(1);
    });
  });
});
