import { describe, expect, it } from 'vitest';
import {
  buildProcessedImageFilename,
  calculateSavingsStats,
  calculateTargetDimensions,
  detectImageFormatByMagicBytes,
  MAX_IMAGE_FILE_SIZE_BYTES,
  readImageHeaderDimensions,
  validateImageBuffer,
} from './imageValidation';
import { createSamplePngBytes } from './zipArchive';

function toBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

describe('imageValidation', () => {
  it('JPEG, PNG, WebP, AVIF 매직바이트를 정확히 판별하고 비이미지를 차단해야 한다', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const png = createSamplePngBytes();
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const avif = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
    ]);
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

    expect(detectImageFormatByMagicBytes(toBuffer(jpeg))).toBe('jpeg');
    expect(detectImageFormatByMagicBytes(toBuffer(png))).toBe('png');
    expect(detectImageFormatByMagicBytes(toBuffer(webp))).toBe('webp');
    expect(detectImageFormatByMagicBytes(toBuffer(avif))).toBe('avif');
    expect(detectImageFormatByMagicBytes(toBuffer(pdf))).toBeNull();

    const invalidRes = validateImageBuffer(toBuffer(pdf), 'fake.jpg');
    expect(invalidRes.valid).toBe(false);
    expect(invalidRes.error).toContain('지원하지 않는 파일 형식');
  });

  it('50MB 초과 파일과 빈 파일을 차단해야 한다', () => {
    const empty = validateImageBuffer(new ArrayBuffer(0), 'empty.png', 0);
    expect(empty.valid).toBe(false);

    const png = createSamplePngBytes();
    const oversized = validateImageBuffer(
      toBuffer(png),
      'huge.png',
      MAX_IMAGE_FILE_SIZE_BYTES + 1,
    );
    expect(oversized.valid).toBe(false);
    expect(oversized.error).toContain('50MB');
  });

  it('PNG IHDR 헤더에서 해상도를 읽고 비율 잠금 리사이즈 치수를 계산해야 한다', () => {
    const samplePng = createSamplePngBytes();
    const dims = readImageHeaderDimensions(toBuffer(samplePng), 'png');
    expect(dims).toEqual({ width: 16, height: 16 });

    const ratioLocked = calculateTargetDimensions({
      originalWidth: 1920,
      originalHeight: 1080,
      mode: 'pixels',
      targetWidth: 960,
      changedAxis: 'width',
      lockAspectRatio: true,
    });
    expect(ratioLocked).toEqual({ width: 960, height: 540 });

    const scaled = calculateTargetDimensions({
      originalWidth: 1000,
      originalHeight: 500,
      mode: 'percent',
      scalePercent: 50,
      lockAspectRatio: true,
    });
    expect(scaled).toEqual({ width: 500, height: 250 });
  });

  it('절감률 통계와 안전한 출력 파일명을 생성해야 한다', () => {
    expect(calculateSavingsStats(1000, 250)).toEqual({
      savedBytes: 750,
      savedPercent: 75,
      isSmaller: true,
    });

    expect(
      buildProcessedImageFilename('휴가 사진.png', 'webp', '_compressed'),
    ).toBe('휴가 사진_compressed.webp');
    expect(buildProcessedImageFilename('avatar.webp', 'jpeg')).toBe(
      'avatar.jpg',
    );
  });
});
