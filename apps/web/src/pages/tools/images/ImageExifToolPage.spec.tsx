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
import * as downloadApi from '../../../shared/api/download';
import { ImageExifToolPage } from './ImageExifToolPage';

function renderPage(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <ToastProvider>{ui}</ToastProvider>
    </MemoryRouter>,
  );
}

describe('ImageExifToolPage (SCR-056)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('샘플 JPEG 불러오기 시 GPS 경고·카메라 태그를 표시하고 무손실 EXIF 제거 다운로드를 실행해야 한다', () => {
    const downloadSpy = vi
      .spyOn(downloadApi, 'triggerBlobDownload')
      .mockImplementation(() => undefined);

    renderPage(<ImageExifToolPage />);

    expect(
      screen.getByRole('heading', { name: 'EXIF 조회·제거' }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getAllByRole('button', { name: '샘플 JPEG로 체험' })[0],
    );

    expect(screen.getByText('GPS 위치 정보 노출 주의')).toBeTruthy();
    expect(screen.getByText('Canon')).toBeTruthy();
    expect(screen.getByText('EOS R6 Mark II')).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'EXIF 제거 후 무손실 다운로드' }),
    );

    expect(downloadSpy).toHaveBeenCalledTimes(1);
    const [blobArg, filenameArg] = downloadSpy.mock.calls[0] ?? [];
    expect(blobArg).toBeInstanceOf(Blob);
    expect((blobArg as Blob).type).toBe('image/jpeg');
    expect(filenameArg).toBe('sample-photo-with-gps_no_exif.jpg');

    expect(screen.getByText('무손실 EXIF 제거 완료')).toBeTruthy();
    expect(
      screen.getByText('이 이미지에는 EXIF 메타데이터가 없습니다'),
    ).toBeTruthy();
  });

  it('JPEG가 아닌 PNG 파일 선택 시 비지원 포맷 안내를 표시해야 한다', async () => {
    const { container } = renderPage(<ImageExifToolPage />);

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pngFile = new File([pngBytes], 'diagram.png', { type: 'image/png' });

    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).toBeTruthy();

    if (fileInput) {
      fireEvent.change(fileInput, { target: { files: [pngFile] } });
    }

    await waitFor(() => {
      expect(screen.getByText('지원하지 않는 파일 형식')).toBeTruthy();
    });
    expect(screen.getByText('비지원 포맷')).toBeTruthy();
  });
});
