/**
 * @fileoverview 이미지 매직바이트 검증, 파일 크기 제한, 헤더 해상도 추출, 리사이즈 치수·용량 절감률 계산 순수 유틸 (SCR-053~055, FN-013).
 */

import { sanitizeFilename } from '../../shared/api/download';

export type SupportedImageFormat = 'jpeg' | 'png' | 'webp' | 'avif';

export const MAX_IMAGE_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50MB

export const IMAGE_MIME_BY_FORMAT: Record<SupportedImageFormat, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

export const IMAGE_EXT_BY_FORMAT: Record<SupportedImageFormat, string> = {
  jpeg: '.jpg',
  png: '.png',
  webp: '.webp',
  avif: '.avif',
};

export const IMAGE_FORMAT_LABEL: Record<SupportedImageFormat, string> = {
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  avif: 'AVIF',
};

export interface ImageValidationResult {
  valid: boolean;
  format: SupportedImageFormat | null;
  error: string | null;
}

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface ImageSavingsStats {
  savedBytes: number;
  savedPercent: number;
  isSmaller: boolean;
}

/**
 * 브라우저 호환 안전 File → ArrayBuffer 읽기 유틸
 */
export async function readImageFileBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('이미지 파일을 읽을 수 없습니다.'));
      }
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error('이미지 파일 읽기에 실패했습니다.'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * 바이너리 시그니처(매직바이트)로 실제 이미지 포맷을 판별합니다.
 */
export function detectImageFormatByMagicBytes(
  buffer: ArrayBuffer,
): SupportedImageFormat | null {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 4) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return 'webp';
  }

  // AVIF (ISO Base Media File Format: ....ftyp + avif / avis / mif1)
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 && // f
    bytes[5] === 0x74 && // t
    bytes[6] === 0x79 && // y
    bytes[7] === 0x70 // p
  ) {
    const scanEnd = Math.min(bytes.length, 64);
    let boxAscii = '';
    for (let i = 8; i < scanEnd; i += 1) {
      boxAscii += String.fromCharCode(bytes[i]);
    }
    if (
      boxAscii.includes('avif') ||
      boxAscii.includes('avis') ||
      boxAscii.includes('mif1')
    ) {
      return 'avif';
    }
  }

  return null;
}

/**
 * Worker에 전달하기 전 파일 크기 및 매직바이트 유효성을 검사합니다.
 */
export function validateImageBuffer(
  buffer: ArrayBuffer,
  filename: string,
  fileSizeBytes: number = buffer.byteLength,
): ImageValidationResult {
  if (fileSizeBytes === 0 || buffer.byteLength === 0) {
    return {
      valid: false,
      format: null,
      error: `"${filename}" 파일이 비어 있습니다.`,
    };
  }

  if (fileSizeBytes > MAX_IMAGE_FILE_SIZE_BYTES) {
    return {
      valid: false,
      format: null,
      error: `"${filename}" 파일 크기가 50MB 제한을 초과했습니다.`,
    };
  }

  const format = detectImageFormatByMagicBytes(buffer);
  if (!format) {
    return {
      valid: false,
      format: null,
      error: '지원하지 않는 파일 형식이거나 손상된 이미지입니다. (지원 포맷: JPEG, PNG, WebP, AVIF)',
    };
  }

  return {
    valid: true,
    format,
    error: null,
  };
}

/**
 * PNG/JPEG/WebP 바이너리 헤더에서 디코딩 없이 즉시 가로·세로 해상도를 읽어옵니다.
 */
