/**
 * @fileoverview 외부 라이브러리 없이 순수 ArrayBuffer / DataView로 JPEG EXIF·GPS 메타데이터를 파싱하고
 * 픽셀 데이터(SOS 이후 스트림)를 건드리지 않고 무손실로 메타 세그먼트만 제거하는 엔진 (SCR-056, FN-014).
 */

export interface JpegSegmentInfo {
  marker: number;
  markerName: string;
  start: number;
  end: number;
  length: number;
  isMetadata: boolean;
}

export type ExifTagGroup = 'gps' | 'camera' | 'shooting' | 'file';

export interface ExifTagItem {
  id: string;
  tagHex: string;
  group: ExifTagGroup;
  label: string;
  value: string;
  sensitive: boolean;
}

export interface GpsCoordinates {
  latitude: number;
  longitude: number;
  latitudeRef: string;
  longitudeRef: string;
  altitudeMeters: number | null;
  formatted: string;
}

export interface ExifParseResult {
  valid: boolean;
  isJpeg: boolean;
  error: string | null;
  fileSizeBytes: number;
  hasExif: boolean;
  hasXmpOrComment: boolean;
  hasGps: boolean;
  privacyRisk: 'high' | 'medium' | 'none';
  byteOrder: 'II' | 'MM' | null;
  gps: GpsCoordinates | null;
  tags: ExifTagItem[];
  segments: JpegSegmentInfo[];
  removableMetadataBytes: number;
}

export interface ExifStripResult {
  valid: boolean;
  error: string | null;
  strippedBuffer: ArrayBuffer;
  blob: Blob;
  originalBytes: number;
  strippedBytes: number;
  removedBytes: number;
  removedMarkerNames: string[];
}

const ORIENTATION_LABELS: Record<number, string> = {
  1: '정상 (0°)',
  2: '좌우 반전',
  3: '180° 회전',
  4: '상하 반전',
  5: '좌우 반전 후 시계방향 270° 회전',
  6: '시계방향 90° 회전',
  7: '좌우 반전 후 시계방향 90° 회전',
  8: '시계방향 270° 회전',
};

const TIFF_TYPE_SIZES: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  7: 1, // UNDEFINED
  9: 4, // SLONG
  10: 8, // SRATIONAL
};

function getMarkerName(marker: number): string {
  if (marker === 0xd8) return 'SOI';
  if (marker === 0xd9) return 'EOI';
  if (marker === 0xda) return 'SOS (픽셀 스트림)';
  if (marker === 0xe0) return 'APP0 (JFIF)';
  if (marker === 0xe1) return 'APP1 (EXIF/XMP)';
  if (marker === 0xe2) return 'APP2 (ICC)';
  if (marker === 0xed) return 'APP13 (IPTC)';
  if (marker === 0xee) return 'APP14 (Adobe)';
  if (marker === 0xfe) return 'COM (주석)';
  if (marker === 0xdb) return 'DQT (양자화 표)';
  if (marker === 0xc4) return 'DHT (허프만 표)';
  if (marker >= 0xc0 && marker <= 0xcf) {
    return `SOF${marker - 0xc0}`;
  }
  return `0xFF${marker.toString(16).toUpperCase().padStart(2, '0')}`;
}

function isMetadataMarker(marker: number): boolean {
  return marker === 0xe1 || marker === 0xed || marker === 0xfe;
}

/**
 * JPEG 세그먼트 테이블을 순회합니다. `offset = 2`(SOI 이후)부터 시작하며 `SOS(0xDA)` 도달 시
 * 나머지 이미지 엔트로피 스트림 전체를 하나의 무손실 보존 세그먼트로 기록합니다.
 */
