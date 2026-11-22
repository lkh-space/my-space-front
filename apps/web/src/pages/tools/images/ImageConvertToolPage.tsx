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

interface ConvertFileItem {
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

const BG_COLOR_PRESETS = [
  { label: '흰색', value: '#FFFFFF' },
  { label: '검정', value: '#000000' },
  { label: '밝은 회색', value: '#F1F5F9' },
] as const;

export const ImageConvertToolPage: React.FC = () => {
  const { showToast } = useToast();
  const [items, setItems] = useState<ConvertFileItem[]>([]);
  const [nextSeq, setNextSeq] = useState(1);

  const [targetFormat, setTargetFormat] =
    useState<SupportedImageFormat>('webp');
  const [quality, setQuality] = useState(85);
  const [backgroundColor, setBackgroundColor] = useState('#FFFFFF');
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);

  const validItems = useMemo(
    () => items.filter((item) => !item.validationError && item.sourceFormat),
    [items],
  );

  const completedItems = useMemo(
    () => validItems.filter((item) => item.status === 'done' && item.outputBlob),
    [validItems],
  );

  const handleFilesSelected = async (incoming: File[]) => {
    const appended: ConvertFileItem[] = [];
    let seq = nextSeq;

    for (const file of incoming) {
      const id = `cvt-img-${seq}`;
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
    const id = `cvt-img-${nextSeq}`;
    setNextSeq((prev) => prev + 1);

    setItems((prev) => [
      ...prev,
      {
        id,
        name: `sample-transparent-${nextSeq}.png`,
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
      message: '투명 테두리가 포함된 16×16 PNG 샘플 이미지를 추가했습니다.',
      variant: 'info',
    });
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleRunConversion = async () => {
    if (validItems.length === 0 || isBatchProcessing) return;

    setIsBatchProcessing(true);
    let successCount = 0;

    for (const item of validItems) {
      if (!item.sourceFormat) continue;

      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? {
                ...row,
                status: 'processing',
                progress: 15,
                processError: null,
                fallbackWarning: null,
              }
            : row,
        ),
      );

      try {
        const res = await processImageLocally(item.buffer, {
          sourceFormat: item.sourceFormat,
          targetFormat,
          quality: targetFormat === 'png' ? 100 : quality,
          backgroundColor:
            targetFormat === 'jpeg' ? backgroundColor : undefined,
          onProgress: (percent) => {
            setItems((prev) =>
              prev.map((row) =>
                row.id === item.id ? { ...row, progress: percent } : row,
              ),
            );
          },
        });

        const outputName = buildProcessedImageFilename(item.name, targetFormat);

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
            : '이미지 포맷 변환 중 오류가 발생했습니다.';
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
        message: `${successCount}개 이미지를 ${IMAGE_FORMAT_LABEL[targetFormat]} 포맷으로 변환했습니다.`,
        variant: 'success',
      });
    }
  };

