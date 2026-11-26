import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as client from '../../../shared/api/client';
import {
  inspectPdf,
  unlockPdf,
  mergePdf,
  splitPdfRange,
  splitPdfAll,
} from './pdfApi';

describe('pdf api module (v2 /api/v1/tools/pdf/*)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const dummyFile = new File(['%PDF-1.4 dummy'], 'sample.pdf', {
    type: 'application/pdf',
  });

  it('inspectPdf 호출 시 단일/다중 파일 모두 FormData의 files와 passwords 배열로 전송해야 한다', async () => {
    const postSpy = vi.spyOn(client, 'postFormData').mockResolvedValue({
      items: [
        { index: 0, name: 'sample.pdf', pageCount: 10, encrypted: true },
      ],
    });

    const res = await inspectPdf(dummyFile, 'secret123');

    expect(postSpy).toHaveBeenCalledWith(
      '/api/v1/tools/pdf/inspect',
      expect.any(FormData),
      undefined,
    );
    const sentForm = postSpy.mock.calls[0]?.[1] as FormData;
    expect(sentForm.getAll('files')).toHaveLength(1);
    expect(sentForm.get('file')).toBeNull();
    expect(sentForm.get('passwords')).toBe(JSON.stringify(['secret123']));
    expect(sentForm.get('password')).toBeNull();
    expect(res).toEqual({
      items: [{ index: 0, name: 'sample.pdf', pageCount: 10, encrypted: true }],
    });
  });

  it('unlockPdf 호출 시 /api/v1/tools/pdf/unlock으로 files와 passwords 배열을 전송해야 한다', async () => {
    const mockBlob = new Blob(['unlocked content']);
    const downloadSpy = vi.spyOn(client, 'downloadBlob').mockResolvedValue({
      blob: mockBlob,
      filename: 'unlocked.pdf',
    });

    const res = await unlockPdf(dummyFile, 'pw');

    expect(downloadSpy).toHaveBeenCalledWith(
      '/api/v1/tools/pdf/unlock',
      expect.any(FormData),
      'unlocked.pdf',
      undefined,
    );
    const sentForm = downloadSpy.mock.calls[0]?.[1] as FormData;
    expect(sentForm.getAll('files')).toHaveLength(1);
    expect(sentForm.get('file')).toBeNull();
    expect(sentForm.get('passwords')).toBe(JSON.stringify(['pw']));
    expect(res.filename).toBe('unlocked.pdf');
  });

  it('mergePdf 호출 시 /api/v1/tools/pdf/merge로 복수 files와 길이 맞춘 JSON passwords를 전송해야 한다', async () => {
    const file2 = new File(['%PDF-1.4 dummy 2'], 'sample2.pdf', {
      type: 'application/pdf',
    });
    const downloadSpy = vi.spyOn(client, 'downloadBlob').mockResolvedValue({
      blob: new Blob(['merged content']),
      filename: 'merged.pdf',
    });

    await mergePdf([dummyFile, file2], ['pw1']);

    expect(downloadSpy).toHaveBeenCalledWith(
      '/api/v1/tools/pdf/merge',
      expect.any(FormData),
      'merged.pdf',
      undefined,
    );
    const sentForm = downloadSpy.mock.calls[0]?.[1] as FormData;
    expect(sentForm.getAll('files')).toHaveLength(2);
    expect(sentForm.get('passwords')).toBe(JSON.stringify(['pw1', '']));
  });

  it('splitPdfRange 호출 시 /api/v1/tools/pdf/split으로 files, 단수 range, passwords를 전송해야 한다', async () => {
    const downloadSpy = vi.spyOn(client, 'downloadBlob').mockResolvedValue({
      blob: new Blob(['split range content']),
      filename: 'extracted.pdf',
    });

    await splitPdfRange(dummyFile, '1-3, 5', 'pw');

    expect(downloadSpy).toHaveBeenCalledWith(
      '/api/v1/tools/pdf/split',
      expect.any(FormData),
      'extracted.pdf',
      undefined,
    );
    const sentForm = downloadSpy.mock.calls[0]?.[1] as FormData;
    expect(sentForm.getAll('files')).toHaveLength(1);
    expect(sentForm.get('range')).toBe('1-3, 5');
    expect(sentForm.get('ranges')).toBeNull();
    expect(sentForm.get('passwords')).toBe(JSON.stringify(['pw']));
  });

  it('splitPdfAll 호출 시 /api/v1/tools/pdf/split/all 엔드포인트로 files와 passwords를 전송해야 한다', async () => {
    const downloadSpy = vi.spyOn(client, 'downloadBlob').mockResolvedValue({
      blob: new Blob(['zip content']),
      filename: 'split-pages.zip',
    });

    await splitPdfAll(dummyFile, 'pw');

    expect(downloadSpy).toHaveBeenCalledWith(
      '/api/v1/tools/pdf/split/all',
      expect.any(FormData),
      'split-pages.zip',
      undefined,
    );
    const sentForm = downloadSpy.mock.calls[0]?.[1] as FormData;
    expect(sentForm.getAll('files')).toHaveLength(1);
    expect(sentForm.get('passwords')).toBe(JSON.stringify(['pw']));
  });
});