export function walkJpegSegments(
  buffer: ArrayBuffer,
): { isJpeg: boolean; segments: JpegSegmentInfo[]; error: string | null } {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 2) {
    return {
      isJpeg: false,
      segments: [],
      error: 'JPEG(.jpg, .jpeg) 파일만 EXIF 직접 파싱을 지원합니다.',
    };
  }

  const view = new DataView(buffer);
  if (view.getUint16(0, false) !== 0xffd8) {
    return {
      isJpeg: false,
      segments: [],
      error: 'JPEG(.jpg, .jpeg) 시그니처(0xFFD8)가 일치하지 않는 파일입니다.',
    };
  }

  const segments: JpegSegmentInfo[] = [];
  let offset = 2;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      break;
    }

    const segmentStart = offset;
    let pos = offset;
    while (pos < bytes.length && bytes[pos] === 0xff) {
      pos += 1;
    }
    if (pos >= bytes.length) {
      break;
    }

    const marker = bytes[pos];
    if (marker === 0x00) {
      break;
    }

    // EOI 마커
    if (marker === 0xd9) {
      const end = pos + 1;
      segments.push({
        marker,
        markerName: getMarkerName(marker),
        start: segmentStart,
        end,
        length: end - segmentStart,
        isMetadata: false,
      });
      break;
    }

    // 길이가 없는 단독 마커 (RSTn, TEM 등)
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      const end = pos + 1;
      segments.push({
        marker,
        markerName: getMarkerName(marker),
        start: segmentStart,
        end,
        length: end - segmentStart,
        isMetadata: false,
      });
      offset = end;
      continue;
    }

    // SOS 이후는 압축된 픽셀 스트림 + EOI이므로 바이트 단위 그대로 보존
    if (marker === 0xda) {
      segments.push({
        marker,
        markerName: getMarkerName(marker),
        start: segmentStart,
        end: bytes.length,
        length: bytes.length - segmentStart,
        isMetadata: false,
      });
      break;
    }

    // 길이 프리픽스(2바이트 빅엔디안) 확인
    if (pos + 2 >= bytes.length) {
      break;
    }
    const segLen = view.getUint16(pos + 1, false);
    const segEnd = pos + 1 + segLen;
    if (segLen < 2 || segEnd > bytes.length) {
      break;
    }

    segments.push({
      marker,
      markerName: getMarkerName(marker),
      start: segmentStart,
      end: segEnd,
      length: segEnd - segmentStart,
      isMetadata: isMetadataMarker(marker),
    });

    offset = segEnd;
  }

  return {
    isJpeg: true,
    segments,
    error: null,
  };
}

interface IfdEntry {
  tag: number;
  type: number;
  count: number;
  valueOffset: number;
  byteLength: number;
}

function readAsciiValue(
  bytes: Uint8Array,
  start: number,
  byteLength: number,
): string {
  const end = Math.min(bytes.length, start + byteLength);
  let text = '';
  for (let i = start; i < end; i += 1) {
    const ch = bytes[i];
    if (ch === 0) break;
    text += String.fromCharCode(ch);
  }
  return text.trim();
}

function readIntValue(
  view: DataView,
  entry: IfdEntry,
  littleEndian: boolean,
  tiffEnd: number,
): number | null {
  if (entry.type === 3 && entry.valueOffset + 2 <= tiffEnd) {
    return view.getUint16(entry.valueOffset, littleEndian);
  }
  if (entry.type === 4 && entry.valueOffset + 4 <= tiffEnd) {
    return view.getUint32(entry.valueOffset, littleEndian);
  }
  if (entry.type === 9 && entry.valueOffset + 4 <= tiffEnd) {
    return view.getInt32(entry.valueOffset, littleEndian);
  }
  return null;
}

function readRationalAt(
  view: DataView,
  byteOffset: number,
  littleEndian: boolean,
  signed: boolean,
  tiffEnd: number,
): { num: number; den: number; value: number } | null {
  if (byteOffset + 8 > tiffEnd) return null;
  const num = signed
    ? view.getInt32(byteOffset, littleEndian)
    : view.getUint32(byteOffset, littleEndian);
  const den = signed
    ? view.getInt32(byteOffset + 4, littleEndian)
    : view.getUint32(byteOffset + 4, littleEndian);
  if (den === 0) return null;
  return { num, den, value: num / den };
}