  const handleDownloadSingle = (item: ConvertFileItem) => {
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
    triggerBlobDownload(zipBlob, `converted-${targetFormat}.zip`);
    showToast({
      message: `${zipEntries.length}개 변환 이미지를 ZIP 파일로 다운로드합니다.`,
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
            <h1 className="img-tool-title">이미지 포맷 변환</h1>
            <StatusBadge variant="success">
              Web Worker 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="img-tool-subtitle">
            WebP, JPEG, PNG, AVIF 포맷 간 변환과 JPEG 전환 시 투명 배경 채움색 지정을 브라우저에서 즉시 처리합니다.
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
        title="포맷을 변환할 이미지를 끌어다 놓거나 파일 선택 버튼을 누르세요"
        description="JPEG, PNG, WebP, AVIF 포맷 지원 · 파일당 최대 50MB"
        buttonLabel="이미지 파일 선택"
        onFilesSelected={(files) => {
          void handleFilesSelected(files);
        }}
      />

      <div className="img-two-col">
        {/* 좌측: 변환 파라미터 */}
        <section className="img-panel" aria-label="포맷 변환 설정">
          <h2 className="img-panel-title">변환 옵션</h2>

          <div className="img-field-group">
            <span className="img-field-label">목표 포맷</span>
            <SegmentedControl
              ariaLabel="변환 목표 포맷 선택"
              size="sm"
              value={targetFormat}
              onChange={(val) => setTargetFormat(val as SupportedImageFormat)}
              options={[
                { value: 'webp', label: 'WebP' },
                { value: 'jpeg', label: 'JPEG' },
                { value: 'png', label: 'PNG' },
                { value: 'avif', label: 'AVIF' },
              ]}
            />
          </div>

          <div className="img-field-group">
            <div className="img-field-header">
              <label htmlFor="convert-quality" className="img-field-label">
                출력 품질
              </label>
              <span className="img-mono-num">
                {targetFormat === 'png' ? '100% (PNG 무손실)' : `${quality}%`}
              </span>
            </div>
            <input
              id="convert-quality"
              type="range"
              min={1}
              max={100}
              value={targetFormat === 'png' ? 100 : quality}
              disabled={targetFormat === 'png'}
              className="img-range-input"
              onChange={(e) => setQuality(Number(e.target.value))}
            />
          </div>

          {targetFormat === 'jpeg' && (
            <div className="img-field-group">
              <span className="img-field-label">투명 배경 채움색 (JPEG)</span>
              <div className="img-color-picker-row">
                <div className="img-chip-row">
                  {BG_COLOR_PRESETS.map((preset) => (
                    <FilterChip
                      key={preset.label}
                      label={preset.label}
                      selected={
                        backgroundColor.toUpperCase() === preset.value
                      }
                      onClick={() => setBackgroundColor(preset.value)}
                    />
                  ))}
                </div>
                <input
                  id="jpeg-bg-color"
                  aria-label="투명 배경 채움 사용자 지정 색상"
                  type="color"
                  className="img-color-input"
                  value={backgroundColor}
                  onChange={(e) => setBackgroundColor(e.target.value)}
                />
              </div>
              <span className="img-item-meta">
                PNG·WebP의 투명(Alpha) 영역을 JPEG 변환 시 지정한 배경색으로 채웁니다. ({backgroundColor})
              </span>
            </div>
          )}

          {targetFormat === 'avif' && (
            <InlineCallout variant="warning" title="AVIF 브라우저 인코딩 안내">
              AVIF 인코딩은 실행 중인 브라우저의 Canvas AVIF 지원 여부에 따라 동작합니다. 미지원 브라우저에서는 자동으로 PNG 포맷으로 대체 저장되며 결과 카드에 안내가 표시됩니다.
            </InlineCallout>
          )}
        </section>

        {/* 우측: 변환 목록 */}
        <section className="img-panel" aria-label="포맷 변환 결과 목록">
          <div className="img-panel-header">
            <h2 className="img-panel-title">파일 목록 ({items.length}개)</h2>
          </div>

          {items.length === 0 ? (
            <StateView
              kind="empty"
              compact
              title="변환할 이미지를 추가해주세요"
              description="목표 포맷과 품질을 고른 뒤 하단의 '포맷 변환 실행' 버튼을 누르면 로컬에서 즉시 변환됩니다."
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
                            ? `${IMAGE_FORMAT_LABEL[item.sourceFormat]} → ${IMAGE_FORMAT_LABEL[targetFormat]} · `
                            : ''}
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
                            변환 중 {item.progress}%
                          </StatusBadge>
                        ) : item.status === 'done' && item.fallbackWarning ? (
                          <StatusBadge variant="warning">
                            대체 포맷
                          </StatusBadge>
                        ) : item.status === 'done' && stats ? (
                          <StatusBadge variant="success">변환 완료</StatusBadge>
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
          allValidDone ? '포맷 변환 완료' : '포맷 변환 실행 준비'
        }
        summaryMeta={
          validItems.length === 0
            ? '유효한 이미지 파일을 추가해주세요.'
            : allValidDone
              ? `${completedItems.length}개 → ${IMAGE_FORMAT_LABEL[targetFormat]} 변환 완료`
              : `유효 이미지 ${validItems.length}개 → 목표 포맷 ${IMAGE_FORMAT_LABEL[targetFormat]}`
        }
        secondaryAction={
          allValidDone ? (
            <Button
              variant="secondary"
              disabled={isBatchProcessing}
              onClick={() => {
                void handleRunConversion();
              }}
            >
              다시 변환
            </Button>
          ) : undefined
        }
        primaryAction={
          allValidDone ? (
            <Button variant="primary" onClick={handleDownloadResult}>
              {completedItems.length > 1
                ? `일괄 ZIP 다운로드 (${completedItems.length})`
                : '변환 이미지 다운로드'}
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={validItems.length === 0 || isBatchProcessing}
              isLoading={isBatchProcessing}
              onClick={() => {
                void handleRunConversion();
              }}
            >
              포맷 변환 실행
            </Button>
          )
        }
      />
    </div>
  );
};

export default ImageConvertToolPage;
