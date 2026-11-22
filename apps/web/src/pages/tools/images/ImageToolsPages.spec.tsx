import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../../shared/ui';
import * as imageWorkerClient from '../../../features/image-tools/imageWorkerClient';
import * as downloadApi from '../../../shared/api/download';
import { createSamplePngBytes } from '../../../features/image-tools';
import { ImageCompressToolPage } from './ImageCompressToolPage';
import { ImageResizeToolPage } from './ImageResizeToolPage';
import { ImageConvertToolPage } from './ImageConvertToolPage';

function renderPage(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <ToastProvider>{ui}</ToastProvider>
    </MemoryRouter>,
  );
}

describe('Image Processing Tools Pages (SCR-053 ~ SCR-055)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('ImageCompressToolPage는 손실 압축 실행·절감률 표기·다중 ZIP 다운로드 및 비이미지 거부를 처리해야 한다', async () => {
    const smallOut = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer;
    const processSpy = vi
      .spyOn(imageWorkerClient, 'processImageLocally')
      .mockResolvedValue({
        buffer: smallOut,
        blob: new Blob([smallOut], { type: 'image/png' }),
        actualMime: 'image/png',
        width: 16,
        height: 16,
        fallbackUsed: false,
        fallbackWarning: null,
      });
    const downloadSpy = vi
      .spyOn(downloadApi, 'triggerBlobDownload')
      .mockImplementation(() => undefined);

    const { container } = renderPage(<ImageCompressToolPage />);

    // 샘플 이미지 2개 추가 -> 다중 ZIP 다운로드 경로 확인
    fireEvent.click(
      screen.getAllByRole('button', { name: '샘플 이미지로 체험' })[0],
    );
    fireEvent.click(
      screen.getAllByRole('button', { name: '샘플 이미지로 체험' })[0],
    );

    // 잘못된 파일(PDF 매직바이트) 업로드 차단 확인
    const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'bad.jpg', {
      type: 'image/jpeg',
    });
    const fileInput = container.querySelector('input[type="file"]');
    if (fileInput) {
      fireEvent.change(fileInput, { target: { files: [pdfFile] } });
    }
    await waitFor(
      () => {
        expect(screen.getByText('처리 불가')).toBeTruthy();
      },
      { timeout: 3000 },
    );

    fireEvent.click(screen.getByRole('button', { name: '이미지 압축 실행' }));

    await waitFor(
      () => {
        expect(processSpy).toHaveBeenCalledTimes(2);
      },
      { timeout: 3000 },
    );

    const zipBtn = await screen.findByRole(
      'button',
      { name: '일괄 ZIP 다운로드 (2)' },
      { timeout: 3000 },
    );
    fireEvent.click(zipBtn);

    expect(downloadSpy).toHaveBeenCalledTimes(1);
    const [zipBlob, zipName] = downloadSpy.mock.calls[0] ?? [];
    expect((zipBlob as Blob).type).toBe('application/zip');
    expect(zipName).toBe('compressed-images.zip');
  }, 15000);

  it('ImageResizeToolPage는 비율 잠금 동기화 및 크기 조절 실행 다운로드를 지원해야 한다', async () => {
    const outBuf = new Uint8Array([1, 2, 3, 4]).buffer;
    const processSpy = vi
      .spyOn(imageWorkerClient, 'processImageLocally')
      .mockResolvedValue({
        buffer: outBuf,
        blob: new Blob([outBuf], { type: 'image/png' }),
        actualMime: 'image/png',
        width: 320,
        height: 180,
        fallbackUsed: false,
        fallbackWarning: null,
      });
    const downloadSpy = vi
      .spyOn(downloadApi, 'triggerBlobDownload')
      .mockImplementation(() => undefined);

    const { container } = renderPage(<ImageResizeToolPage />);

    // 16x16 샘플 추가 후 800px 프리셋 클릭 시 세로도 800px로 동기화되는지 확인
    fireEvent.click(
      screen.getAllByRole('button', { name: '샘플 이미지로 체험' })[0],
    );

    fireEvent.click(screen.getByRole('button', { name: '800px' }));
    const heightInput = screen.getByLabelText('세로 높이') as HTMLInputElement;
    expect(heightInput.value).toBe('800');

    // 또한 실제 PNG Blob 파일 업로드도 동작하는지 확인
    const pngFile = new File([createSamplePngBytes()], 'extra.png', {
      type: 'image/png',
    });
    const fileInput = container.querySelector('input[type="file"]');
    if (fileInput) {
      fireEvent.change(fileInput, { target: { files: [pngFile] } });
    }
    await waitFor(
      () => {
        expect(screen.getByText('extra.png')).toBeTruthy();
      },
      { timeout: 3000 },
    );

    fireEvent.click(screen.getByRole('button', { name: '크기 조절 실행' }));

    await waitFor(
      () => {
        expect(processSpy).toHaveBeenCalledTimes(2);
      },
      { timeout: 3000 },
    );

    const downloadBtn = await screen.findByRole(
      'button',
      { name: '일괄 ZIP 다운로드 (2)' },
      { timeout: 3000 },
    );
    fireEvent.click(downloadBtn);
    expect(downloadSpy).toHaveBeenCalledTimes(1);
  }, 15000);

  it('ImageConvertToolPage는 JPEG 투명 배경 채움색, AVIF 안내 및 변환 실행을 지원해야 한다', async () => {
    const outBuf = new Uint8Array([9, 8, 7]).buffer;
    const processSpy = vi
      .spyOn(imageWorkerClient, 'processImageLocally')
      .mockResolvedValue({
        buffer: outBuf,
        blob: new Blob([outBuf], { type: 'image/jpeg' }),
        actualMime: 'image/jpeg',
        width: 16,
        height: 16,
        fallbackUsed: false,
        fallbackWarning: null,
      });

    renderPage(<ImageConvertToolPage />);

    // AVIF 탭 선택 시 안내 콜아웃 노출 확인
    fireEvent.click(screen.getByRole('tab', { name: 'AVIF' }));
    expect(screen.getByText('AVIF 브라우저 인코딩 안내')).toBeTruthy();

    // JPEG 탭 선택 시 투명 배경 채움색 컨트롤 노출 확인
    fireEvent.click(screen.getByRole('tab', { name: 'JPEG' }));
    expect(screen.getByText('투명 배경 채움색 (JPEG)')).toBeTruthy();

    fireEvent.click(
      screen.getAllByRole('button', { name: '샘플 이미지로 체험' })[0],
    );

    fireEvent.click(screen.getByRole('button', { name: '검정' }));
    fireEvent.click(screen.getByRole('button', { name: '포맷 변환 실행' }));

    await waitFor(() => {
      expect(processSpy).toHaveBeenCalledTimes(1);
    });
    expect(processSpy.mock.calls[0]?.[1]).toMatchObject({
      sourceFormat: 'png',
      targetFormat: 'jpeg',
      backgroundColor: '#000000',
    });
  });
});