function readIfdEntries(
  view: DataView,
  tiffStart: number,
  tiffEnd: number,
  relativeIfdOffset: number,
  littleEndian: boolean,
): IfdEntry[] {
  const absIfdStart = tiffStart + relativeIfdOffset;
  if (relativeIfdOffset < 0 || absIfdStart + 2 > tiffEnd) {
    return [];
  }

  const rawCount = view.getUint16(absIfdStart, littleEndian);
  const count = Math.min(rawCount, 500);
  const entries: IfdEntry[] = [];

  for (let i = 0; i < count; i += 1) {
    const entryPos = absIfdStart + 2 + i * 12;
    if (entryPos + 12 > tiffEnd) {
      break;
    }

    const tag = view.getUint16(entryPos, littleEndian);
    const type = view.getUint16(entryPos + 2, littleEndian);
    const itemCount = view.getUint32(entryPos + 4, littleEndian);
    const unitSize = TIFF_TYPE_SIZES[type];
    if (!unitSize) {
      continue;
    }

    const byteLength = unitSize * itemCount;
    const valueOffset =
      byteLength <= 4
        ? entryPos + 8
        : tiffStart + view.getUint32(entryPos + 8, littleEndian);

    if (valueOffset < tiffStart || valueOffset + byteLength > tiffEnd) {
      continue;
    }

    entries.push({
      tag,
      type,
      count: itemCount,
      valueOffset,
      byteLength,
    });
  }

  return entries;
}

function formatExposureTime(num: number, den: number, val: number): string {
  if (val >= 1) {
    return `${Number(val.toFixed(2))}초`;
  }
  if (num > 0 && den > 0) {
    const denomRounded = Math.round(den / num);
    return `1/${denomRounded}초`;
  }
  return `${val}초`;
}

function parseDmsToDecimal(
  view: DataView,
  entry: IfdEntry,
  littleEndian: boolean,
  tiffEnd: number,
  isNegative: boolean,
): number | null {
  if (entry.count < 3) return null;
  const deg = readRationalAt(view, entry.valueOffset, littleEndian, false, tiffEnd);
  const min = readRationalAt(
    view,
    entry.valueOffset + 8,
    littleEndian,
    false,
    tiffEnd,
  );
  const sec = readRationalAt(
    view,
    entry.valueOffset + 16,
    littleEndian,
    false,
    tiffEnd,
  );
  if (!deg || !min || !sec) return null;

  const decimal = deg.value + min.value / 60 + sec.value / 3600;
  const signed = isNegative ? -Math.abs(decimal) : Math.abs(decimal);
  return Math.round(signed * 1_000_000) / 1_000_000;
}

