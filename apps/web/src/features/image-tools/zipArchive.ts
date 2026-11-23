import { computeCrc32 } from '../../shared/utils/zipArchive';

export {
  type ZipEntryInput,
  computeCrc32,
  deduplicateZipName,
  createStoreZipBytes,
  createStoreZipBlob,
} from '../../shared/utils/zipArchive';

function buildPngChunk(type: string, payload: Uint8Array): Uint8Array<ArrayBuffer> {
  const chunk = new Uint8Array(new ArrayBuffer(12 + payload.length));
  const view = new DataView(chunk.buffer);

  view.setUint32(0, payload.length, false);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(payload, 8);

  const crcInput = chunk.subarray(4, 8 + payload.length);
  view.setUint32(8 + payload.length, computeCrc32(crcInput), false);
  return chunk;
}

function computeAdler32(data: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  const MOD = 65521;
  for (let i = 0; i < data.length; i += 1) {
    s1 = (s1 + data[i]) % MOD;
    s2 = (s2 + s1) % MOD;
  }
  return ((s2 << 16) | s1) >>> 0;
}

/**
 * 외부 네트워크·캔버스 없이 16×16 RGBA 투명 픽셀을 포함한 유효 표준 PNG 바이트를 생성합니다.
 * ("샘플 이미지로 체험" 버튼 및 단위 테스트에서 활용)
 */
export function createSamplePngBytes(): Uint8Array<ArrayBuffer> {
  const width = 16;
  const height = 16;

  const signature = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);

  // IHDR: 16x16, 8-bit, RGBA (color type 6)
  const ihdrPayload = new Uint8Array(new ArrayBuffer(13));
  const ihdrView = new DataView(ihdrPayload.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdrPayload[8] = 8; // bit depth
  ihdrPayload[9] = 6; // RGBA
  ihdrPayload[10] = 0;
  ihdrPayload[11] = 0;
  ihdrPayload[12] = 0;

  // Raw scanlines (filter byte 0 + 16*4 RGBA bytes per row)
  const rowStride = 1 + width * 4;
  const scanlines = new Uint8Array(new ArrayBuffer(height * rowStride));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowStride;
    scanlines[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 4;
      const isBorder = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      scanlines[px] = 36 + x * 10; // R
      scanlines[px + 1] = 87 + y * 8; // G
      scanlines[px + 2] = 214; // B
      scanlines[px + 3] = isBorder ? 0 : 255; // 테두리 투명 처리
    }
  }

  // Zlib stream (single stored deflate block)
  const len = scanlines.length;
  const nlen = ~len & 0xffff;
  const zlib = new Uint8Array(new ArrayBuffer(2 + 5 + len + 4));
  const zlibView = new DataView(zlib.buffer);
  zlib[0] = 0x78; // CMF
  zlib[1] = 0x01; // FLG
  zlib[2] = 0x01; // BFINAL=1, BTYPE=00 (stored)
  zlibView.setUint16(3, len, true);
  zlibView.setUint16(5, nlen, true);
  zlib.set(scanlines, 7);
  zlibView.setUint32(7 + len, computeAdler32(scanlines), false);

  const ihdrChunk = buildPngChunk('IHDR', ihdrPayload);
  const idatChunk = buildPngChunk('IDAT', zlib);
  const iendChunk = buildPngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    new ArrayBuffer(
      signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
    ),
  );
  let cursor = 0;
  out.set(signature, cursor);
  cursor += signature.length;
  out.set(ihdrChunk, cursor);
  cursor += ihdrChunk.length;
  out.set(idatChunk, cursor);
  cursor += idatChunk.length;
  out.set(iendChunk, cursor);

  return out;
}