export function readImageHeaderDimensions(
  buffer: ArrayBuffer,
  format: SupportedImageFormat,
): ImageDimensions | null {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  if (format === 'png') {
    if (
      bytes.length >= 24 &&
      bytes[12] === 0x49 &&
      bytes[13] === 0x48 &&
      bytes[14] === 0x44 &&
      bytes[15] === 0x52
    ) {
      const width = view.getUint32(16, false);
      const height = view.getUint32(20, false);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    return null;
  }

  if (format === 'jpeg') {
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      let pos = offset;
      while (pos < bytes.length && bytes[pos] === 0xff) {
        pos += 1;
      }
      if (pos >= bytes.length) break;
      const marker = bytes[pos];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset = pos + 1;
        continue;
      }
      if (pos + 2 >= bytes.length) break;
      const segLen = view.getUint16(pos + 1, false);
      if (segLen < 2 || pos + 1 + segLen > bytes.length) break;

      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && pos + 8 < bytes.length) {
        const height = view.getUint16(pos + 4, false);
        const width = view.getUint16(pos + 6, false);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      offset = pos + 1 + segLen;
    }
    return null;
  }

  if (format === 'webp' && bytes.length >= 30) {
    const chunkTag = String.fromCharCode(
      bytes[12],
      bytes[13],
      bytes[14],
      bytes[15],
    );
    if (chunkTag === 'VP8X') {
      const wMinus1 = bytes[24] | (bytes[25] << 8) | (bytes[26] << 16);
      const hMinus1 = bytes[27] | (bytes[28] << 8) | (bytes[29] << 16);
      return { width: wMinus1 + 1, height: hMinus1 + 1 };
    }
    if (chunkTag === 'VP8L' && bytes[20] === 0x2f) {
      const b0 = bytes[21];
      const b1 = bytes[22];
      const b2 = bytes[23];
      const b3 = bytes[24];
      const packed = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
      const width = (packed & 0x3fff) + 1;
      const height = ((packed >> 14) & 0x3fff) + 1;
      return { width, height };
    }
    if (
      chunkTag === 'VP8 ' &&
      bytes[23] === 0x9d &&
      bytes[24] === 0x01 &&
      bytes[25] === 0x2a
    ) {
      const width = view.getUint16(26, true) & 0x3fff;
      const height = view.getUint16(28, true) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }
  }

  return null;
}

function clampPixel(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(16384, Math.round(value)));
}

/**
 * 원본 해상도와 비율 잠금 조건을 기반으로 목표 가로·세로 px를 산출합니다.
 */
export function calculateTargetDimensions(params: {
  originalWidth: number;
  originalHeight: number;
  mode: 'pixels' | 'percent';
  targetWidth?: number;
  targetHeight?: number;
  changedAxis?: 'width' | 'height';
  scalePercent?: number;
  lockAspectRatio: boolean;
}): ImageDimensions {
  const safeOrigW = Math.max(1, Math.round(params.originalWidth || 1));
  const safeOrigH = Math.max(1, Math.round(params.originalHeight || 1));

  if (params.mode === 'percent') {
    const scale = Math.max(1, Math.min(400, params.scalePercent ?? 100)) / 100;
    return {
      width: clampPixel(safeOrigW * scale),
      height: clampPixel(safeOrigH * scale),
    };
  }

  const inputW = clampPixel(params.targetWidth ?? safeOrigW);
  const inputH = clampPixel(params.targetHeight ?? safeOrigH);

  if (!params.lockAspectRatio) {
    return { width: inputW, height: inputH };
  }

  if (params.changedAxis === 'height') {
    const computedW = clampPixel((inputH * safeOrigW) / safeOrigH);
    return { width: computedW, height: inputH };
  }

  const computedH = clampPixel((inputW * safeOrigH) / safeOrigW);
  return { width: inputW, height: computedH };
}

/**
 * 처리 전후 파일 바이트 기준 용량 절감량과 절감률(%)을 계산합니다.
 */
export function calculateSavingsStats(
  originalBytes: number,
  outputBytes: number,
): ImageSavingsStats {
  if (originalBytes <= 0) {
    return { savedBytes: 0, savedPercent: 0, isSmaller: false };
  }
  const savedBytes = originalBytes - outputBytes;
  const savedPercent =
    Math.round((savedBytes / originalBytes) * 1000) / 10;
  return {
    savedBytes,
    savedPercent,
    isSmaller: savedBytes > 0,
  };
}

/**
 * 원본 파일명에서 확장자를 교체하고 접미사를 붙인 안전한 출력 파일명을 생성합니다.
 */
export function buildProcessedImageFilename(
  originalName: string,
  targetFormat: SupportedImageFormat,
  suffix = '',
): string {
  const stem =
    originalName.replace(/\.[^/.]+$/, '').trim() || 'image';
  const ext = IMAGE_EXT_BY_FORMAT[targetFormat];
  return sanitizeFilename(`${stem}${suffix}${ext}`, `output${ext}`);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes.toLocaleString('ko-KR')} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
