import { describe, expect, it } from 'vitest';
import {
  createSampleJpegWithExif,
  parseJpegExif,
  stripJpegExif,
  walkJpegSegments,
} from './exifParser';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

describe('exifParser', () => {
  it('Little Endian(II)과 Big Endian(MM) JPEG 모두에서 EXIF 카메라·촬영·GPS 좌표를 정확히 파싱해야 한다', () => {
    for (const endian of ['II', 'MM'] as const) {
      const bytes = createSampleJpegWithExif(endian);
      const result = parseJpegExif(toArrayBuffer(bytes));

      expect(result.valid).toBe(true);
      expect(result.isJpeg).toBe(true);
      expect(result.hasExif).toBe(true);
      expect(result.hasGps).toBe(true);
      expect(result.privacyRisk).toBe('high');
      expect(result.byteOrder).toBe(endian);

      const makeTag = result.tags.find((t) => t.id === 'make');
      const modelTag = result.tags.find((t) => t.id === 'model');
      const fnumberTag = result.tags.find((t) => t.id === 'fnumber');
      const isoTag = result.tags.find((t) => t.id === 'iso');

      expect(makeTag?.value).toBe('Canon');
      expect(modelTag?.value).toBe('EOS R6 Mark II');
      expect(fnumberTag?.value).toBe('f/2.8');
      expect(isoTag?.value).toBe('ISO 400');

      expect(result.gps?.latitude).toBeCloseTo(37.5663, 4);
      expect(result.gps?.longitude).toBeCloseTo(126.978, 4);
      expect(result.gps?.altitudeMeters).toBe(42);
    }
  });

  it('stripJpegExif 실행 후 EXIF·GPS가 완전히 제거되고 SOS 픽셀 스트림은 100% 보존되어야 한다', () => {
    const originalBytes = createSampleJpegWithExif('II');
    const originalBuf = toArrayBuffer(originalBytes);

    const beforeSegments = walkJpegSegments(originalBuf).segments;
    const beforeSos = beforeSegments.find((s) => s.marker === 0xda);
    expect(beforeSos).toBeTruthy();

    const stripResult = stripJpegExif(originalBuf);
    expect(stripResult.valid).toBe(true);
    expect(stripResult.removedBytes).toBeGreaterThan(0);
    expect(stripResult.strippedBytes).toBeLessThan(stripResult.originalBytes);
    expect(stripResult.removedMarkerNames).toContain('APP1 (EXIF/XMP)');

    const afterParsed = parseJpegExif(stripResult.strippedBuffer);
    expect(afterParsed.valid).toBe(true);
    expect(afterParsed.isJpeg).toBe(true);
    expect(afterParsed.hasExif).toBe(false);
    expect(afterParsed.hasGps).toBe(false);
    expect(afterParsed.tags).toHaveLength(0);
    expect(afterParsed.removableMetadataBytes).toBe(0);

    // SOS 이후 픽셀 스트림 바이트가 원본과 완전히 동일한지 확인
    const afterSos = afterParsed.segments.find((s) => s.marker === 0xda);
    expect(afterSos).toBeTruthy();
    if (beforeSos && afterSos) {
      const origSosSlice = originalBytes.subarray(beforeSos.start, beforeSos.end);
      const afterBytes = new Uint8Array(stripResult.strippedBuffer);
      const strippedSosSlice = afterBytes.subarray(afterSos.start, afterSos.end);
      expect(Array.from(strippedSosSlice)).toEqual(Array.from(origSosSlice));
    }
  });

  it('APP1 세그먼트가 없는 일반 JPEG는 메타데이터 없음으로 정상 처리해야 한다', () => {
    // SOI + SOF0 + EOI 최소 무해 JPEG
    const cleanJpeg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
      0xff, 0xd9,
    ]);
    const res = parseJpegExif(toArrayBuffer(cleanJpeg));

    expect(res.valid).toBe(true);
    expect(res.isJpeg).toBe(true);
    expect(res.hasExif).toBe(false);
    expect(res.hasGps).toBe(false);
    expect(res.privacyRisk).toBe('none');
  });

  it('PNG 파일이나 손상·절단된 버퍼에서도 예외를 던지지 않고 안전하게 거부/처리해야 한다', () => {
    const pngSignature = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const pngResult = parseJpegExif(toArrayBuffer(pngSignature));
    expect(pngResult.valid).toBe(false);
    expect(pngResult.isJpeg).toBe(false);
    expect(pngResult.error).toContain('JPEG');

    const truncatedExif = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x20, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      0x49, 0x49, 0x2a, 0x00,
    ]);
    const truncatedRes = parseJpegExif(toArrayBuffer(truncatedExif));
    expect(truncatedRes.isJpeg).toBe(true);
    expect(truncatedRes.valid).toBe(true);
  });
});
