export interface LocalPdfInspectResult {
  isEncrypted: boolean;
  pageCount?: number;
}

export class LocalPdfCorruptedError extends Error {
  readonly code = 'PDF_FILE_CORRUPTED';

  constructor(message = '유효한 PDF 헤더(%PDF-)를 찾을 수 없습니다.') {
    super(message);
    this.name = 'LocalPdfCorruptedError';
  }
}

export async function readBlobAsUint8Array(file: Blob): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  if (typeof FileReader !== 'undefined') {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result instanceof ArrayBuffer) {
          resolve(reader.result);
        } else {
          reject(new LocalPdfCorruptedError());
        }
      };
      reader.onerror = () => reject(reader.error ?? new LocalPdfCorruptedError());
      reader.readAsArrayBuffer(file);
    });
    return new Uint8Array(buffer);
  }
  const buffer = await new Response(file).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * 바이너리를 Latin-1 문자열로 변환해 PDF 키워드(/Encrypt, /Pages, /Count 등)를 판독한다.
 */
function decodeLatin1(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('latin1').decode(bytes);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function estimatePageCount(ascii: string): number | undefined {
  const pagesCountMatches = [
    ...ascii.matchAll(/\/Type\s*\/Pages\b[\s\S]{0,240}?\/Count\s+(\d+)/g),
  ];
  if (pagesCountMatches.length > 0) {
    let maxCount = 0;
    for (const match of pagesCountMatches) {
      const value = Number.parseInt(match[1], 10);
      if (Number.isFinite(value) && value > maxCount) {
        maxCount = value;
      }
    }
    if (maxCount > 0) {
      return maxCount;
    }
  }

  const pageMatches = ascii.match(/\/Type\s*\/Page\b(?!s)/g);
  if (pageMatches && pageMatches.length > 0) {
    return pageMatches.length;
  }

  return undefined;
}

/**
 * 서버 업로드 없이 브라우저 로컬에서 PDF 시그니처(%PDF-), 암호화(/Encrypt), 페이지 수를 검사한다. (ADR-0009)
 */
export async function inspectPdfLocally(
  file: File,
): Promise<LocalPdfInspectResult> {
  const bytes = await readBlobAsUint8Array(file);
  if (bytes.byteLength === 0) {
    throw new LocalPdfCorruptedError('빈 파일은 올바른 PDF 문서가 아닙니다.');
  }

  const headerSlice = bytes.subarray(0, Math.min(bytes.byteLength, 1024));
  const headerAscii = decodeLatin1(headerSlice);
  if (!headerAscii.includes('%PDF-')) {
    throw new LocalPdfCorruptedError();
  }

  const fullAscii = decodeLatin1(bytes);
  const isEncrypted = /\/Encrypt\b/.test(fullAscii);
  const pageCount = estimatePageCount(fullAscii);

  return {
    isEncrypted,
    ...(pageCount !== undefined ? { pageCount } : {}),
  };
}
