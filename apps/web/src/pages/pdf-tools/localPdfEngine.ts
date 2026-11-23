import { createStoreZipBlob, type ZipEntryInput } from '../../shared/utils/zipArchive';
import {
  LocalPdfCorruptedError,
  readBlobAsUint8Array,
} from './localPdfInspector';

export type LocalPdfValidationCode =
  | 'PDF_INVALID_PAGE_RANGE'
  | 'PDF_MIN_FILE_COUNT_NOT_MET';

export class LocalPdfValidationError extends Error {
  readonly code: LocalPdfValidationCode;

  constructor(code: LocalPdfValidationCode, message: string) {
    super(message);
    this.name = 'LocalPdfValidationError';
    this.code = code;
  }
}

export class LocalPdfUnsupportedError extends Error {
  readonly code = 'PDF_LOCAL_UNSUPPORTED';

  constructor(
    message = '브라우저 로컬 엔진에서 지원하지 않는 PDF 구조가 포함되어 서버 qpdf 엔진으로 위임합니다.',
  ) {
    super(message);
    this.name = 'LocalPdfUnsupportedError';
  }
}

async function loadPdfLib() {
  return import('pdf-lib');
}

/**
 * 1-based 페이지 범위 문자열(예: "1-3, 5")을 0-based 페이지 인덱스 목록으로 파싱합니다.
 */
export function parsePdfPageRange(
  rangeInput: string,
  totalPages: number,
): number[] {
  const trimmed = rangeInput.trim();
  if (!trimmed) {
    throw new LocalPdfValidationError(
      'PDF_INVALID_PAGE_RANGE',
      '추출할 페이지 범위를 입력해 주세요. (예: 1-3, 5)',
    );
  }

  const tokens = trimmed.split(',').map((token) => token.trim());
  if (tokens.some((token) => token.length === 0)) {
    throw new LocalPdfValidationError(
      'PDF_INVALID_PAGE_RANGE',
      `유효하지 않은 페이지 범위 형식입니다: '${rangeInput}'`,
    );
  }

  const indices: number[] = [];

  for (const token of tokens) {
    if (token.includes('-')) {
      const bounds = token.split('-').map((part) => part.trim());
      if (
        bounds.length !== 2 ||
        !/^\d+$/.test(bounds[0]) ||
        !/^\d+$/.test(bounds[1])
      ) {
        throw new LocalPdfValidationError(
          'PDF_INVALID_PAGE_RANGE',
          `올바르지 않은 페이지 구간입니다: '${token}'`,
        );
      }

      const start = Number.parseInt(bounds[0], 10);
      const end = Number.parseInt(bounds[1], 10);

      if (start <= 0 || end > totalPages || start > end) {
        throw new LocalPdfValidationError(
          'PDF_INVALID_PAGE_RANGE',
          `페이지 범위(${start}-${end})가 전체 페이지 수(1-${totalPages})를 벗어났습니다.`,
        );
      }

      for (let page = start; page <= end; page += 1) {
        indices.push(page - 1);
      }
      continue;
    }

    if (!/^\d+$/.test(token)) {
      throw new LocalPdfValidationError(
        'PDF_INVALID_PAGE_RANGE',
        `올바르지 않은 페이지 번호입니다: '${token}'`,
      );
    }

    const pageNumber = Number.parseInt(token, 10);
    if (pageNumber <= 0 || pageNumber > totalPages) {
      throw new LocalPdfValidationError(
        'PDF_INVALID_PAGE_RANGE',
        `페이지 번호(${pageNumber})가 전체 페이지 수(1-${totalPages})를 벗어났습니다.`,
      );
    }

    indices.push(pageNumber - 1);
  }

  if (indices.length === 0) {
    throw new LocalPdfValidationError(
      'PDF_INVALID_PAGE_RANGE',
      '선택된 페이지가 없습니다.',
    );
  }

  return indices;
}

