import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { LocalPdfCorruptedError, readBlobAsUint8Array } from './localPdfInspector';
import {
  LocalPdfUnsupportedError,
  LocalPdfValidationError,
  mergePdfLocally,
  parsePdfPageRange,
  splitPdfAllLocally,
  splitPdfRangeLocally,
} from './localPdfEngine';

async function createSamplePdfFile(
  name: string,
  pageWidths: number[],
): Promise<File> {
  const doc = await PDFDocument.create();
  for (const width of pageWidths) {
    doc.addPage([width, 400]);
  }
  const bytes = await doc.save();
  return new File([new Uint8Array(bytes)], name, { type: 'application/pdf' });
}

describe('localPdfEngine (pdf-lib)', () => {
  describe('parsePdfPageRange', () => {
    it('단일 페이지와 구간 문자열을 0-based 인덱스 배열로 정확히 파싱한다', () => {
      expect(parsePdfPageRange('1-3, 5', 6)).toEqual([0, 1, 2, 4]);
      expect(parsePdfPageRange('2-2, 4', 4)).toEqual([1, 3]);
    });

    it('범위 초과·역순·비정상 문자열 입력 시 LocalPdfValidationError(PDF_INVALID_PAGE_RANGE)를 던진다', () => {
      expect(() => parsePdfPageRange('', 5)).toThrow(LocalPdfValidationError);
      expect(() => parsePdfPageRange('1-9', 5)).toThrow(LocalPdfValidationError);
      expect(() => parsePdfPageRange('4-2', 5)).toThrow(LocalPdfValidationError);
      expect(() => parsePdfPageRange('0', 5)).toThrow(LocalPdfValidationError);
      expect(() => parsePdfPageRange('abc', 5)).toThrow(LocalPdfValidationError);

      try {
        parsePdfPageRange('1-6', 5);
      } catch (err) {
        expect(err).toBeInstanceOf(LocalPdfValidationError);
        expect((err as LocalPdfValidationError).code).toBe(
          'PDF_INVALID_PAGE_RANGE',
        );
      }
    });
  });

  it('mergePdfLocally는 비암호화 PDF 파일들을 순서대로 병합해 유효한 PDF Blob을 생성한다', async () => {
    const fileA = await createSamplePdfFile('a.pdf', [200, 220]);
    const fileB = await createSamplePdfFile('b.pdf', [300, 320, 340]);

    const result = await mergePdfLocally([fileA, fileB]);
    expect(result.filename).toBe('merged.pdf');
    expect(result.blob.type).toBe('application/pdf');

    const loaded = await PDFDocument.load(await readBlobAsUint8Array(result.blob));
    expect(loaded.getPageCount()).toBe(5);
    expect(loaded.getPages().map((p) => p.getWidth())).toEqual([
      200, 220, 300, 320, 340,
    ]);
  });

  it('splitPdfRangeLocally는 지정한 페이지 구간만 추출한 새 PDF Blob을 반환한다', async () => {
    const file = await createSamplePdfFile('source.pdf', [100, 200, 300, 400, 500]);

    const result = await splitPdfRangeLocally(file, '1-2, 5');
    expect(result.filename).toBe('extracted.pdf');
    expect(result.blob.type).toBe('application/pdf');

    const loaded = await PDFDocument.load(await readBlobAsUint8Array(result.blob));
    expect(loaded.getPageCount()).toBe(3);
    expect(loaded.getPages().map((p) => p.getWidth())).toEqual([100, 200, 500]);

    await expect(splitPdfRangeLocally(file, '1-9')).rejects.toBeInstanceOf(
      LocalPdfValidationError,
    );
  });

  it('splitPdfAllLocally는 모든 페이지를 개별 PDF로 분할해 PKZIP 아카이브 Blob을 생성한다', async () => {
    const file = await createSamplePdfFile('report.pdf', [150, 250, 350]);

    const result = await splitPdfAllLocally(file);
    expect(result.filename).toBe('split_pages.zip');
    expect(result.blob.type).toBe('application/zip');

    const zipBytes = await readBlobAsUint8Array(result.blob);
    // PKZIP Local File Header signature: 50 4B 03 04
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);

    const zipAscii = new TextDecoder('latin1').decode(zipBytes);
    expect(zipAscii).toContain('report_page_1.pdf');
    expect(zipAscii).toContain('report_page_2.pdf');
    expect(zipAscii).toContain('report_page_3.pdf');
  });

  it('손상된 PDF 바이트 입력 시 LocalPdfCorruptedError를 던지고 서버 위임 예외와 구분한다', async () => {
    const brokenFile = new File(['%PDF-1.4\nbroken stream'], 'broken.pdf', {
      type: 'application/pdf',
    });

    await expect(splitPdfAllLocally(brokenFile)).rejects.toBeInstanceOf(
      LocalPdfCorruptedError,
    );
    await expect(splitPdfAllLocally(brokenFile)).rejects.not.toBeInstanceOf(
      LocalPdfUnsupportedError,
    );
  });
});
