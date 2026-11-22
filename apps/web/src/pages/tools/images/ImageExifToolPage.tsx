import React, { useMemo, useState } from 'react';
import {
  createSampleJpegWithExif,
  parseJpegExif,
  stripJpegExif,
  type ExifParseResult,
  type ExifTagGroup,
} from '../../../features/image-exif';
import { triggerBlobDownload } from '../../../shared/api/download';
import {
  Button,
  InlineCallout,
  FileDropzone,
  StateView,
  StatusBadge,
  useToast,
} from '../../../shared/ui';
import './image-exif.css';

const MAX_IMAGE_SIZE_BYTES = 50 * 1024 * 1024; // 50MB

interface ManagedExifFile {
  id: string;
  name: string;
  sizeBytes: number;
  buffer: ArrayBuffer;
  parseResult: ExifParseResult;
  strippedBytesRemoved: number | null;
  sizeError?: string;
}

const GROUP_LABELS: Record<ExifTagGroup, string> = {
  gps: '위치(GPS)',
  camera: '카메라·렌즈',
  shooting: '촬영 설정',
  file: '파일·기기',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes.toLocaleString('ko-KR')} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function makeStrippedFilename(originalName: string): string {
  const withoutExt = originalName.replace(/\.(jpe?g)$/i, '').trim() || 'image';
  return `${withoutExt}_no_exif.jpg`;
}

async function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('바이너리 버퍼를 읽을 수 없습니다.'));
      }
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error('파일 읽기에 실패했습니다.'));
    reader.readAsArrayBuffer(file);
  });
}

