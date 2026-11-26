import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PdfToolsPage } from './PdfToolsPage';
import { AuthProvider } from '../../entities/auth';
import * as pdfEntity from '../../entities/pdf';
import * as localPdfEngine from './localPdfEngine';
import { readBlobAsUint8Array } from './localPdfInspector';
import * as api from '../../shared/api';
import { getRecentTasks } from '../../shared/utils/storage';

async function createRealPdfFile(
  name: string,
  pageWidths: number[] = [300],
): Promise<File> {
  const doc = await PDFDocument.create();
  for (const width of pageWidths) {
    doc.addPage([width, 400]);
  }
  const bytes = await doc.save();
  return new File([new Uint8Array(bytes)], name, { type: 'application/pdf' });
}

describe('PdfToolsPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('헤더, 드롭존, 4대 모드 탭, 작업 실행 요약 패널이 기본 렌더링되어야 한다', () => {
    render(<PdfToolsPage />);

    // 헤더 확인
    expect(
      screen.getByRole('heading', { name: 'PDF 처리 엔진' }),
    ).toBeTruthy();
    expect(screen.getByText('v1.2')).toBeTruthy();
    expect(screen.getByText('ZERO-TELEMETRY')).toBeTruthy();

    // 4대 작업 모드 탭 확인
    expect(screen.getByRole('tab', { name: /병합/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /범위 분할/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /낱장 분할/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /암호 해제/ })).toBeTruthy();

    // 파일 드롭존 확인
    expect(screen.getByText(/문서를 드래그하여 놓거나/)).toBeTruthy();

    // 실행 요약 패널 확인
    expect(
      screen.getByRole('heading', { name: /작업 실행 요약/ }),
    ).toBeTruthy();
    expect(screen.getByText('0 B')).toBeTruthy();

    // 초기 파일 없음 상태에서는 작업 실행 버튼 비활성화
    const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
    expect(executeBtn.hasAttribute('disabled')).toBe(true);
  });

  it('작업 모드 탭을 클릭하면 활성 모드가 변경되고 설정 폼이 전환되어야 한다', () => {
    render(<PdfToolsPage />);

    // 초기에는 범위 분할 입력 인풋이 없어야 함
    expect(screen.queryByLabelText(/추출할 페이지 범위/i)).toBeNull();

    // '범위 분할' 탭 클릭
    const splitRangeTab = screen.getByRole('tab', { name: /범위 분할/ });
    fireEvent.click(splitRangeTab);

    // 범위 분할 입력 인풋이 나타나야 함
    const rangeInput = screen.getByLabelText(/추출할 페이지 범위/i);
    expect(rangeInput).toBeTruthy();

    // 산출물 파일명이 extracted.pdf로 갱신되어야 함
    expect(screen.getByText('extracted.pdf')).toBeTruthy();

    // '낱장 분할' 탭 클릭
    const splitAllTab = screen.getByRole('tab', { name: /낱장 분할/ });
    fireEvent.click(splitAllTab);
    expect(screen.getByText('split_pages.zip')).toBeTruthy();

    // '암호 해제' 탭 클릭
    const unlockTab = screen.getByRole('tab', { name: /암호 해제/ });
    fireEvent.click(unlockTab);
    expect(screen.getByText('unlocked.pdf')).toBeTruthy();
    expect(screen.getByLabelText(/잠금 해제 비밀번호/i)).toBeTruthy();
  });

  it('파일 드롭존을 통해 PDF 파일을 선택하면 서버 inspect 업로드 없이 로컬 메타데이터가 반영되어야 한다', async () => {
    const inspectServerSpy = vi.spyOn(pdfEntity, 'inspectPdf');

    const { container } = render(<PdfToolsPage />);

    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const encryptedPdfBytes =
      '%PDF-1.4\n1 0 obj << /Type /Pages /Count 12 >> endobj\n2 0 obj << /Encrypt 3 0 R >> endobj';
    const sampleFile1 = new File([encryptedPdfBytes], 'spec-1.pdf', {
      type: 'application/pdf',
    });
    const sampleFile2 = new File([encryptedPdfBytes], 'spec-2.pdf', {
      type: 'application/pdf',
    });

    // 파일 선택 이벤트 발생
    fireEvent.change(fileInput, {
      target: { files: [sampleFile1, sampleFile2] },
    });

    // 파일 목록 헤더 및 파일 카드 확인
    expect(screen.getByText('선택된 파일 (2개)')).toBeTruthy();
    expect(screen.getByText('spec-1.pdf')).toBeTruthy();
    expect(screen.getByText('spec-2.pdf')).toBeTruthy();

    // 로컬 inspect 완료 후 페이지 수 및 암호화 여부 갱신 확인
    await waitFor(() => {
      expect(screen.getAllByText(/12 페이지/).length).toBe(2);
      expect(screen.getAllByText(/암호화됨/).length).toBe(2);
    });
    expect(inspectServerSpy).not.toHaveBeenCalled();

    // 2개 파일이 있으므로 병합 모드에서 작업 실행 버튼 활성화
    const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
    expect(executeBtn.hasAttribute('disabled')).toBe(false);
  });

  it('개별 파일 삭제 버튼을 누르면 목록에서 제거되어야 한다', async () => {
    const { container } = render(<PdfToolsPage />);

    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;

    const sampleFile = new File(['%PDF-1.4 sample'], 'delete-me.pdf', {
      type: 'application/pdf',
    });

    fireEvent.change(fileInput, {
      target: { files: [sampleFile] },
    });

    await waitFor(() => {
      expect(screen.getByText('delete-me.pdf')).toBeTruthy();
    });

    // 삭제 버튼 클릭
    const deleteBtn = screen.getByRole('button', {
      name: 'delete-me.pdf 파일 제거',
    });
    fireEvent.click(deleteBtn);

    // 목록에서 사라졌는지 확인
    await waitFor(() => {
      expect(screen.queryByText('delete-me.pdf')).toBeNull();
    });
  });

  it('초기화 버튼을 누르면 모든 파일 목록이 비워져야 한다', async () => {
    const { container } = render(<PdfToolsPage />);

    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;

    const sampleFile = new File(['%PDF-1.4 sample'], 'reset-target.pdf', {
      type: 'application/pdf',
    });

    fireEvent.change(fileInput, {
      target: { files: [sampleFile] },
    });

    await waitFor(() => {
      expect(screen.getByText('reset-target.pdf')).toBeTruthy();
    });

    // 초기화 버튼 클릭
    const resetBtn = screen.getByRole('button', { name: '초기화' });
    fireEvent.click(resetBtn);

    await waitFor(() => {
      expect(screen.queryByText('reset-target.pdf')).toBeNull();
    });
  });

  it('비암호화 ≤20MB 병합 실행 시 서버 mergePdf 호출 없이 브라우저 로컬(pdf-lib)에서 병합해 다운로드 및 최근 작업을 등록해야 한다', async () => {
    const mergeSpy = vi.spyOn(pdfEntity, 'mergePdf');
    const downloadSpy = vi
      .spyOn(api, 'triggerBlobDownload')
      .mockImplementation(() => {
        // 다운로드 시뮬레이션
      });

    const { container } = render(<PdfToolsPage />);
    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;

    const file1 = await createRealPdfFile('doc1.pdf', [200, 210]);
    const file2 = await createRealPdfFile('doc2.pdf', [300, 310, 320]);

    fireEvent.change(fileInput, { target: { files: [file1, file2] } });

    await waitFor(() => {
      expect(screen.getByText('doc1.pdf')).toBeTruthy();
      expect(screen.getByText('doc2.pdf')).toBeTruthy();
    });

    const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
    fireEvent.click(executeBtn);

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledWith(expect.any(Blob), 'merged.pdf');
      expect(
        screen.getByText(/작업이 완료되어 'merged.pdf' 파일이 다운로드되었습니다/),
      ).toBeTruthy();
    });

    expect(mergeSpy).not.toHaveBeenCalled();

    const downloadedBlob = downloadSpy.mock.calls[0][0] as Blob;
    const mergedDoc = await PDFDocument.load(
      await readBlobAsUint8Array(downloadedBlob),
    );
    expect(mergedDoc.getPageCount()).toBe(5);

    // 최근 작업 이력에 등록되었는지 로컬스토리지 확인
    const recentTasks = getRecentTasks();
    expect(recentTasks[0].title).toBe('doc1.pdf');
    expect(recentTasks[0].detail).toBe('2개 파일 병합 완료');
  });

  it('암호화 PDF 등 서버 위임 작업에서 백엔드가 도메인 비즈니스 에러 반환 시 친절한 한국어 에러 메시지를 표시해야 한다', async () => {
    const mergeSpy = vi.spyOn(pdfEntity, 'mergePdf').mockRejectedValue(
      new api.ApiError({
        statusCode: 400,
        code: 'PDF_INVALID_PASSWORD',
        message: 'Password mismatch',
        timestamp: '2026-09-26T00:00:00.000Z',
        path: '/api/v1/pdf/merge',
      }),
    );

    const { container } = render(<PdfToolsPage />);
    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;

    const encryptedFile = new File(
      ['%PDF-1.4\n1 0 obj << /Type /Pages /Count 2 >> endobj\n/Encrypt'],
      'f1.pdf',
      { type: 'application/pdf' },
    );
    const plainFile = await createRealPdfFile('f2.pdf', [300]);

    fireEvent.change(fileInput, { target: { files: [encryptedFile, plainFile] } });

    await waitFor(() => {
      expect(screen.getByText('서버 위임 (qpdf)')).toBeTruthy();
    });

    const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
    fireEvent.click(executeBtn);

    await waitFor(() => {
      expect(mergeSpy).toHaveBeenCalledTimes(1);
      expect(
        screen.getByText(
          '비밀번호가 올바르지 않습니다. 암호를 다시 확인해 주세요.',
        ),
      ).toBeTruthy();
    });
  });

  describe('클라이언트 파일 검증 및 예외 처리 (P0)', () => {
    it('확장자나 MIME 타입이 PDF가 아닌 파일을 선택하면 에러 알림을 띄우고 목록에 추가하지 않아야 한다', () => {
      const { container } = render(<PdfToolsPage />);
      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

      const nonPdfFile = new File(['fake content'], 'test.png', { type: 'image/png' });
      fireEvent.change(fileInput, { target: { files: [nonPdfFile] } });

      expect(
        screen.getByText("'test.png' 파일은 지원되지 않는 형식입니다. PDF 파일만 업로드할 수 있습니다."),
      ).toBeTruthy();
      expect(screen.queryByText('test.png')).toBeNull();
    });

    it('단일 파일 크기가 50MB를 초과하면 거부하고 에러 알림을 띄워야 한다', () => {
      const { container } = render(<PdfToolsPage />);
      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

      const oversizedFile = new File([''], 'oversized.pdf', { type: 'application/pdf' });
      Object.defineProperty(oversizedFile, 'size', {
        value: 51 * 1024 * 1024,
        configurable: true,
      });

      fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

      expect(
        screen.getByText("'oversized.pdf' 파일이 단일 파일 최대 용량(50MB)을 초과했습니다."),
      ).toBeTruthy();
      expect(screen.queryByText('oversized.pdf')).toBeNull();
    });

    it('전체 파일 크기가 100MB를 초과하면 추가 파일을 거부하고 안내 메시지를 표시해야 한다', async () => {
      const { container } = render(<PdfToolsPage />);
      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

      // 60MB 파일 1개
      const file1 = new File([''], 'doc1.pdf', { type: 'application/pdf' });
      Object.defineProperty(file1, 'size', {
        value: 45 * 1024 * 1024,
        configurable: true,
      });

      // 60MB 파일 2개째 (합계 105MB)
      const file2 = new File([''], 'doc2.pdf', { type: 'application/pdf' });
      Object.defineProperty(file2, 'size', {
        value: 45 * 1024 * 1024,
        configurable: true,
      });

      const file3 = new File([''], 'doc3.pdf', { type: 'application/pdf' });
      Object.defineProperty(file3, 'size', {
        value: 20 * 1024 * 1024,
        configurable: true,
      });

      fireEvent.change(fileInput, { target: { files: [file1, file2, file3] } });

      await waitFor(() => {
        expect(
          screen.getByText('전체 업로드 용량(100MB)을 초과할 수 없습니다.'),
        ).toBeTruthy();
      });
    });

    it('유효한 %PDF- 헤더가 없는 손상 파일 선택 시 서버 호출 없이 목록에서 제거하고 에러를 표시해야 한다', async () => {
      const inspectServerSpy = vi.spyOn(pdfEntity, 'inspectPdf');

      const { container } = render(<PdfToolsPage />);
      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

      const corruptFile = new File(['corrupt data'], 'corrupt.pdf', { type: 'application/pdf' });
      fireEvent.change(fileInput, { target: { files: [corruptFile] } });

      await waitFor(() => {
        expect(
          screen.getByText("'corrupt.pdf' 파일이 손상되었거나 유효한 PDF 형식이 아닙니다."),
        ).toBeTruthy();
        expect(screen.queryByText('corrupt.pdf')).toBeNull();
      });
      expect(inspectServerSpy).not.toHaveBeenCalled();
    });
  });

  describe('모드별 작업 실행 및 폼 유효성 검사 (P2)', () => {
    it('split-range 모드에서 페이지 범위를 입력하지 않으면 실행 버튼이 비활성화되고 안내 문구를 표시해야 한다', async () => {
      const { container } = render(<PdfToolsPage />);

      // 범위 분할 탭으로 전환
      const splitRangeTab = screen.getByRole('tab', { name: /범위 분할/ });
      fireEvent.click(splitRangeTab);

      // 파일 1개 등록
      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(['%PDF-1.4 test'], 'test.pdf', { type: 'application/pdf' });
      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(screen.getByText('test.pdf')).toBeTruthy();
      });

      // 범위 미입력 시 안내 문구 및 버튼 비활성화 확인
      expect(
        screen.getByText(/페이지 범위를 입력해주세요/i),
      ).toBeTruthy();

      const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
      expect(executeBtn.hasAttribute('disabled')).toBe(true);
    });

    it('비암호화 ≤20MB split-range 모드에서 유효한 페이지 범위 입력 후 실행 시 서버 호출 없이 로컬에서 추출해야 한다', async () => {
      const splitRangeSpy = vi.spyOn(pdfEntity, 'splitPdfRange');
      const downloadSpy = vi
        .spyOn(api, 'triggerBlobDownload')
        .mockImplementation(() => undefined);

      const { container } = render(<PdfToolsPage />);

      const splitRangeTab = screen.getByRole('tab', { name: /범위 분할/ });
      fireEvent.click(splitRangeTab);

      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      const file = await createRealPdfFile('test.pdf', [100, 200, 300, 400, 500]);
      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(screen.getByText('test.pdf')).toBeTruthy();
      });

      // 페이지 범위 입력
      const rangeInput = screen.getByLabelText(/추출할 페이지 범위/i);
      fireEvent.change(rangeInput, { target: { value: '1-2, 5' } });

      const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
      fireEvent.click(executeBtn);

      await waitFor(() => {
        expect(downloadSpy).toHaveBeenCalledWith(expect.any(Blob), 'extracted.pdf');
      });
      expect(splitRangeSpy).not.toHaveBeenCalled();

      const extractedBlob = downloadSpy.mock.calls[0][0] as Blob;
      const extractedDoc = await PDFDocument.load(
        await readBlobAsUint8Array(extractedBlob),
      );
      expect(extractedDoc.getPageCount()).toBe(3);
    });

    it('비암호화 ≤20MB split-all 모드에서 실행 시 서버 호출 없이 로컬에서 ZIP 파일을 생성·다운로드해야 한다', async () => {
      const splitAllSpy = vi.spyOn(pdfEntity, 'splitPdfAll');
      const downloadSpy = vi
        .spyOn(api, 'triggerBlobDownload')
        .mockImplementation(() => undefined);

      const { container } = render(<PdfToolsPage />);

      const splitAllTab = screen.getByRole('tab', { name: /낱장 분할/ });
      fireEvent.click(splitAllTab);

      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      const file = await createRealPdfFile('test.pdf', [120, 220, 320]);
      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(screen.getByText('test.pdf')).toBeTruthy();
      });

      const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
      fireEvent.click(executeBtn);

      await waitFor(() => {
        expect(downloadSpy).toHaveBeenCalledWith(expect.any(Blob), 'split_pages.zip');
      });
      expect(splitAllSpy).not.toHaveBeenCalled();
    });

    it('unlock 모드에서 비밀번호 없이 실행하면 경고 배너를 띄워야 한다', async () => {
      const { container } = render(<PdfToolsPage />);

      const unlockTab = screen.getByRole('tab', { name: /암호 해제/ });
      fireEvent.click(unlockTab);

      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(['%PDF-1.4 test'], 'locked.pdf', { type: 'application/pdf' });
      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(screen.getByText('locked.pdf')).toBeTruthy();
      });

      const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
      fireEvent.click(executeBtn);

      expect(
        screen.getByText('PDF 잠금을 해제하기 위한 비밀번호를 입력해 주세요.'),
      ).toBeTruthy();
    });

    it('unlock 모드에서 비밀번호 입력 후 실행 시 unlockPdf를 호출해야 한다', async () => {
      const unlockSpy = vi.spyOn(pdfEntity, 'unlockPdf').mockResolvedValueOnce({
        blob: new Blob(['dummy unlocked']),
        filename: 'unlocked.pdf',
      });
      vi.spyOn(api, 'triggerBlobDownload').mockImplementation(() => undefined);

      const { container } = render(<PdfToolsPage />);

      const unlockTab = screen.getByRole('tab', { name: /암호 해제/ });
      fireEvent.click(unlockTab);

      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(
        ['%PDF-1.4\n1 0 obj << /Type /Pages /Count 5 >> endobj\n/Encrypt'],
        'locked.pdf',
        { type: 'application/pdf' },
      );
      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(screen.getByText('locked.pdf')).toBeTruthy();
      });

      // 로컬 inspect 완료(암호화 감지) 후 카드 내 비밀번호 입력 필드 표시 대기
      const passwordInput = await screen.findByPlaceholderText(
        /암호화된 PDF 비밀번호 입력/i,
      );
      fireEvent.change(passwordInput, { target: { value: 'secret123' } });

      const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
      fireEvent.click(executeBtn);

      await waitFor(() => {
        expect(unlockSpy).toHaveBeenCalledWith(file, 'secret123');
        expect(api.triggerBlobDownload).toHaveBeenCalledWith(expect.any(Blob), 'unlocked.pdf');
      });
    });

    it('unlock 모드 설정 패널의 잠금 해제 비밀번호 인풋에 암호를 입력하고 표시 토글 및 실행이 정상 동작해야 한다', async () => {
      const unlockSpy = vi.spyOn(pdfEntity, 'unlockPdf').mockResolvedValueOnce({
        blob: new Blob(['dummy unlocked']),
        filename: 'unlocked.pdf',
      });
      vi.spyOn(api, 'triggerBlobDownload').mockImplementation(() => undefined);

      const { container } = render(<PdfToolsPage />);

      const unlockTab = screen.getByRole('tab', { name: /암호 해제/ });
      fireEvent.click(unlockTab);

      const configPasswordInput = screen.getByLabelText(
        /잠금 해제 비밀번호/i,
      ) as HTMLInputElement;
      expect(configPasswordInput.type).toBe('password');

      // 비밀번호 표시/숨기기 토글 확인
      const toggleBtn = screen.getByRole('button', { name: '비밀번호 표시' });
      fireEvent.click(toggleBtn);
      expect(configPasswordInput.type).toBe('text');

      // 설정 패널에 먼저 비밀번호 입력 후 파일 선택
      fireEvent.change(configPasswordInput, { target: { value: 'panel-pass-99' } });

      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(['%PDF-1.4 test'], 'locked-doc.pdf', { type: 'application/pdf' });
      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(screen.getByText('locked-doc.pdf')).toBeTruthy();
      });

      const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
      fireEvent.click(executeBtn);

      await waitFor(() => {
        expect(unlockSpy).toHaveBeenCalledWith(file, 'panel-pass-99');
        expect(api.triggerBlobDownload).toHaveBeenCalledWith(
          expect.any(Blob),
          'unlocked.pdf',
        );
      });
    });
  });

  describe('ADR-0009 실행 경로 안내, 오프라인 동작 및 서버 위임 폴백', () => {
    it('일반 파일은 브라우저 로컬 (≤20MB), 암호화 파일·암호 해제 모드일 때 서버 위임 (qpdf) 경로 배지를 표시한다', async () => {
      const inspectServerSpy = vi.spyOn(pdfEntity, 'inspectPdf');

      const { container } = render(<PdfToolsPage />);
      expect(screen.getByText('브라우저 로컬 (≤20MB)')).toBeTruthy();

      const fileInput = container.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const encryptedFile = new File(
        ['%PDF-1.4\n1 0 obj << /Type /Pages /Count 4 >> endobj\n/Encrypt'],
        'encrypted.pdf',
        {
          type: 'application/pdf',
        },
      );
      fireEvent.change(fileInput, { target: { files: [encryptedFile] } });

      await waitFor(() => {
        expect(screen.getByText('서버 위임 (qpdf)')).toBeTruthy();
      });
      expect(inspectServerSpy).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('tab', { name: /암호 해제/ }));
      expect(screen.getByText('서버 위임 (qpdf)')).toBeTruthy();
    });

    it('오프라인 상태에서는 서버 위임(unlock·암호화) 실행만 차단하고, 비암호화 ≤20MB 로컬 병합은 정상 실행되어야 한다', async () => {
      const mergeSpy = vi.spyOn(pdfEntity, 'mergePdf');
      const downloadSpy = vi
        .spyOn(api, 'triggerBlobDownload')
        .mockImplementation(() => undefined);
      const originalOnLineDescriptor = Object.getOwnPropertyDescriptor(
        window.navigator,
        'onLine',
      );
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        get: () => false,
      });

      try {
        const { container } = render(<PdfToolsPage />);
        window.dispatchEvent(new Event('offline'));

        const fileInput = container.querySelector(
          'input[type="file"]',
        ) as HTMLInputElement;
        const file1 = await createRealPdfFile('a.pdf', [200]);
        const file2 = await createRealPdfFile('b.pdf', [300]);
        fireEvent.change(fileInput, { target: { files: [file1, file2] } });

        await waitFor(() => {
          expect(screen.getByText('a.pdf')).toBeTruthy();
          expect(screen.getByText('b.pdf')).toBeTruthy();
        });

        const executeBtn = screen.getByRole('button', { name: /작업 실행/i });
        expect(executeBtn.hasAttribute('disabled')).toBe(false);

        fireEvent.click(executeBtn);
        await waitFor(() => {
          expect(downloadSpy).toHaveBeenCalledWith(expect.any(Blob), 'merged.pdf');
        });
        expect(mergeSpy).not.toHaveBeenCalled();

        // unlock(서버 위임 필수) 탭 전환 시 오프라인 차단 확인
        fireEvent.click(screen.getByRole('tab', { name: /암호 해제/ }));
        expect(
          screen.getByText(/오프라인 상태에서는 서버 PDF 처리를 실행할 수 없습니다/),
        ).toBeTruthy();
        expect(
          screen.getByRole('button', { name: /작업 실행/i }).hasAttribute('disabled'),
        ).toBe(true);
      } finally {
        if (originalOnLineDescriptor) {
          Object.defineProperty(
            window.navigator,
            'onLine',
            originalOnLineDescriptor,
          );
        } else {
          Object.defineProperty(window.navigator, 'onLine', {
            configurable: true,
            get: () => true,
          });
        }
        window.dispatchEvent(new Event('online'));
      }
    });

    it('로컬 엔진이 LocalPdfUnsupportedError를 던지면 온라인 상태에서 작업 전체를 서버 API로 위임해야 한다', async () => {
      vi.spyOn(localPdfEngine, 'mergePdfLocally').mockRejectedValueOnce(
        new localPdfEngine.LocalPdfUnsupportedError('unsupported feature'),
      );
      const mergeSpy = vi.spyOn(pdfEntity, 'mergePdf').mockResolvedValueOnce({
        blob: new Blob(['server merged pdf']),
        filename: 'merged.pdf',
      });
      const downloadSpy = vi
        .spyOn(api, 'triggerBlobDownload')
        .mockImplementation(() => undefined);

      const { container } = render(<PdfToolsPage />);
      const fileInput = container.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const f1 = await createRealPdfFile('u1.pdf', [200]);
      const f2 = await createRealPdfFile('u2.pdf', [200]);
      fireEvent.change(fileInput, { target: { files: [f1, f2] } });

      await waitFor(() => {
        expect(screen.getByText('u1.pdf')).toBeTruthy();
      });

      fireEvent.click(screen.getByRole('button', { name: /작업 실행/i }));

      await waitFor(() => {
        expect(mergeSpy).toHaveBeenCalledWith([f1, f2], ['', '']);
        expect(downloadSpy).toHaveBeenCalledWith(expect.any(Blob), 'merged.pdf');
      });
    });

    it('로컬 범위 유효성 검증 오류(LocalPdfValidationError)는 서버로 재시도하지 않고 즉시 오류를 안내해야 한다', async () => {
      const splitRangeSpy = vi.spyOn(pdfEntity, 'splitPdfRange');
      const { container } = render(<PdfToolsPage />);

      fireEvent.click(screen.getByRole('tab', { name: /범위 분할/ }));
      const fileInput = container.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const f1 = await createRealPdfFile('two-page.pdf', [200, 220]);
      fireEvent.change(fileInput, { target: { files: [f1] } });

      await waitFor(() => {
        expect(screen.getByText('two-page.pdf')).toBeTruthy();
      });

      fireEvent.change(screen.getByLabelText(/추출할 페이지 범위/i), {
        target: { value: '1-99' },
      });
      fireEvent.click(screen.getByRole('button', { name: /작업 실행/i }));

      await waitFor(() => {
        expect(
          screen.getByText(/유효하지 않은 페이지 범위입니다/i),
        ).toBeTruthy();
      });
      expect(splitRangeSpy).not.toHaveBeenCalled();
    });
  });

  it('GUEST 모드에서 PDF 작업 완료 시 최근 작업 이력을 localStorage에 기록하지 않고 인메모리만 갱신해야 한다', async () => {
    const mergeSpy = vi.spyOn(pdfEntity, 'mergePdf');
    vi.spyOn(api, 'triggerBlobDownload').mockImplementation(() => undefined);
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');

    const { container } = render(
      <AuthProvider
        initialUser={{
          username: 'guest',
          displayName: '방문자',
          role: 'GUEST',
          groups: ['guests'],
        }}
        initialLoading={false}
      >
        <PdfToolsPage />
      </AuthProvider>,
    );

    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const f1 = await createRealPdfFile('guest1.pdf', [200]);
    const f2 = await createRealPdfFile('guest2.pdf', [300]);

    fireEvent.change(fileInput, { target: { files: [f1, f2] } });
    await waitFor(() => {
      expect(screen.getByText('guest1.pdf')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /작업 실행/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/작업이 완료되어 'merged.pdf' 파일이 다운로드되었습니다/),
      ).toBeTruthy();
    });

    expect(mergeSpy).not.toHaveBeenCalled();
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(getRecentTasks({ memoryOnly: true })[0]?.title).toBe('guest1.pdf');
  });

  it('SortableFileList의 위로/아래로 이동 버튼으로 순서를 변경하면 변경된 파일 순서로 로컬 병합이 수행되어야 한다', async () => {
    const mergeSpy = vi.spyOn(pdfEntity, 'mergePdf');
    const downloadSpy = vi
      .spyOn(api, 'triggerBlobDownload')
      .mockImplementation(() => undefined);

    const { container } = render(<PdfToolsPage />);
    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;

    const firstFile = await createRealPdfFile('first.pdf', [111]);
    const secondFile = await createRealPdfFile('second.pdf', [222, 333]);

    fireEvent.change(fileInput, { target: { files: [firstFile, secondFile] } });
    await waitFor(() => {
      expect(screen.getByText('first.pdf')).toBeTruthy();
      expect(screen.getByText('second.pdf')).toBeTruthy();
    });

    // 두 번째 파일을 첫 번째 위치로 이동
    fireEvent.click(
      screen.getByRole('button', { name: 'second.pdf 위로 이동' }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'PDF 병합하기' }));

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledWith(expect.any(Blob), 'merged.pdf');
    });
    expect(mergeSpy).not.toHaveBeenCalled();

    const mergedBlob = downloadSpy.mock.calls[0][0] as Blob;
    const loaded = await PDFDocument.load(await readBlobAsUint8Array(mergedBlob));
    expect(loaded.getPages().map((p) => p.getWidth())).toEqual([222, 333, 111]);
  });

  it('FixedResultPanel에서 출력 파일명 입력 시 .pdf 확장자가 자동 부착되고 완료 후 다시 다운로드할 수 있어야 한다', async () => {
    const downloadSpy = vi
      .spyOn(api, 'triggerBlobDownload')
      .mockImplementation(() => undefined);

    const { container } = render(<PdfToolsPage />);
    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;

    const f1 = await createRealPdfFile('a.pdf', [200]);
    const f2 = await createRealPdfFile('b.pdf', [300]);
    fireEvent.change(fileInput, { target: { files: [f1, f2] } });

    const filenameInput = (await screen.findByLabelText(
      '출력 파일명',
    )) as HTMLInputElement;
    fireEvent.change(filenameInput, { target: { value: 'quarterly-report' } });
    fireEvent.blur(filenameInput);

    expect(filenameInput.value).toBe('quarterly-report.pdf');

    fireEvent.click(screen.getByRole('button', { name: 'PDF 병합하기' }));

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledWith(
        expect.any(Blob),
        'quarterly-report.pdf',
      );
      expect(
        screen.getByRole('button', { name: '다시 다운로드' }),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: '다시 다운로드' }));
    expect(downloadSpy).toHaveBeenCalledTimes(2);
  });

  it('백엔드 v2 ERR_PDF_* 에러 코드(ERR_PDF_WRONG_PASSWORD, ERR_PDF_PASSWORD_REQUIRED, ERR_PDF_INVALID_RANGE, ERR_PDF_TIMEOUT)를 안내 메시지로 변환해야 한다', async () => {
    vi.spyOn(pdfEntity, 'unlockPdf')
      .mockRejectedValueOnce(
        new api.ApiError({
          status: 422,
          code: 'ERR_PDF_WRONG_PASSWORD',
          detail: 'wrong password',
        }),
      )
      .mockRejectedValueOnce(
        new api.ApiError({
          status: 400,
          code: 'ERR_PDF_PASSWORD_REQUIRED',
          detail: 'password required',
        }),
      )
      .mockRejectedValueOnce(
        new api.ApiError({
          status: 504,
          code: 'ERR_PDF_TIMEOUT',
          detail: 'PDF 처리 시간 초과',
        }),
      );

    const { container } = render(<PdfToolsPage initialMode="unlock" />);
    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const realFile = await createRealPdfFile('locked.pdf', [300]);
    fireEvent.change(fileInput, { target: { files: [realFile] } });

    const passwordInput = await screen.findByLabelText(
      /잠금 해제 비밀번호/i,
    );
    fireEvent.change(passwordInput, { target: { value: 'bad-pw' } });

    const runBtn = screen.getByRole('button', { name: /작업 실행/i });

    fireEvent.click(runBtn);
    await waitFor(() => {
      expect(
        screen.getByText(/비밀번호가 올바르지 않습니다/),
      ).toBeTruthy();
    });

    fireEvent.click(runBtn);
    await waitFor(() => {
      expect(
        screen.getByText(/암호화된 PDF 파일입니다/),
      ).toBeTruthy();
    });

    fireEvent.click(runBtn);
    await waitFor(() => {
      expect(screen.getByText('PDF 처리 시간 초과')).toBeTruthy();
    });

    // 범위 분할 서버 위임 시 ERR_PDF_INVALID_RANGE 매핑 확인
    vi.spyOn(localPdfEngine, 'splitPdfRangeLocally').mockRejectedValueOnce(
      new localPdfEngine.LocalPdfUnsupportedError('unsupported'),
    );
    vi.spyOn(pdfEntity, 'splitPdfRange').mockRejectedValueOnce(
      new api.ApiError({
        status: 400,
        code: 'ERR_PDF_INVALID_RANGE',
        detail: 'invalid range',
      }),
    );

    fireEvent.click(screen.getByRole('tab', { name: /범위 분할/ }));
    const rangeInput = await screen.findByLabelText(/추출할 페이지 범위/i);
    fireEvent.change(rangeInput, { target: { value: '1-2' } });
    const splitFileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    fireEvent.change(splitFileInput, { target: { files: [realFile] } });
    await waitFor(() => {
      expect(screen.getByText('locked.pdf')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /작업 실행/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/유효하지 않은 페이지 범위입니다/),
      ).toBeTruthy();
    });
  });
});


