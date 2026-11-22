import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FileDropzone } from './FileDropzone';
import { SortableFileList, type SortableFileItem } from './SortableFileList';
import { FixedResultPanel, ensureFileExtension } from './FixedResultPanel';
import { Button } from './Button';

describe('File Dropzone, SortableFileList & FixedResultPanel', () => {
  describe('FileDropzone', () => {
    it('드래그/드롭 및 파일 선택으로 onFilesSelected를 호출하고 오류 콜아웃을 표시해야 한다', () => {
      const onFilesSelected = vi.fn();
      render(
        <FileDropzone
          accept=".pdf"
          onFilesSelected={onFilesSelected}
          errorMessage="50MB를 초과한 파일은 추가할 수 없습니다."
        />,
      );

      expect(screen.getByText('로컬 브라우저 단독 처리')).toBeTruthy();
      expect(screen.getByRole('alert').textContent).toContain('50MB');

      const mockFile = new File(['hello'], 'sample.pdf', {
        type: 'application/pdf',
      });
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(input, { target: { files: [mockFile] } });

      expect(onFilesSelected).toHaveBeenCalledTimes(1);
      expect(onFilesSelected.mock.calls[0][0][0].name).toBe('sample.pdf');
    });
  });

  describe('SortableFileList', () => {
    const sampleItems: SortableFileItem[] = [
      { id: '1', name: 'first.pdf', meta: '3p · 1.2MB', status: 'idle' },
      { id: '2', name: 'second.pdf', meta: '5p · 2.4MB', status: 'active' },
      {
        id: '3',
        name: 'broken.pdf',
        status: 'error',
        errorMessage: '손상된 PDF 파일입니다.',
      },
    ];

    it('3가지 시각 상태와 경계 이동 버튼 비활성화, Alt+↑/↓ 키보드 재정렬을 지원해야 한다', () => {
      const onReorder = vi.fn();
      const onRemove = vi.fn();
      render(
        <SortableFileList
          items={sampleItems}
          onReorder={onReorder}
          onRemove={onRemove}
        />,
      );

      const rows = screen.getAllByRole('listitem');
      expect(rows[0].className).toContain('is-idle');
      expect(rows[1].className).toContain('is-active');
      expect(rows[2].className).toContain('is-error');
      expect(screen.getByText('손상된 PDF 파일입니다.')).toBeTruthy();

      const firstUpBtn = screen.getByRole('button', {
        name: 'first.pdf 위로 이동',
      });
      const lastDownBtn = screen.getByRole('button', {
        name: 'broken.pdf 아래로 이동',
      });
      expect(firstUpBtn.hasAttribute('disabled')).toBe(true);
      expect(lastDownBtn.hasAttribute('disabled')).toBe(true);

      fireEvent.click(
        screen.getByRole('button', { name: 'second.pdf 위로 이동' }),
      );
      expect(onReorder).toHaveBeenCalledWith(1, 0);

      const secondHandle = screen.getByRole('button', {
        name: /second.pdf 순서 핸들/,
      });
      fireEvent.keyDown(secondHandle, { key: 'ArrowDown', altKey: true });
      expect(onReorder).toHaveBeenCalledWith(1, 2);

      fireEvent.click(screen.getByRole('button', { name: 'broken.pdf 제거' }));
      expect(onRemove).toHaveBeenCalledWith('3');
    });

    it('파일이 6개 이상이면 스크롤 제한 클래스(is-scrollable)가 적용되어야 한다', () => {
      const manyItems: SortableFileItem[] = Array.from(
        { length: 6 },
        (_, idx) => ({
          id: String(idx),
          name: `doc-${idx + 1}.pdf`,
        }),
      );

      render(
        <SortableFileList
          items={manyItems}
          onReorder={vi.fn()}
          onRemove={vi.fn()}
        />,
      );

      const list = screen.getByRole('list', { name: '선택된 파일 목록' });
      expect(list.className).toContain('is-scrollable');
    });
  });

  describe('FixedResultPanel & ensureFileExtension', () => {
    it('ensureFileExtension은 누락된 .pdf 확장자를 자동으로 부착해야 한다', () => {
      expect(ensureFileExtension('merged', '.pdf')).toBe('merged.pdf');
      expect(ensureFileExtension('report.PDF', '.pdf')).toBe('report.PDF');
      expect(ensureFileExtension('   ', '.pdf')).toBe('result.pdf');
    });

    it('출력 파일명 포커스 아웃 시 .pdf 확장자를 자동 정규화하고 CTA를 렌더링해야 한다', () => {
      const onFilenameChange = vi.fn();
      render(
        <FixedResultPanel
          visible
          summaryTitle="총 2개 파일 · 8페이지 병합 준비"
          outputFilename="merged-docs"
          outputExtension=".pdf"
          onOutputFilenameChange={onFilenameChange}
          primaryAction={<Button>PDF 병합하기</Button>}
        />,
      );

      const input = screen.getByLabelText('출력 파일명') as HTMLInputElement;
      fireEvent.blur(input);
      expect(onFilenameChange).toHaveBeenCalledWith('merged-docs.pdf');
      expect(
        screen.getByRole('button', { name: 'PDF 병합하기' }),
      ).toBeTruthy();
    });
  });
});