export const ImageExifToolPage: React.FC = () => {
  const { showToast } = useToast();
  const [files, setFiles] = useState<ManagedExifFile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nextSeq, setNextSeq] = useState(1);

  const selectedFile = useMemo(
    () => files.find((item) => item.id === selectedId) ?? files[0] ?? null,
    [files, selectedId],
  );

  const strippableFiles = useMemo(
    () =>
      files.filter(
        (item) =>
          !item.sizeError &&
          item.parseResult.isJpeg &&
          (item.parseResult.hasExif ||
            item.parseResult.hasXmpOrComment ||
            item.parseResult.removableMetadataBytes > 0),
      ),
    [files],
  );

  const handleFilesSelected = async (incoming: File[]) => {
    const added: ManagedExifFile[] = [];
    let seq = nextSeq;

    for (const file of incoming) {
      const id = `exif-file-${seq}`;
      seq += 1;

      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        added.push({
          id,
          name: file.name,
          sizeBytes: file.size,
          buffer: new ArrayBuffer(0),
          parseResult: parseJpegExif(new ArrayBuffer(0)),
          strippedBytesRemoved: null,
          sizeError: '파일 크기가 50MB 제한을 초과했습니다.',
        });
        continue;
      }

      const buffer = await readFileAsArrayBuffer(file);
      const parseResult = parseJpegExif(buffer);
      added.push({
        id,
        name: file.name,
        sizeBytes: file.size,
        buffer,
        parseResult,
        strippedBytesRemoved: null,
      });
    }

    setNextSeq(seq);
    setFiles((prev) => [...prev, ...added]);
    if (added[0]) {
      setSelectedId(added[0].id);
    }
  };

  const handleLoadSample = () => {
    const sampleBytes = createSampleJpegWithExif('II');
    const sampleBuffer = sampleBytes.buffer.slice(
      sampleBytes.byteOffset,
      sampleBytes.byteOffset + sampleBytes.byteLength,
    ) as ArrayBuffer;
    const parseResult = parseJpegExif(sampleBuffer);
    const id = `exif-file-${nextSeq}`;
    setNextSeq((prev) => prev + 1);

    const sampleItem: ManagedExifFile = {
      id,
      name: 'sample-photo-with-gps.jpg',
      sizeBytes: sampleBuffer.byteLength,
      buffer: sampleBuffer,
      parseResult,
      strippedBytesRemoved: null,
    };

    setFiles((prev) => [...prev, sampleItem]);
    setSelectedId(id);
    showToast({
      message: 'EXIF·GPS 정보가 포함된 샘플 JPEG 이미지를 불러왔습니다.',
      variant: 'info',
    });
  };

  const handleRemoveFile = (id: string) => {
    setFiles((prev) => {
      const next = prev.filter((f) => f.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleStripSingle = (target: ManagedExifFile) => {
    if (target.sizeError || !target.parseResult.isJpeg) return;

    const stripped = stripJpegExif(target.buffer);
    if (!stripped.valid) {
      showToast({
        message: stripped.error ?? 'EXIF 제거에 실패했습니다.',
        variant: 'danger',
      });
      return;
    }

    const downloadName = makeStrippedFilename(target.name);
    triggerBlobDownload(stripped.blob, downloadName);

    const reparsed = parseJpegExif(stripped.strippedBuffer);
    setFiles((prev) =>
      prev.map((item) =>
        item.id === target.id
          ? {
              ...item,
              sizeBytes: stripped.strippedBytes,
              buffer: stripped.strippedBuffer,
              parseResult: reparsed,
              strippedBytesRemoved: stripped.removedBytes,
            }
          : item,
      ),
    );

    showToast({
      message: `${downloadName} 다운로드 완료 (${formatBytes(stripped.removedBytes)} 메타데이터 무손실 제거)`,
      variant: 'success',
    });
  };

  const handleStripBatch = () => {
    if (strippableFiles.length === 0) return;

    let totalRemoved = 0;
    let processedCount = 0;
    const updatedMap = new Map<
      string,
      { buffer: ArrayBuffer; parseResult: ExifParseResult; removedBytes: number }
    >();

    for (const item of strippableFiles) {
      const stripped = stripJpegExif(item.buffer);
      if (!stripped.valid) continue;

      triggerBlobDownload(stripped.blob, makeStrippedFilename(item.name));
      totalRemoved += stripped.removedBytes;
      processedCount += 1;
      updatedMap.set(item.id, {
        buffer: stripped.strippedBuffer,
        parseResult: parseJpegExif(stripped.strippedBuffer),
        removedBytes: stripped.removedBytes,
      });
    }

    if (processedCount === 0) return;

    setFiles((prev) =>
      prev.map((item) => {
        const updated = updatedMap.get(item.id);
        if (!updated) return item;
        return {
          ...item,
          sizeBytes: updated.buffer.byteLength,
          buffer: updated.buffer,
          parseResult: updated.parseResult,
          strippedBytesRemoved: updated.removedBytes,
        };
      }),
    );

    showToast({
      message: `${processedCount}개 파일의 메타데이터 총 ${formatBytes(totalRemoved)}를 무손실 제거했습니다.`,
      variant: 'success',
    });
  };

  return (
    <div className="exif-tool-page">
      <header className="exif-tool-header">
        <div className="exif-tool-heading">
          <div className="exif-tool-title-row">
            <h1 className="exif-tool-title">EXIF 조회·제거</h1>
            <StatusBadge variant="success">
              100% 브라우저 로컬 · 서버 전송 없음
            </StatusBadge>
          </div>
          <p className="exif-tool-subtitle">
            외부 라이브러리 없이 JPEG 바이너리를 직접 분석해 GPS·촬영 기기 정보를 조회하고 픽셀 무손실로 일괄 제거합니다.
          </p>
        </div>

        <div className="exif-tool-actions">
          <Button variant="secondary" size="sm" onClick={handleLoadSample}>
            샘플 JPEG로 체험
          </Button>
          {strippableFiles.length > 0 && (
            <Button variant="primary" size="sm" onClick={handleStripBatch}>
              EXIF 일괄 제거 다운로드 ({strippableFiles.length})
            </Button>
          )}
          {files.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFiles([]);
                setSelectedId(null);
              }}
            >
              목록 비우기
            </Button>
          )}
        </div>
      </header>

      <FileDropzone
        accept="image/jpeg,.jpg,.jpeg"
        multiple
        maxFileSizeMb={50}
        processingScopeLabel="100% 브라우저 로컬 · 서버 전송 없음"
        title="EXIF 메타데이터를 검사할 JPEG(.jpg, .jpeg) 사진을 끌어다 놓거나 선택하세요"
        description="픽셀 재인코딩 없이 APP1(EXIF/XMP)·APP13·COM 세그먼트만 무손실 제거합니다. (파일당 최대 50MB)"
        buttonLabel="JPEG 파일 선택"
        onFilesSelected={(selected) => {
          void handleFilesSelected(selected);
        }}
      />

      <div className="exif-two-col">
        {/* 좌측: 업로드된 이미지 목록 */}
        <section className="exif-panel" aria-label="검사 대상 JPEG 목록">
          <div className="exif-panel-header">
            <h2 className="exif-panel-title">파일 목록 ({files.length}개)</h2>
          </div>

          {files.length === 0 ? (
            <StateView
              kind="empty"
              compact
              title="검사할 JPEG 이미지가 없습니다"
              description="사진 파일을 추가하거나 상단의 '샘플 JPEG로 체험' 버튼으로 바로 테스트해보세요."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleLoadSample}
                >
                  샘플 JPEG로 체험
                </Button>
              }
            />
          ) : (
            <div className="exif-file-list">
              {files.map((item) => {
                const isSelected = selectedFile?.id === item.id;
                const hasError = Boolean(item.sizeError || !item.parseResult.isJpeg);
                return (
                  <div
                    key={item.id}
                    className={`exif-file-card ${isSelected ? 'is-selected' : ''} ${
                      hasError ? 'is-error' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className="exif-file-select-btn"
                      onClick={() => setSelectedId(item.id)}
                    >
                      <span className="exif-file-name">{item.name}</span>
                      <span className="exif-file-meta">
                        {formatBytes(item.sizeBytes)}
                        {item.strippedBytesRemoved !== null
                          ? ` · ${formatBytes(item.strippedBytesRemoved)} 제거됨`
                          : ''}
                      </span>
                    </button>

                    <div className="exif-file-badges">
                      {item.sizeError ? (
                        <StatusBadge variant="danger">용량 초과</StatusBadge>
                      ) : !item.parseResult.isJpeg ? (
                        <StatusBadge variant="danger">비지원 포맷</StatusBadge>
                      ) : item.parseResult.hasGps ? (
                        <StatusBadge variant="danger">GPS 노출</StatusBadge>
                      ) : item.parseResult.hasExif ||
                        item.parseResult.hasXmpOrComment ? (
                        <StatusBadge variant="warning">EXIF 포함</StatusBadge>
                      ) : (
                        <StatusBadge variant="success">
                          메타데이터 없음
                        </StatusBadge>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`${item.name} 목록에서 제거`}
                        onClick={() => handleRemoveFile(item.id)}
                      >
                        ×
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 우측: 선택 파일 EXIF 분석 상세 & 무손실 제거 */}
        <section className="exif-panel" aria-label="EXIF 메타데이터 분석 결과">
          <div className="exif-panel-header">
            <h2 className="exif-panel-title">메타데이터 분석 및 제거</h2>
            {selectedFile &&
              !selectedFile.sizeError &&
              selectedFile.parseResult.isJpeg &&
              (selectedFile.parseResult.hasExif ||
                selectedFile.parseResult.hasXmpOrComment ||
                selectedFile.parseResult.removableMetadataBytes > 0) && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleStripSingle(selectedFile)}
                >
                  EXIF 제거 후 무손실 다운로드
                </Button>
              )}
          </div>

          {!selectedFile ? (
            <StateView
              kind="empty"
              title="파일을 선택해주세요"
              description="좌측 목록에서 JPEG 파일을 선택하면 촬영 위치(GPS), 카메라 정보, 세그먼트 구성을 확인할 수 있습니다."
            />
          ) : selectedFile.sizeError ? (
            <InlineCallout variant="danger" title="파일 크기 제한 초과">
              {selectedFile.sizeError} (허용 최대 크기: 50MB)
            </InlineCallout>
          ) : !selectedFile.parseResult.isJpeg ? (
            <InlineCallout variant="danger" title="지원하지 않는 파일 형식">
              JPEG(.jpg, .jpeg) 파일만 EXIF 직접 파싱을 지원합니다. (감지된 오류:{' '}
              {selectedFile.parseResult.error})
            </InlineCallout>
          ) : (
            <>
              {selectedFile.strippedBytesRemoved !== null && (
                <InlineCallout variant="success" title="무손실 EXIF 제거 완료">
                  원본 이미지 픽셀 데이터(SOS 이후 스트림)를 손대지 않고
                  메타데이터{' '}
                  <strong>
                    {formatBytes(selectedFile.strippedBytesRemoved)}
                  </strong>
                  를 제거한 파일을 다운로드했습니다.
                </InlineCallout>
              )}

              {selectedFile.parseResult.gps && (
                <InlineCallout variant="danger" title="GPS 위치 정보 노출 주의">
                  이 사진에는 실제 촬영 장소의 위도·경도 좌표가 포함되어 있습니다. 외부 공유 전 EXIF 제거를 권장합니다.
                  <div className="exif-gps-box">
                    <span>
                      좌표: {selectedFile.parseResult.gps.formatted} (
                      {selectedFile.parseResult.gps.latitudeRef}/
                      {selectedFile.parseResult.gps.longitudeRef})
                    </span>
                    {selectedFile.parseResult.gps.altitudeMeters !== null && (
                      <span>
                        고도: {selectedFile.parseResult.gps.altitudeMeters}m
                      </span>
                    )}
                  </div>
                </InlineCallout>
              )}

              <div className="exif-summary-grid">
                <div className="exif-summary-card">
                  <span className="exif-summary-label">현재 파일 크기</span>
                  <span className="exif-summary-value">
                    {formatBytes(selectedFile.parseResult.fileSizeBytes)}
                  </span>
                </div>
                <div className="exif-summary-card">
                  <span className="exif-summary-label">제거 가능 메타데이터</span>
                  <span className="exif-summary-value">
                    {formatBytes(
                      selectedFile.parseResult.removableMetadataBytes,
                    )}
                  </span>
                </div>
                <div className="exif-summary-card">
                  <span className="exif-summary-label">TIFF 바이트 순서</span>
                  <span className="exif-summary-value">
                    {selectedFile.parseResult.byteOrder === 'II'
                      ? 'Little Endian (II)'
                      : selectedFile.parseResult.byteOrder === 'MM'
                        ? 'Big Endian (MM)'
                        : '해당 없음'}
                  </span>
                </div>
              </div>

              {!selectedFile.parseResult.hasExif &&
              !selectedFile.parseResult.hasXmpOrComment &&
              selectedFile.parseResult.removableMetadataBytes === 0 ? (
                <StateView
                  kind="success"
                  compact
                  title="이 이미지에는 EXIF 메타데이터가 없습니다"
                  description="APP1(EXIF/XMP), APP13, COM 메타 세그먼트가 포함되지 않아 개인정보 노출 위험이 없습니다."
                />
              ) : selectedFile.parseResult.tags.length === 0 ? (
                <InlineCallout variant="warning" title="비표준·확장 메타 세그먼트 감지">
                  파싱 가능한 EXIF IFD 태그는 없으나 APP1(XMP), APP13 또는 주석(COM) 세그먼트({formatBytes(selectedFile.parseResult.removableMetadataBytes)})가 남아있어 제거할 수 있습니다.
                </InlineCallout>
              ) : (
                <div className="exif-table-wrap">
                  <table className="exif-table">
                    <thead>
                      <tr>
                        <th>구분</th>
                        <th>항목 (Tag)</th>
                        <th>값</th>
                        <th>개인정보</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedFile.parseResult.tags.map((tag) => (
                        <tr
                          key={tag.id}
                          className={tag.sensitive ? 'is-sensitive' : undefined}
                        >
                          <td>
                            <StatusBadge variant="neutral">
                              {GROUP_LABELS[tag.group]}
                            </StatusBadge>
                          </td>
                          <td>
                            {tag.label}{' '}
                            <span className="exif-mono">({tag.tagHex})</span>
                          </td>
                          <td>{tag.value}</td>
                          <td>
                            {tag.sensitive ? (
                              <StatusBadge variant="danger">민감</StatusBadge>
                            ) : (
                              <StatusBadge variant="neutral">일반</StatusBadge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div>
                <h3
                  style={{
                    fontSize: '13px',
                    fontWeight: 600,
                    color: 'var(--color-text-secondary)',
                    marginBottom: '8px',
                  }}
                >
                  JPEG 세그먼트 구조 ({selectedFile.parseResult.segments.length}개)
                </h3>
                <div className="exif-segment-chips">
                  {selectedFile.parseResult.segments.map((seg, idx) => (
                    <StatusBadge
                      key={`${seg.marker}-${idx}`}
                      variant={seg.isMetadata ? 'warning' : 'neutral'}
                    >
                      {seg.markerName} · {formatBytes(seg.length)}
                      {seg.isMetadata ? ' (제거 대상)' : ''}
                    </StatusBadge>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default ImageExifToolPage;