function classifyPdfLoadError(file: File, err: unknown): Error {
  const errName = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);

  if (errName === 'EncryptedPDFError' || /encrypted/i.test(msg)) {
    return new LocalPdfUnsupportedError(
      '암호화된 PDF가 포함되어 서버 qpdf 엔진으로 위임합니다.',
    );
  }

  if (/unsupported|xfa|jbig2|jpeg2000|crypt|unknown filter/i.test(msg)) {
    return new LocalPdfUnsupportedError(
      '브라우저 로컬 엔진에서 지원하지 않는 PDF 구조가 포함되어 서버로 위임합니다.',
    );
  }

  if (
    err instanceof TypeError ||
    /failed to parse|no pdf header|missing|expected|invalid|eof|xref|trailer|corrupt|startxref|catalog|pages/i.test(
      msg,
    )
  ) {
    return new LocalPdfCorruptedError(
      `'${file.name}' 파일이 손상되었거나 유효한 PDF 형식이 아닙니다.`,
    );
  }

  return new LocalPdfUnsupportedError(
    `로컬 PDF 처리 중 서버 위임이 필요한 구조가 감지되었습니다: ${msg}`,
  );
}

async function loadLocalPdfDocument(file: File) {
  const { PDFDocument } = await loadPdfLib();
  const bytes = await readBlobAsUint8Array(file);

  try {
    const doc = await PDFDocument.load(bytes);
    doc.getPageCount();
    return doc;
  } catch (err: unknown) {
    throw classifyPdfLoadError(file, err);
  }
}

/**
 * 비암호화 PDF 파일들을 브라우저 로컬(`pdf-lib`)에서 순서대로 병합합니다.
 */
export async function mergePdfLocally(
  files: File[],
): Promise<{ blob: Blob; filename: string }> {
  if (files.length < 2) {
    throw new LocalPdfValidationError(
      'PDF_MIN_FILE_COUNT_NOT_MET',
      '병합을 위해 최소 2개 이상의 PDF 파일이 필요합니다.',
    );
  }

  const { PDFDocument } = await loadPdfLib();
  const mergedDoc = await PDFDocument.create();

  for (const file of files) {
    const srcDoc = await loadLocalPdfDocument(file);
    const copiedPages = await mergedDoc.copyPages(srcDoc, srcDoc.getPageIndices());
    for (const page of copiedPages) {
      mergedDoc.addPage(page);
    }
  }

  const savedBytes = await mergedDoc.save();
  return {
    blob: new Blob([new Uint8Array(savedBytes)], { type: 'application/pdf' }),
    filename: 'merged.pdf',
  };
}

/**
 * 단일 비암호화 PDF에서 지정한 페이지 범위를 브라우저 로컬(`pdf-lib`)에서 추출합니다.
 */
export async function splitPdfRangeLocally(
  file: File,
  rangeInput: string,
): Promise<{ blob: Blob; filename: string }> {
  const { PDFDocument } = await loadPdfLib();
  const srcDoc = await loadLocalPdfDocument(file);
  const targetIndices = parsePdfPageRange(rangeInput, srcDoc.getPageCount());

  const extractedDoc = await PDFDocument.create();
  const copiedPages = await extractedDoc.copyPages(srcDoc, targetIndices);
  for (const page of copiedPages) {
    extractedDoc.addPage(page);
  }

  const savedBytes = await extractedDoc.save();
  return {
    blob: new Blob([new Uint8Array(savedBytes)], { type: 'application/pdf' }),
    filename: 'extracted.pdf',
  };
}

/**
 * 단일 비암호화 PDF의 모든 페이지를 1장 단위 PDF로 분할해 PKZIP STORE ZIP 아카이브로 반환합니다.
 */
export async function splitPdfAllLocally(
  file: File,
): Promise<{ blob: Blob; filename: string }> {
  const { PDFDocument } = await loadPdfLib();
  const srcDoc = await loadLocalPdfDocument(file);
  const pageCount = srcDoc.getPageCount();

  if (pageCount === 0) {
    throw new LocalPdfCorruptedError(
      `'${file.name}' 파일에 분할할 유효 페이지가 없습니다.`,
    );
  }

  const stem = file.name.replace(/\.pdf$/i, '').trim() || 'document';
  const padWidth = Math.max(1, String(pageCount).length);
  const entries: ZipEntryInput[] = [];

  for (let index = 0; index < pageCount; index += 1) {
    const pageDoc = await PDFDocument.create();
    const [copiedPage] = await pageDoc.copyPages(srcDoc, [index]);
    pageDoc.addPage(copiedPage);

    const pageBytes = await pageDoc.save();
    const pageLabel = String(index + 1).padStart(padWidth, '0');
    entries.push({
      name: `${stem}_page_${pageLabel}.pdf`,
      data: new Uint8Array(pageBytes),
    });
  }

  return {
    blob: createStoreZipBlob(entries),
    filename: 'split_pages.zip',
  };
}
