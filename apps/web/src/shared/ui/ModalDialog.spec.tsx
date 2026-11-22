import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ModalDialog } from './ModalDialog';

const ModalHarness: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        모달 열기
      </button>

      <ModalDialog
        isOpen={open}
        onClose={() => setOpen(false)}
        title="키워드 필터 설정"
        description="관심 키워드 가중치를 조정합니다."
        footer={
          <button type="button" onClick={() => setOpen(false)}>
            저장하고 닫기
          </button>
        }
      >
        <input aria-label="키워드 이름" defaultValue="Rust" />
        <button type="button">규칙 추가</button>
      </ModalDialog>
    </div>
  );
};

describe('ModalDialog Component (Focus Trap & A11y)', () => {
  it('열림 시 첫 번째 입력 요소로 포커스를 이동하고 body 스크롤을 잠가야 한다', () => {
    render(<ModalHarness />);
    const triggerBtn = screen.getByRole('button', { name: '모달 열기' });
    triggerBtn.focus();
    fireEvent.click(triggerBtn);

    const dialog = screen.getByRole('dialog', { name: '키워드 필터 설정' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.body.style.overflow).toBe('hidden');

    const keywordInput = screen.getByLabelText('키워드 이름');
    expect(document.activeElement).toBe(keywordInput);
  });

  it('Tab / Shift+Tab 포커스 트랩이 모달 경계 내부를 순환해야 한다', () => {
    render(<ModalHarness />);
    fireEvent.click(screen.getByRole('button', { name: '모달 열기' }));

    const closeBtn = screen.getByRole('button', { name: '닫기' });
    const saveBtn = screen.getByRole('button', { name: '저장하고 닫기' });

    saveBtn.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(saveBtn);
  });

  it('Escape 키와 배경 클릭 시 닫히고 트리거 버튼으로 포커스가 복귀해야 한다', () => {
    render(<ModalHarness />);
    const triggerBtn = screen.getByRole('button', { name: '모달 열기' });
    triggerBtn.focus();

    // Escape로 닫기
    fireEvent.click(triggerBtn);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(triggerBtn);

    // 백드롭 클릭으로 닫기
    fireEvent.click(triggerBtn);
    const backdrop = screen.getByRole('presentation');
    fireEvent.click(backdrop);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(triggerBtn);
  });
});
