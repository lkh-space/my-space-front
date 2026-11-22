import { describe, expect, it } from 'vitest';
import {
  computeCrc32,
  createSamplePngBytes,
  createStoreZipBlob,
  createStoreZipBytes,
  deduplicateZipName,
} from './zipArchive';
import {
  detectImageFormatByMagicBytes,
  readImageHeaderDimensions,
} from './imageValidation';

describe('zipArchive', () => {
  it('표준 IEEE 802.3 CRC-32 체크섬을 정확히 계산해야 한다', () => {
    const input = new TextEncoder().encode('123456789');
    expect(computeCrc32(input)).toBe(0xcbf43926);
  });

  it('중복 파일명을 (1), (2) 접미사로 자동 유니크화해야 한다', () => {
    const used = new Set<string>();
    expect(deduplicateZipName('photo.webp', used)).toBe('photo.webp');
    expect(deduplicateZipName('photo.webp', used)).toBe('photo (1).webp');
    expect(deduplicateZipName('photo.webp', used)).toBe('photo (2).webp');
  });

  it('UTF-8 파일명 플래그가 포함된 유효한 PKZIP STORE 아카이브를 조립해야 한다', () => {
    const data1 = new Uint8Array([1, 2, 3, 4]);
    const data2 = new Uint8Array([5, 6, 7]);

    const zipBytes = createStoreZipBytes([
      { name: '한글이미지.png', data: data1 },
      { name: '한글이미지.png', data: data2 },
    ]);

    const view = new DataView(zipBytes.buffer);
    // 첫 Local File Header 시그니처 (PK\x03\x04) & UTF-8 flag(0x0800)
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(6, true)).toBe(0x0800);
    expect(view.getUint16(8, true)).toBe(0); // STORE method

    // EOCD 시그니처 (PK\x05\x06) 및 엔트리 수 2 검증
    const eocdOffset = zipBytes.length - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    expect(view.getUint16(eocdOffset + 8, true)).toBe(2);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2);

    const blob = createStoreZipBlob([{ name: 'test.png', data: data1 }]);
    expect(blob.type).toBe('application/zip');
    expect(blob.size).toBeGreaterThan(0);
  });

  it('createSamplePngBytes가 유효한 16x16 PNG 시그니처와 IHDR 크기를 생성해야 한다', () => {
    const pngBytes = createSamplePngBytes();
    const buf = pngBytes.buffer.slice(0);
    expect(detectImageFormatByMagicBytes(buf)).toBe('png');
    expect(readImageHeaderDimensions(buf, 'png')).toEqual({
      width: 16,
      height: 16,
    });
  });
});