function formatTagHex(tag: number): string {
  return `0x${tag.toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * JPEG ArrayBuffer에서 EXIF/GPS/XMP/IPTC 메타데이터를 직접 파싱합니다.
 */
export function parseJpegExif(buffer: ArrayBuffer): ExifParseResult {
  const { isJpeg, segments, error } = walkJpegSegments(buffer);
  const fileSizeBytes = buffer.byteLength;

  if (!isJpeg) {
    return {
      valid: false,
      isJpeg: false,
      error,
      fileSizeBytes,
      hasExif: false,
      hasXmpOrComment: false,
      hasGps: false,
      privacyRisk: 'none',
      byteOrder: null,
      gps: null,
      tags: [],
      segments: [],
      removableMetadataBytes: 0,
    };
  }

  const removableMetadataBytes = segments
    .filter((seg) => seg.isMetadata)
    .reduce((sum, seg) => sum + seg.length, 0);

  const hasXmpOrComment = segments.some(
    (seg) => seg.marker === 0xed || seg.marker === 0xfe,
  );

  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // "Exif\0\0" 헤더를 가진 APP1 세그먼트 탐색
  let tiffStart = -1;
  let tiffEnd = -1;
  for (const seg of segments) {
    if (seg.marker !== 0xe1) continue;
    const payloadStart = seg.start + 4; // 0xFF 0xE1 + length(2)
    if (payloadStart + 6 > seg.end) continue;
    if (
      bytes[payloadStart] === 0x45 && // E
      bytes[payloadStart + 1] === 0x78 && // x
      bytes[payloadStart + 2] === 0x69 && // i
      bytes[payloadStart + 3] === 0x66 && // f
      bytes[payloadStart + 4] === 0x00 &&
      bytes[payloadStart + 5] === 0x00
    ) {
      tiffStart = payloadStart + 6;
      tiffEnd = seg.end;
      break;
    }
  }

  if (tiffStart === -1 || tiffStart + 8 > tiffEnd) {
    const anyApp1Xmp = segments.some((seg) => seg.marker === 0xe1);
    const hasExtraMeta = hasXmpOrComment || anyApp1Xmp;
    return {
      valid: true,
      isJpeg: true,
      error: null,
      fileSizeBytes,
      hasExif: false,
      hasXmpOrComment: hasExtraMeta,
      hasGps: false,
      privacyRisk: hasExtraMeta ? 'medium' : 'none',
      byteOrder: null,
      gps: null,
      tags: [],
      segments,
      removableMetadataBytes,
    };
  }

  const bom = view.getUint16(tiffStart, false);
  let littleEndian: boolean;
  let byteOrder: 'II' | 'MM';
  if (bom === 0x4949) {
    littleEndian = true;
    byteOrder = 'II';
  } else if (bom === 0x4d4d) {
    littleEndian = false;
    byteOrder = 'MM';
  } else {
    return {
      valid: true,
      isJpeg: true,
      error: null,
      fileSizeBytes,
      hasExif: false,
      hasXmpOrComment: true,
      hasGps: false,
      privacyRisk: 'medium',
      byteOrder: null,
      gps: null,
      tags: [],
      segments,
      removableMetadataBytes,
    };
  }

  if (view.getUint16(tiffStart + 2, littleEndian) !== 42) {
    return {
      valid: true,
      isJpeg: true,
      error: null,
      fileSizeBytes,
      hasExif: false,
      hasXmpOrComment: true,
      hasGps: false,
      privacyRisk: 'medium',
      byteOrder,
      gps: null,
      tags: [],
      segments,
      removableMetadataBytes,
    };
  }

  const tags: ExifTagItem[] = [];
  const visitedIfds = new Set<number>();
  const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
  visitedIfds.add(ifd0Offset);

  const ifd0Entries = readIfdEntries(
    view,
    tiffStart,
    tiffEnd,
    ifd0Offset,
    littleEndian,
  );

  let exifIfdOffset: number | null = null;
  let gpsIfdOffset: number | null = null;

  for (const entry of ifd0Entries) {
    if (entry.tag === 0x8769) {
      exifIfdOffset = readIntValue(view, entry, littleEndian, tiffEnd);
      continue;
    }
    if (entry.tag === 0x8825) {
      gpsIfdOffset = readIntValue(view, entry, littleEndian, tiffEnd);
      continue;
    }
    if (entry.tag === 0x010f) {
      const val = readAsciiValue(bytes, entry.valueOffset, entry.byteLength);
      if (val) {
        tags.push({
          id: 'make',
          tagHex: formatTagHex(entry.tag),
          group: 'camera',
          label: '카메라 제조사',
          value: val,
          sensitive: false,
        });
      }
    } else if (entry.tag === 0x0110) {
      const val = readAsciiValue(bytes, entry.valueOffset, entry.byteLength);
      if (val) {
        tags.push({
          id: 'model',
          tagHex: formatTagHex(entry.tag),
          group: 'camera',
          label: '카메라 모델',
          value: val,
          sensitive: false,
        });
      }
    } else if (entry.tag === 0x0112) {
      const ori = readIntValue(view, entry, littleEndian, tiffEnd);
      if (ori !== null) {
        tags.push({
          id: 'orientation',
          tagHex: formatTagHex(entry.tag),
          group: 'file',
          label: '회전 방향',
          value: ORIENTATION_LABELS[ori] ?? `${ori}`,
          sensitive: false,
        });
      }
    } else if (entry.tag === 0x0131) {
      const val = readAsciiValue(bytes, entry.valueOffset, entry.byteLength);
      if (val) {
        tags.push({
          id: 'software',
          tagHex: formatTagHex(entry.tag),
          group: 'file',
          label: '소프트웨어',
          value: val,
          sensitive: false,
        });
      }
    } else if (entry.tag === 0x0132) {
      const val = readAsciiValue(bytes, entry.valueOffset, entry.byteLength);
      if (val) {
        tags.push({
          id: 'modify-date',
          tagHex: formatTagHex(entry.tag),
          group: 'file',
          label: '파일 수정 일시',
          value: val,
          sensitive: false,
        });
      }
    }
  }

  // Exif Sub-IFD 파싱
  if (exifIfdOffset !== null && !visitedIfds.has(exifIfdOffset)) {
    visitedIfds.add(exifIfdOffset);
    const exifEntries = readIfdEntries(
      view,
      tiffStart,
      tiffEnd,
      exifIfdOffset,
      littleEndian,
    );

    let pixelWidth: number | null = null;
    let pixelHeight: number | null = null;

    for (const entry of exifEntries) {
      if (entry.tag === 0x9003) {
        const val = readAsciiValue(bytes, entry.valueOffset, entry.byteLength);
        if (val) {
          tags.push({
            id: 'date-taken',
            tagHex: formatTagHex(entry.tag),
            group: 'shooting',
            label: '촬영 일시',
            value: val,
            sensitive: true,
          });
        }
      } else if (entry.tag === 0x829a) {
        const rat = readRationalAt(
          view,
          entry.valueOffset,
          littleEndian,
          false,
          tiffEnd,
        );
        if (rat) {
          tags.push({
            id: 'exposure',
            tagHex: formatTagHex(entry.tag),
            group: 'shooting',
            label: '셔터 속도',
            value: formatExposureTime(rat.num, rat.den, rat.value),
            sensitive: false,
          });
        }
      } else if (entry.tag === 0x829d) {
        const rat = readRationalAt(
          view,
          entry.valueOffset,
          littleEndian,
          false,
          tiffEnd,
        );
        if (rat) {
          tags.push({
            id: 'fnumber',
            tagHex: formatTagHex(entry.tag),
            group: 'shooting',
            label: '조리개 값',
            value: `f/${Number(rat.value.toFixed(1))}`,
            sensitive: false,
          });
        }
      } else if (entry.tag === 0x8827) {
        const iso = readIntValue(view, entry, littleEndian, tiffEnd);
        if (iso !== null) {
          tags.push({
            id: 'iso',
            tagHex: formatTagHex(entry.tag),
            group: 'shooting',
            label: 'ISO 감도',
            value: `ISO ${iso}`,
            sensitive: false,
          });
        }
      } else if (entry.tag === 0x920a) {
        const rat = readRationalAt(
          view,
          entry.valueOffset,
          littleEndian,
          false,
          tiffEnd,
        );
        if (rat) {
          tags.push({
            id: 'focal-length',
            tagHex: formatTagHex(entry.tag),
            group: 'shooting',
            label: '초점 거리',
            value: `${Number(rat.value.toFixed(1))}mm`,
            sensitive: false,
          });
        }
      } else if (entry.tag === 0xa434) {
        const val = readAsciiValue(bytes, entry.valueOffset, entry.byteLength);
        if (val) {
          tags.push({
            id: 'lens-model',
            tagHex: formatTagHex(entry.tag),
            group: 'camera',
            label: '렌즈 모델',
            value: val,
            sensitive: false,
          });
        }
      } else if (entry.tag === 0xa002) {
        pixelWidth = readIntValue(view, entry, littleEndian, tiffEnd);
      } else if (entry.tag === 0xa003) {
        pixelHeight = readIntValue(view, entry, littleEndian, tiffEnd);
      }
    }

    if (pixelWidth !== null && pixelHeight !== null) {
      tags.push({
        id: 'dimensions',
        tagHex: '0xA002',
        group: 'file',
        label: 'EXIF 기록 해상도',
        value: `${pixelWidth} × ${pixelHeight} px`,
        sensitive: false,
      });
    }
  }

  // GPS Sub-IFD 파싱
  let gps: GpsCoordinates | null = null;
  if (gpsIfdOffset !== null && !visitedIfds.has(gpsIfdOffset)) {
    visitedIfds.add(gpsIfdOffset);
    const gpsEntries = readIfdEntries(
      view,
      tiffStart,
      tiffEnd,
      gpsIfdOffset,
      littleEndian,
    );

    let latRef = 'N';
    let lonRef = 'E';
    let latEntry: IfdEntry | null = null;
    let lonEntry: IfdEntry | null = null;
    let altRef = 0;
    let altEntry: IfdEntry | null = null;

    for (const entry of gpsEntries) {
      if (entry.tag === 0x0001) {
        latRef =
          readAsciiValue(bytes, entry.valueOffset, entry.byteLength).toUpperCase() ||
          'N';
      } else if (entry.tag === 0x0002) {
        latEntry = entry;
      } else if (entry.tag === 0x0003) {
        lonRef =
          readAsciiValue(bytes, entry.valueOffset, entry.byteLength).toUpperCase() ||
          'E';
      } else if (entry.tag === 0x0004) {
        lonEntry = entry;
      } else if (entry.tag === 0x0005 && entry.valueOffset < tiffEnd) {
        altRef = bytes[entry.valueOffset] ?? 0;
      } else if (entry.tag === 0x0006) {
        altEntry = entry;
      }
    }

    if (latEntry && lonEntry) {
      const lat = parseDmsToDecimal(
        view,
        latEntry,
        littleEndian,
        tiffEnd,
        latRef === 'S',
      );
      const lon = parseDmsToDecimal(
        view,
        lonEntry,
        littleEndian,
        tiffEnd,
        lonRef === 'W',
      );

      let altitudeMeters: number | null = null;
      if (altEntry) {
        const altRat = readRationalAt(
          view,
          altEntry.valueOffset,
          littleEndian,
          false,
          tiffEnd,
        );
        if (altRat) {
          const meters = Math.round(altRat.value * 10) / 10;
          altitudeMeters = altRef === 1 ? -meters : meters;
        }
      }

      if (lat !== null && lon !== null) {
        const formatted = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
        gps = {
          latitude: lat,
          longitude: lon,
          latitudeRef: latRef,
          longitudeRef: lonRef,
          altitudeMeters,
          formatted,
        };

        tags.unshift({
          id: 'gps-coords',
          tagHex: '0x8825',
          group: 'gps',
          label: 'GPS 촬영 위치 (위도, 경도)',
          value: formatted,
          sensitive: true,
        });
        if (altitudeMeters !== null) {
          tags.splice(1, 0, {
            id: 'gps-alt',
            tagHex: '0x0006',
            group: 'gps',
            label: 'GPS 고도',
            value: `${altitudeMeters}m`,
            sensitive: true,
          });
        }
      }
    }
  }

  const hasExif = true;
  const hasGps = gps !== null;
  const privacyRisk: ExifParseResult['privacyRisk'] = hasGps
    ? 'high'
    : tags.length > 0 || hasXmpOrComment
      ? 'medium'
      : 'none';

  return {
    valid: true,
    isJpeg: true,
    error: null,
    fileSizeBytes,
    hasExif,
    hasXmpOrComment,
    hasGps,
    privacyRisk,
    byteOrder,
    gps,
    tags,
    segments,
    removableMetadataBytes,
  };
}

/**
 * JPEG에서 APP1(EXIF/XMP), APP13(IPTC), COM 세그먼트 바이트만 제거하고
 * SOS 이후 픽셀 스트림은 100% 무손실로 유지해 새 JPEG Blob을 생성합니다.
 */
export function stripJpegExif(buffer: ArrayBuffer): ExifStripResult {
  const { isJpeg, segments, error } = walkJpegSegments(buffer);
  const originalBytes = buffer.byteLength;

  if (!isJpeg) {
    return {
      valid: false,
      error: error ?? '유효한 JPEG 파일이 아닙니다.',
      strippedBuffer: new ArrayBuffer(0),
      blob: new Blob([], { type: 'image/jpeg' }),
      originalBytes,
      strippedBytes: 0,
      removedBytes: 0,
      removedMarkerNames: [],
    };
  }

  const srcBytes = new Uint8Array(buffer);
  const keptSegments = segments.filter((seg) => !seg.isMetadata);
  const removedSegments = segments.filter((seg) => seg.isMetadata);

  const totalOutLength =
    2 + keptSegments.reduce((sum, seg) => sum + seg.length, 0);
  const outBytes = new Uint8Array(totalOutLength);

  // SOI 헤더(0xFFD8) 기록
  outBytes[0] = 0xff;
  outBytes[1] = 0xd8;

  let cursor = 2;
  for (const seg of keptSegments) {
    const slice = srcBytes.subarray(seg.start, seg.end);
    outBytes.set(slice, cursor);
    cursor += slice.length;
  }

  const strippedBuffer = outBytes.buffer;
  const blob = new Blob([strippedBuffer], { type: 'image/jpeg' });
  const removedBytes = originalBytes - outBytes.byteLength;
  const removedMarkerNames = Array.from(
    new Set(removedSegments.map((seg) => seg.markerName)),
  );

  return {
    valid: true,
    error: null,
    strippedBuffer,
    blob,
    originalBytes,
    strippedBytes: outBytes.byteLength,
    removedBytes: Math.max(0, removedBytes),
    removedMarkerNames,
  };
}

/**
 * 테스트 및 데모("샘플 JPEG로 체험")용 EXIF+GPS 포함 최소 유효 JPEG 바이트를 생성합니다.
 */
export function createSampleJpegWithExif(
  endian: 'II' | 'MM' = 'II',
): Uint8Array {
  const le = endian === 'II';

  const tiffChunks: number[] = [];
  const pushU16 = (arr: number[], val: number) => {
    if (le) {
      arr.push(val & 0xff, (val >> 8) & 0xff);
    } else {
      arr.push((val >> 8) & 0xff, val & 0xff);
    }
  };
  const pushU32 = (arr: number[], val: number) => {
    if (le) {
      arr.push(
        val & 0xff,
        (val >> 8) & 0xff,
        (val >> 16) & 0xff,
        (val >> 24) & 0xff,
      );
    } else {
      arr.push(
        (val >> 24) & 0xff,
        (val >> 16) & 0xff,
        (val >> 8) & 0xff,
        val & 0xff,
      );
    }
  };
  const pushAsciiBytes = (arr: number[], text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      arr.push(text.charCodeAt(i) & 0xff);
    }
    arr.push(0x00);
  };

  interface RawTagDef {
    tag: number;
    type: number;
    count: number;
    inlineBytes?: number[];
    dataBytes?: number[];
    isSubIfdPointer?: 'exif' | 'gps';
  }

  function encodeIfd(
    defs: RawTagDef[],
    ifdStartOffset: number,
  ): { bytes: number[]; endOffset: number } {
    const dirBytes: number[] = [];
    const dataPool: number[] = [];
    const dirHeaderSize = 2 + defs.length * 12 + 4;
    let nextDataOffset = ifdStartOffset + dirHeaderSize;

    pushU16(dirBytes, defs.length);

    for (const def of defs) {
      pushU16(dirBytes, def.tag);
      pushU16(dirBytes, def.type);
      pushU32(dirBytes, def.count);

      if (def.dataBytes) {
        if (def.dataBytes.length <= 4) {
          for (let i = 0; i < 4; i += 1) {
            dirBytes.push(def.dataBytes[i] ?? 0);
          }
        } else {
          pushU32(dirBytes, nextDataOffset);
          for (const b of def.dataBytes) dataPool.push(b);
          if (def.dataBytes.length % 2 === 1) {
            dataPool.push(0);
          }
          nextDataOffset = ifdStartOffset + dirHeaderSize + dataPool.length;
        }
      } else if (def.inlineBytes) {
        for (let i = 0; i < 4; i += 1) {
          dirBytes.push(def.inlineBytes[i] ?? 0);
        }
      } else {
        pushU32(dirBytes, 0);
      }
    }

    pushU32(dirBytes, 0); // next IFD = 0
    return {
      bytes: [...dirBytes, ...dataPool],
      endOffset: ifdStartOffset + dirBytes.length + dataPool.length,
    };
  }

  const encodeShortInline = (v: number): number[] => {
    const b: number[] = [];
    pushU16(b, v);
    pushU16(b, 0);
    return b;
  };
  const encodeLongInline = (v: number): number[] => {
    const b: number[] = [];
    pushU32(b, v);
    return b;
  };
  const encodeRational = (num: number, den: number): number[] => {
    const b: number[] = [];
    pushU32(b, num);
    pushU32(b, den);
    return b;
  };
  const asciiPayload = (s: string): number[] => {
    const b: number[] = [];
    pushAsciiBytes(b, s);
    return b;
  };

  // TIFF Header (8 bytes)
  if (le) {
    tiffChunks.push(0x49, 0x49);
  } else {
    tiffChunks.push(0x4d, 0x4d);
  }
  pushU16(tiffChunks, 42);
  pushU32(tiffChunks, 8);

  const ifd0Start = 8;
  const placeholderExifOffset = 0;
  const placeholderGpsOffset = 0;

  const ifd0Defs: RawTagDef[] = [
    { tag: 0x010f, type: 2, count: 6, dataBytes: asciiPayload('Canon') },
    {
      tag: 0x0110,
      type: 2,
      count: 15,
      dataBytes: asciiPayload('EOS R6 Mark II'),
    },
    { tag: 0x0112, type: 3, count: 1, inlineBytes: encodeShortInline(1) },
    {
      tag: 0x0131,
      type: 2,
      count: 18,
      dataBytes: asciiPayload('Digital Photo Pro'),
    },
    {
      tag: 0x0132,
      type: 2,
      count: 20,
      dataBytes: asciiPayload('2026:11:22 14:30:00'),
    },
    {
      tag: 0x8769,
      type: 4,
      count: 1,
      inlineBytes: encodeLongInline(placeholderExifOffset),
      isSubIfdPointer: 'exif',
    },
    {
      tag: 0x8825,
      type: 4,
      count: 1,
      inlineBytes: encodeLongInline(placeholderGpsOffset),
      isSubIfdPointer: 'gps',
    },
  ];

  const ifd0Pass1 = encodeIfd(ifd0Defs, ifd0Start);
  const exifStart = ifd0Pass1.endOffset;

  const exifDefs: RawTagDef[] = [
    {
      tag: 0x829a,
      type: 5,
      count: 1,
      dataBytes: encodeRational(1, 250),
    },
    {
      tag: 0x829d,
      type: 5,
      count: 1,
      dataBytes: encodeRational(28, 10),
    },
    { tag: 0x8827, type: 3, count: 1, inlineBytes: encodeShortInline(400) },
    {
      tag: 0x9003,
      type: 2,
      count: 20,
      dataBytes: asciiPayload('2026:11:22 14:30:00'),
    },
    {
      tag: 0x920a,
      type: 5,
      count: 1,
      dataBytes: encodeRational(50, 1),
    },
    { tag: 0xa002, type: 4, count: 1, inlineBytes: encodeLongInline(4032) },
    { tag: 0xa003, type: 4, count: 1, inlineBytes: encodeLongInline(3024) },
  ];

  const exifEncoded = encodeIfd(exifDefs, exifStart);
  const gpsStart = exifEncoded.endOffset;

  // 서울 인근 좌표: 37° 33' 58.68" N, 126° 58' 40.80" E
  const gpsDefs: RawTagDef[] = [
    { tag: 0x0001, type: 2, count: 2, inlineBytes: [0x4e, 0x00, 0x00, 0x00] },
    {
      tag: 0x0002,
      type: 5,
      count: 3,
      dataBytes: [
        ...encodeRational(37, 1),
        ...encodeRational(33, 1),
        ...encodeRational(5868, 100),
      ],
    },
    { tag: 0x0003, type: 2, count: 2, inlineBytes: [0x45, 0x00, 0x00, 0x00] },
    {
      tag: 0x0004,
      type: 5,
      count: 3,
      dataBytes: [
        ...encodeRational(126, 1),
        ...encodeRational(58, 1),
        ...encodeRational(4080, 100),
      ],
    },
    { tag: 0x0005, type: 1, count: 1, inlineBytes: [0x00, 0x00, 0x00, 0x00] },
    { tag: 0x0006, type: 5, count: 1, dataBytes: encodeRational(42, 1) },
  ];

  const gpsEncoded = encodeIfd(gpsDefs, gpsStart);

  // 확정된 Exif/GPS Sub-IFD 오프셋으로 IFD0 재인코딩
  ifd0Defs[5].inlineBytes = encodeLongInline(exifStart);
  ifd0Defs[6].inlineBytes = encodeLongInline(gpsStart);
  const ifd0Final = encodeIfd(ifd0Defs, ifd0Start);

  const tiffPayload = [
    ...tiffChunks,
    ...ifd0Final.bytes,
    ...exifEncoded.bytes,
    ...gpsEncoded.bytes,
  ];

  const app1Header = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // Exif\0\0
  const app1Length = 2 + app1Header.length + tiffPayload.length;

  // 최소 유효 JPEG 골격 (SOI + APP1 + SOF0 + SOS + 픽셀 더미 + EOI)
  const sof0Segment = [
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11,
    0x00,
  ];
  const sosAndPixels = [
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0x00,
    0xff, 0xd9,
  ];

  return new Uint8Array([
    0xff,
    0xd8, // SOI
    0xff,
    0xe1, // APP1
    (app1Length >> 8) & 0xff,
    app1Length & 0xff,
    ...app1Header,
    ...tiffPayload,
    ...sof0Segment,
    ...sosAndPixels,
  ]);
}
