import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../../shared/ui';
import * as downloadApi from '../../../shared/api/download';
import { MarkdownConvertToolPage } from './MarkdownConvertToolPage';

function renderPage(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <ToastProvider>{ui}</ToastProvider>
    </MemoryRouter>,
  );
}

describe('MarkdownConvertToolPage (SCR-052)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('초기 마크다운 예시 렌더링 및 보기 모드 전환(편집만·미리보기)이 동작해야 한다', () => {
    renderPage(<MarkdownConvertToolPage />);

    expect(
      screen.getByRole('heading', { name: '마크다운 변환' }),
    ).toBeTruthy();
    expect(screen.getByLabelText('마크다운 원문 입력')).toBeTruthy();
    expect(screen.getByLabelText('렌더링된 마크다운 결과')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: '편집만' }));
    expect(screen.getByLabelText('마크다운 원문 입력')).toBeTruthy();
    expect(screen.queryByLabelText('렌더링된 마크다운 결과')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: '미리보기' }));
    expect(screen.queryByLabelText('마크다운 원문 입력')).toBeNull();
    expect(screen.getByLabelText('렌더링된 마크다운 결과')).toBeTruthy();
  });

  it('본문을 비우면 빈 상태 안내가 표시되고 변환 버튼들이 비활성화되어야 한다', () => {
    renderPage(<MarkdownConvertToolPage />);

    fireEvent.click(screen.getByRole('button', { name: '내용 비우기' }));

    expect(
      screen.getByText('변환할 마크다운 내용을 입력해주세요'),
    ).toBeTruthy();

    const htmlBtn = screen.getByRole('button', {
      name: 'HTML 다운로드',
    }) as HTMLButtonElement;
    const pdfBtn = screen.getByRole('button', {
      name: 'PDF 인쇄·저장',
    }) as HTMLButtonElement;

    expect(htmlBtn.disabled).toBe(true);
    expect(pdfBtn.disabled).toBe(true);
  });

  it('HTML 다운로드 클릭 시 독립 HTML Blob 다운로드를 트리거해야 한다', () => {
    const downloadSpy = vi
      .spyOn(downloadApi, 'triggerBlobDownload')
      .mockImplementation(() => undefined);

    renderPage(<MarkdownConvertToolPage />);

    fireEvent.click(screen.getByRole('button', { name: 'HTML 다운로드' }));

    expect(downloadSpy).toHaveBeenCalledTimes(1);
    const [blobArg, filenameArg] = downloadSpy.mock.calls[0] ?? [];
    expect(blobArg).toBeInstanceOf(Blob);
    expect((blobArg as Blob).type).toContain('text/html');
    expect(filenameArg).toBe('일회성 마크다운 변환 가이드.html');
  });
});
