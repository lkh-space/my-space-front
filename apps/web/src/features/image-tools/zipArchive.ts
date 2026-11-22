/**
 * @fileoverview 외부 라이브러리 없는 순수 TypeScript PKZIP 2.0 STORE(무압축) ZIP 아카이버 및 테스트용 샘플 PNG 생성기.
 * JPEG·PNG·WebP·AVIF처럼 이미 압축된 이미지 파일을 다중 일괄 다운로드용 ZIP으로 묶을 때 사용합니다.
 */

export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * IEEE 802.3 표준 CRC-32 체크섬(부호 없는 32비트 정수)을 계산합니다.
 */
export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * ZIP 아카이브 내부에서 중복 파일명이 발생하지 않도록 자동으로 `(1)`, `(2)` 접미사를 부여합니다.
 */
export function deduplicateZipName(
  rawName: string,
  usedNames: Set<string>,
): string {
  const cleaned = rawName.replace(/^\/+/, '').trim() || 'image';
  if (!usedNames.has(cleaned)) {
    usedNames.add(cleaned);
    return cleaned;
  }

  const dotIdx = cleaned.lastIndexOf('.');
  const stem = dotIdx > 0 ? cleaned.slice(0, dotIdx) : cleaned;
  const ext = dotIdx > 0 ? cleaned.slice(dotIdx) : '';

  let seq = 1;
  let candidate = `${stem} (${seq})${ext}`;
  while (usedNames.has(candidate)) {
    seq += 1;
    candidate = `${stem} (${seq})${ext}`;
  }
  usedNames.add(candidate);
  return candidate;
}

function getDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

/**
 * 다중 파일 엔트리를 UTF-8 파일명 플래그(0x0800)가 적용된 PKZIP STORE 바이트로 직렬화합니다.
 */
export function createStoreZipBytes(
  entries: readonly ZipEntryInput[],
  now: Date = new Date(),
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const usedNames = new Set<string>();
  const { dosTime, dosDate } = getDosDateTime(now);

  interface PreparedEntry {
    nameBytes: Uint8Array;
    data: Uint8Array;
    crc: number;
    localOffset: number;
  }

  const prepared: PreparedEntry[] = [];
  let localSectionSize = 0;
  let centralDirSize = 0;

  for (const entry of entries) {
    const safeName = deduplicateZipName(entry.name, usedNames);
    const nameBytes = encoder.encode(safeName);
    const crc = computeCrc32(entry.data);
    const localOffset = localSectionSize;

    prepared.push({
      nameBytes,
      data: entry.data,
      crc,
      localOffset,
    });

    localSectionSize += 30 + nameBytes.length + entry.data.length;
    centralDirSize += 46 + nameBytes.length;
  }

  const totalSize = localSectionSize + centralDirSize + 22;
  const out = new Uint8Array(new ArrayBuffer(totalSize));
  const view = new DataView(out.buffer);

  let cursor = 0;

  // 1. Local File Headers + Raw Data
  for (const item of prepared) {
    view.setUint32(cursor, 0x04034b50, true); // Local file header signature
    view.setUint16(cursor + 4, 20, true); // Version needed to extract (2.0)
    view.setUint16(cursor + 6, 0x0800, true); // UTF-8 filename flag
    view.setUint16(cursor + 8, 0, true); // Compression method: 0 (STORE)
    view.setUint16(cursor + 10, dosTime, true);
    view.setUint16(cursor + 12, dosDate, true);
    view.setUint32(cursor + 14, item.crc, true);
    view.setUint32(cursor + 18, item.data.length, true);
    view.setUint32(cursor + 22, item.data.length, true);
    view.setUint16(cursor + 26, item.nameBytes.length, true);
    view.setUint16(cursor + 28, 0, true); // Extra field length
    cursor += 30;

    out.set(item.nameBytes, cursor);
    cursor += item.nameBytes.length;

    out.set(item.data, cursor);
    cursor += item.data.length;
  }

  const centralDirOffset = cursor;

  // 2. Central Directory File Headers
  for (const item of prepared) {
    view.setUint32(cursor, 0x02014b50, true); // Central file header signature
    view.setUint16(cursor + 4, 20, true); // Version made by
    view.setUint16(cursor + 6, 20, true); // Version needed
    view.setUint16(cursor + 8, 0x0800, true); // UTF-8 filename flag
    view.setUint16(cursor + 10, 0, true); // Compression: STORE
    view.setUint16(cursor + 12, dosTime, true);
    view.setUint16(cursor + 14, dosDate, true);
    view.setUint32(cursor + 16, item.crc, true);
    view.setUint32(cursor + 20, item.data.length, true);
    view.setUint32(cursor + 24, item.data.length, true);
    view.setUint16(cursor + 28, item.nameBytes.length, true);
    view.setUint16(cursor + 30, 0, true); // Extra field length
    view.setUint16(cursor + 32, 0, true); // File comment length
    view.setUint16(cursor + 34, 0, true); // Disk number start
    view.setUint16(cursor + 36, 0, true); // Internal attributes
    view.setUint32(cursor + 38, 0, true); // External attributes
    view.setUint32(cursor + 42, item.localOffset, true);
    cursor += 46;

    out.set(item.nameBytes, cursor);
    cursor += item.nameBytes.length;
  }

  // 3. End of Central Directory Record (EOCD)
  view.setUint32(cursor, 0x06054b50, true);
  view.setUint16(cursor + 4, 0, true); // Disk number
  view.setUint16(cursor + 6, 0, true); // Central dir start disk
  view.setUint16(cursor + 8, prepared.length, true);
  view.setUint16(cursor + 10, prepared.length, true);
  view.setUint32(cursor + 12, centralDirSize, true);
  view.setUint32(cursor + 16, centralDirOffset, true);
  view.setUint16(cursor + 20, 0, true); // Comment length

  return out;
}

/**
 * 다중 파일을 브라우저 다운로드용 `application/zip` Blob으로 묶습니다.
 */
export function createStoreZipBlob(entries: readonly ZipEntryInput[]): Blob {
  const bytes = createStoreZipBytes(entries);
  return new Blob([bytes], { type: 'application/zip' });
}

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
