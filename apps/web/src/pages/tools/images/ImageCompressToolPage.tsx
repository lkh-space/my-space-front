import React, { useMemo, useState } from 'react';
import {
  buildProcessedImageFilename,
  calculateSavingsStats,
  createSamplePngBytes,
  createStoreZipBlob,
  formatFileSize,
  IMAGE_FORMAT_LABEL,
  processImageLocally,
  readImageDimensions,
  readImageFileBuffer,
  validateImageBuffer,
  type SupportedImageFormat,
} from '../../../features/image-tools';
import { triggerBlobDownload } from '../../../shared/api/download';
import {
  Button,
  FileDropzone,
  FilterChip,
  FixedResultPanel,
  InlineCallout,
  SegmentedControl,
  StateView,
  StatusBadge,
  useToast,
} from '../../../shared/ui';
import './image-tools.css';

type CompressionMode = 'lossy' | 'lossless';
type OutputFormatPolicy = 'keep' | 'webp';

interface CompressFileItem {
  id: string;
  name: string;
  originalBytes: number;
  buffer: ArrayBuffer;
  sourceFormat: SupportedImageFormat | null;
  width: number;
  height: number;
  validationError: string | null;
  status: 'idle' | 'processing' | 'done' | 'error';
  progress: number;
  outputBuffer: ArrayBuffer | null;
  outputBlob: Blob | null;
  outputName: string | null;
  outputBytes: number | null;
  fallbackWarning: string | null;
  processError: string | null;
}

const QUALITY_PRESETS = [
  { label: '최대 절감 (60%)', value: 60 },
  { label: '균형 (80%)', value: 80 },
  { label: '고화질 (92%)', value: 92 },
] as const;

export const ImageCompressToolPage: React.FC = () => {
  const { showToast } = useToast();
  const [items, setItems] = useState<CompressFileItem[]>([]);
  const [nextSeq, setNextSeq] = useState(1);
  const [compressionMode, setCompressionMode] =
    useState<CompressionMode>('lossy');
  const [quality, setQuality] = useState(80);
  const [formatPolicy, setFormatPolicy] =
    useState<OutputFormatPolicy>('keep');
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);

  const validItems = useMemo(
    () => items.filter((item) => !item.validationError && item.sourceFormat),
    [items],
  );

  const completedItems = useMemo(
    () => validItems.filter((item) => item.status === 'done' && item.outputBlob),
    [validItems],
  );

  const totalOriginalBytes = useMemo(
    () => validItems.reduce((sum, item) => sum + item.originalBytes, 0),
    [validItems],
  );

  const totalCompressedBytes = useMemo(
    () =>
      completedItems.reduce(
        (sum, item) => sum + (item.outputBytes ?? item.originalBytes),
        0,
      ),
    [completedItems],
  );

  const totalSavings = useMemo(
    () => calculateSavingsStats(totalOriginalBytes, totalCompressedBytes),
    [totalOriginalBytes, totalCompressedBytes],
  );

  const handleFilesSelected = async (incoming: File[]) => {
    const appended: CompressFileItem[] = [];
    let seq = nextSeq;

    for (const file of incoming) {
      const id = `cmp-img-${seq}`;
      seq += 1;

      try {
        const buffer = await readImageFileBuffer(file);
        const validation = validateImageBuffer(buffer, file.name, file.size);

        if (!validation.valid || !validation.format) {
          appended.push({
            id,
            name: file.name,
            originalBytes: file.size,
            buffer: new ArrayBuffer(0),
            sourceFormat: null,
            width: 0,
            height: 0,
            validationError: validation.error,
            status: 'error',
            progress: 0,
            outputBuffer: null,
            outputBlob: null,
            outputName: null,
            outputBytes: null,
            fallbackWarning: null,
            processError: null,
          });
          continue;
        }

        const dims = await readImageDimensions(buffer, validation.format);
        appended.push({
          id,
          name: file.name,
          originalBytes: file.size,
          buffer,
          sourceFormat: validation.format,
          width: dims.width,
          height: dims.height,
          validationError: null,
          status: 'idle',
          progress: 0,
          outputBuffer: null,
          outputBlob: null,
          outputName: null,
          outputBytes: null,
          fallbackWarning: null,
          processError: null,
        });
      } catch {
        appended.push({
          id,
          name: file.name,
          originalBytes: file.size,
          buffer: new ArrayBuffer(0),
          sourceFormat: null,
          width: 0,
          height: 0,
          validationError: '파일을 읽는 중 오류가 발생했습니다.',
          status: 'error',
          progress: 0,
          outputBuffer: null,
          outputBlob: null,
          outputName: null,
          outputBytes: null,
          fallbackWarning: null,
          processError: null,
        });
      }
    }

    setNextSeq(seq);
    setItems((prev) => [...prev, ...appended]);
  };

  const handleLoadSample = () => {
    const sampleBytes = createSamplePngBytes();
    const buffer = sampleBytes.buffer.slice(0);
    const id = `cmp-img-${nextSeq}`;
    setNextSeq((prev) => prev + 1);

    setItems((prev) => [
      ...prev,
      {
        id,
        name: `sample-graphic-${nextSeq}.png`,
        originalBytes: buffer.byteLength,
        buffer,
        sourceFormat: 'png',
        width: 16,
        height: 16,
        validationError: null,
        status: 'idle',
        progress: 0,
        outputBuffer: null,
        outputBlob: null,
        outputName: null,
        outputBytes: null,
        fallbackWarning: null,
        processError: null,
      },
    ]);

    showToast({
      message: '테스트용 16×16 PNG 샘플 이미지를 추가했습니다.',
      variant: 'info',
    });
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const resolveTargetFormat = (
    sourceFormat: SupportedImageFormat,
  ): SupportedImageFormat => {
    if (compressionMode === 'lossless') return 'png';
    if (formatPolicy === 'webp') return 'webp';
    return sourceFormat;
  };

  const handleRunCompression = async () => {
    if (validItems.length === 0 || isBatchProcessing) return;

    setIsBatchProcessing(true);
    let successCount = 0;

    for (const item of validItems) {
      if (!item.sourceFormat) continue;
      const targetFormat = resolveTargetFormat(item.sourceFormat);

      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? { ...row, status: 'processing', progress: 10, processError: null }
            : row,
        ),
      );

      try {
        const res = await processImageLocally(item.buffer, {
          sourceFormat: item.sourceFormat,
          targetFormat,
          quality: compressionMode === 'lossless' ? 100 : quality,
          onProgress: (percent) => {
            setItems((prev) =>
              prev.map((row) =>
                row.id === item.id ? { ...row, progress: percent } : row,
              ),
            );
          },
        });

        const outputName = buildProcessedImageFilename(
          item.name,
          targetFormat,
          '_compressed',
        );

        setItems((prev) =>
          prev.map((row) =>
            row.id === item.id
              ? {
                  ...row,
                  status: 'done',
                  progress: 100,
                  outputBuffer: res.buffer,
                  outputBlob: res.blob,
                  outputName,
                  outputBytes: res.buffer.byteLength,
                  fallbackWarning: res.fallbackWarning,
                  processError: null,
                }
              : row,
          ),
        );
        successCount += 1;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : '이미지 압축 중 오류가 발생했습니다.';
        setItems((prev) =>
          prev.map((row) =>
            row.id === item.id
              ? { ...row, status: 'error', progress: 0, processError: msg }
              : row,
          ),
        );
      }
    }

    setIsBatchProcessing(false);
    if (successCount > 0) {
      showToast({
        message: `${successCount}개 이미지 압축을 완료했습니다.`,
        variant: 'success',
      });
    }
  };

  const handleDownloadSingle = (item: CompressFileItem) => {
    if (!item.outputBlob || !item.outputName) return;
    triggerBlobDownload(item.outputBlob, item.outputName);
    showToast({
      message: `${item.outputName} 다운로드를 시작했습니다.`,
      variant: 'success',
    });
  };

  const handleDownloadResult = () => {
    if (completedItems.length === 0) return;

    if (completedItems.length === 1) {
      handleDownloadSingle(completedItems[0]);
      return;
    }

    const zipEntries = completedItems
      .filter((item) => item.outputBuffer && item.outputName)
      .map((item) => ({
        name: item.outputName as string,
        data: new Uint8Array(item.outputBuffer as ArrayBuffer),
      }));

    const zipBlob = createStoreZipBlob(zipEntries);
    triggerBlobDownload(zipBlob, 'compressed-images.zip');
    showToast({
      message: `${zipEntries.length}개 압축 이미지를 ZIP 파일로 다운로드합니다.`,
      variant: 'success',
    });
  };

  const allValidDone =
    validItems.length > 0 && completedItems.length === validItems.length;

  return (
    <div className="img-tool-page">
      <header className="img-tool-header">
        <div className="img-tool-heading">
          <div className="img-tool-title-row">
            <h1 className="img-tool-title">이미지 압축</h1>
            <StatusBadge variant="success">
              Web Worker 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="img-tool-subtitle">
            서버 업로드 없이 Web Worker 스레드에서 여러 이미지 용량을 일괄 압축하고 전후 절감률을 비교합니다.
          </p>
        </div>

        <div className="img-tool-actions">
          <Button variant="secondary" size="sm" onClick={handleLoadSample}>
            샘플 이미지로 체험
          </Button>
          {items.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setItems([])}
            >
              목록 비우기
            </Button>
          )}
        </div>
      </header>

      <FileDropzone
        accept="image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif"
        multiple
        maxFileSizeMb={50}
        processingScopeLabel="Web Worker 브라우저 로컬 처리"
        title="압축할 이미지를 끌어다 놓거나 파일 선택 버튼을 누르세요"
        description="JPEG, PNG, WebP, AVIF 포맷 지원 · 파일당 최대 50MB"
        buttonLabel="이미지 파일 선택"
        onFilesSelected={(files) => {
          void handleFilesSelected(files);
        }}
      />

      <div className="img-two-col">
        {/* 좌측: 압축 옵션 */}
        <section className="img-panel" aria-label="압축 옵션 설정">
          <h2 className="img-panel-title">압축 설정</h2>

          <div className="img-field-group">
            <span className="img-field-label">압축 방식</span>
            <SegmentedControl
              ariaLabel="압축 방식 선택"
              size="sm"
              value={compressionMode}
              onChange={(val) => setCompressionMode(val as CompressionMode)}
              options={[
                { value: 'lossy', label: '손실 압축 (권장)' },
                { value: 'lossless', label: '무손실 압축 (PNG)' },
              ]}
            />
          </div>

          <div className="img-field-group">
            <div className="img-field-header">
              <label htmlFor="compress-quality" className="img-field-label">
                압축 품질
              </label>
              <span className="img-mono-num">
                {compressionMode === 'lossless' ? '100% (무손실)' : `${quality}%`}
              </span>
            </div>
            <input
              id="compress-quality"
              type="range"
              min={1}
              max={100}
              value={compressionMode === 'lossless' ? 100 : quality}
              disabled={compressionMode === 'lossless'}
              className="img-range-input"
              onChange={(e) => setQuality(Number(e.target.value))}
            />
            {compressionMode === 'lossy' ? (
              <div className="img-chip-row">
                {QUALITY_PRESETS.map((preset) => (
                  <FilterChip
                    key={preset.label}
                    label={preset.label}
                    selected={quality === preset.value}
                    onClick={() => setQuality(preset.value)}
                  />
                ))}
              </div>
            ) : (
              <InlineCallout variant="info">
                무손실 모드는 화질 저하 없는 PNG로 인코딩하며, 원본이 이미 고압축된 JPEG/WebP인 경우 용량이 줄지 않을 수 있습니다.
              </InlineCallout>
            )}
          </div>

          {compressionMode === 'lossy' && (
            <div className="img-field-group">
              <span className="img-field-label">출력 포맷 정책</span>
              <SegmentedControl
                ariaLabel="출력 포맷 정책 선택"
                size="sm"
                value={formatPolicy}
                onChange={(val) => setFormatPolicy(val as OutputFormatPolicy)}
                options={[
                  { value: 'keep', label: '원본 포맷 유지' },
                  { value: 'webp', label: 'WebP로 최적화' },
                ]}
              />
            </div>
          )}
        </section>

        {/* 우측: 파일 및 절감률 비교 리스트 */}
        <section className="img-panel" aria-label="이미지 압축 대기 및 결과 목록">
          <div className="img-panel-header">
            <h2 className="img-panel-title">파일 목록 ({items.length}개)</h2>
            {completedItems.length > 0 && (
              <StatusBadge
                variant={totalSavings.isSmaller ? 'success' : 'neutral'}
              >
                총 {formatFileSize(totalOriginalBytes)} →{' '}
                {formatFileSize(totalCompressedBytes)} (
                {totalSavings.isSmaller
                  ? `-${totalSavings.savedPercent}%`
                  : `+${Math.abs(totalSavings.savedPercent)}%`}
                )
              </StatusBadge>
            )}
          </div>

          {items.length === 0 ? (
            <StateView
              kind="empty"
              compact
              title="압축할 이미지를 추가해주세요"
              description="여러 장을 한 번에 추가해 용량을 비교하고 ZIP으로 묶어 내려받을 수 있습니다."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleLoadSample}
                >
                  샘플 이미지로 체험
                </Button>
              }
            />
          ) : (
            <div className="img-item-list">
              {items.map((item) => {
                const stats =
                  item.outputBytes !== null
                    ? calculateSavingsStats(item.originalBytes, item.outputBytes)
                    : null;

                return (
                  <div
                    key={item.id}
                    className={`img-item-card ${
                      item.validationError || item.status === 'error'
                        ? 'is-error'
                        : ''
                    }`}
                  >
                    <div className="img-item-top">
                      <div className="img-item-info">
                        <span className="img-item-select-btn">{item.name}</span>
                        <span className="img-item-meta">
                          {item.sourceFormat
                            ? `${IMAGE_FORMAT_LABEL[item.sourceFormat]} · `
                            : ''}
                          {item.width > 0 ? `${item.width}×${item.height} · ` : ''}
                          원본 {formatFileSize(item.originalBytes)}
                          {item.outputBytes !== null
                            ? ` → ${formatFileSize(item.outputBytes)}`
                            : ''}
                        </span>
                      </div>

                      <div className="img-item-controls">
                        {item.validationError || item.status === 'error' ? (
                          <StatusBadge variant="danger">처리 불가</StatusBadge>
                        ) : item.status === 'processing' ? (
                          <StatusBadge variant="info">
                            처리 중 {item.progress}%
                          </StatusBadge>
                        ) : item.status === 'done' && stats ? (
                          <StatusBadge
                            variant={stats.isSmaller ? 'success' : 'warning'}
                          >
                            {stats.isSmaller
                              ? `-${stats.savedPercent}% 절감`
                              : '용량 증가'}
                          </StatusBadge>
                        ) : (
                          <StatusBadge variant="neutral">대기 중</StatusBadge>
                        )}

                        {item.status === 'done' && item.outputBlob && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleDownloadSingle(item)}
                          >
                            다운로드
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`${item.name} 제거`}
                          onClick={() => handleRemoveItem(item.id)}
                        >
                          ×
                        </Button>
                      </div>
                    </div>

                    {item.status === 'processing' && (
                      <div
                        className="img-progress-track"
                        role="progressbar"
                        aria-valuenow={item.progress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="img-progress-fill"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    )}

                    {(item.validationError || item.processError) && (
                      <div className="img-error-text">
                        {item.validationError ?? item.processError}
                      </div>
                    )}

                    {item.fallbackWarning && (
                      <div className="img-item-meta">{item.fallbackWarning}</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <FixedResultPanel
        visible={items.length > 0}
        summaryTitle={
          allValidDone ? '이미지 압축 완료' : '이미지 압축 실행 준비'
        }
        summaryMeta={
          validItems.length === 0
            ? '유효한 이미지 파일을 추가해주세요.'
            : allValidDone
              ? `${completedItems.length}개 완료 · ${formatFileSize(totalOriginalBytes)} → ${formatFileSize(totalCompressedBytes)}`
              : `유효 이미지 ${validItems.length}개 · 품질 ${
                  compressionMode === 'lossless' ? '100%(무손실)' : `${quality}%`
                }`
        }
        secondaryAction={
          allValidDone ? (
            <Button
              variant="secondary"
              disabled={isBatchProcessing}
              onClick={() => {
                void handleRunCompression();
              }}
            >
              다시 압축
            </Button>
          ) : undefined
        }
        primaryAction={
          allValidDone ? (
            <Button variant="primary" onClick={handleDownloadResult}>
              {completedItems.length > 1
                ? `일괄 ZIP 다운로드 (${completedItems.length})`
                : '압축 이미지 다운로드'}
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={validItems.length === 0 || isBatchProcessing}
              isLoading={isBatchProcessing}
              onClick={() => {
                void handleRunCompression();
              }}
            >
              이미지 압축 실행
            </Button>
          )
        }
      />
    </div>
  );
};

export default ImageCompressToolPage;
