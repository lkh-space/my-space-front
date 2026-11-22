import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildProcessedImageFilename,
  calculateTargetDimensions,
  createSamplePngBytes,
  createStoreZipBlob,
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
  Checkbox,
  FileDropzone,
  FilterChip,
  FixedResultPanel,
  SegmentedControl,
  StateView,
  StatusBadge,
  TextInput,
  useToast,
} from '../../../shared/ui';
import './image-tools.css';

type ResizeMode = 'pixels' | 'percent';

interface ResizeFileItem {
  id: string;
  name: string;
  originalBytes: number;
  buffer: ArrayBuffer;
  sourceFormat: SupportedImageFormat | null;
  width: number;
  height: number;
  previewUrl: string | null;
  validationError: string | null;
  status: 'idle' | 'processing' | 'done' | 'error';
  progress: number;
  outputBuffer: ArrayBuffer | null;
  outputBlob: Blob | null;
  outputName: string | null;
  outputWidth: number | null;
  outputHeight: number | null;
  outputBytes: number | null;
  processError: string | null;
}

const WIDTH_PRESETS = [1920, 1280, 1080, 800] as const;
const PERCENT_PRESETS = [25, 50, 75, 150] as const;

function createSafeObjectUrl(buffer: ArrayBuffer, mime: string): string | null {
  if (typeof URL.createObjectURL !== 'function') return null;
  try {
    return URL.createObjectURL(new Blob([buffer], { type: mime }));
  } catch {
    return null;
  }
}

function revokeSafeObjectUrl(url: string | null): void {
  if (url && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

export const ImageResizeToolPage: React.FC = () => {
  const { showToast } = useToast();
  const [items, setItems] = useState<ResizeFileItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nextSeq, setNextSeq] = useState(1);

  const [resizeMode, setResizeMode] = useState<ResizeMode>('pixels');
  const [lockAspectRatio, setLockAspectRatio] = useState(true);
  const [targetWidth, setTargetWidth] = useState(1280);
  const [targetHeight, setTargetHeight] = useState(720);
  const [scalePercent, setScalePercent] = useState(50);
  const [quality, setQuality] = useState(90);
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);

  const createdUrlsRef = useRef<Set<string>>(new Set());

  const createTrackedPreviewUrl = (buffer: ArrayBuffer, mime: string): string | null => {
    const url = createSafeObjectUrl(buffer, mime);
    if (url) {
      createdUrlsRef.current.add(url);
    }
    return url;
  };

  const revokeTrackedPreviewUrl = (url: string | null) => {
    if (url) {
      createdUrlsRef.current.delete(url);
      revokeSafeObjectUrl(url);
    }
  };

  // 언마운트 시에만 생성된 미리보기 Object URL 일괄 해제
  useEffect(() => {
    const urls = createdUrlsRef.current;
    return () => {
      for (const url of urls) {
        revokeSafeObjectUrl(url);
      }
      urls.clear();
    };
  }, []);

  const validItems = useMemo(
    () => items.filter((item) => !item.validationError && item.sourceFormat),
    [items],
  );

  const selectedItem = useMemo(
    () =>
      items.find((item) => item.id === selectedId) ?? validItems[0] ?? null,
    [items, validItems, selectedId],
  );

  const completedItems = useMemo(
    () => validItems.filter((item) => item.status === 'done' && item.outputBlob),
    [validItems],
  );

  const syncDimensionsFromItem = (item: ResizeFileItem) => {
    if (item.width > 0 && item.height > 0) {
      setTargetWidth(item.width);
      setTargetHeight(item.height);
    }
  };

  const handleFilesSelected = async (incoming: File[]) => {
    const appended: ResizeFileItem[] = [];
    let seq = nextSeq;

    for (const file of incoming) {
      const id = `rsz-img-${seq}`;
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
            previewUrl: null,
            validationError: validation.error,
            status: 'error',
            progress: 0,
            outputBuffer: null,
            outputBlob: null,
            outputName: null,
            outputWidth: null,
            outputHeight: null,
            outputBytes: null,
            processError: null,
          });
          continue;
        }

        const dims = await readImageDimensions(buffer, validation.format);
        const previewUrl = createTrackedPreviewUrl(
          buffer,
          `image/${validation.format}`,
        );
        appended.push({
          id,
          name: file.name,
          originalBytes: file.size,
          buffer,
          sourceFormat: validation.format,
          width: dims.width,
          height: dims.height,
          previewUrl,
          validationError: null,
          status: 'idle',
          progress: 0,
          outputBuffer: null,
          outputBlob: null,
          outputName: null,
          outputWidth: null,
          outputHeight: null,
          outputBytes: null,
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
          previewUrl: null,
          validationError: '파일을 읽는 중 오류가 발생했습니다.',
          status: 'error',
          progress: 0,
          outputBuffer: null,
          outputBlob: null,
          outputName: null,
          outputWidth: null,
          outputHeight: null,
          outputBytes: null,
          processError: null,
        });
      }
    }

    setNextSeq(seq);
    setItems((prev) => [...prev, ...appended]);

    const firstValid = appended.find((a) => !a.validationError);
    if (firstValid && validItems.length === 0) {
      setSelectedId(firstValid.id);
      syncDimensionsFromItem(firstValid);
    }
  };

  const handleLoadSample = () => {
    const sampleBytes = createSamplePngBytes();
    const buffer = sampleBytes.buffer.slice(0);
    const id = `rsz-img-${nextSeq}`;
    setNextSeq((prev) => prev + 1);

    const sampleItem: ResizeFileItem = {
      id,
      name: `sample-resize-${nextSeq}.png`,
      originalBytes: buffer.byteLength,
      buffer,
      sourceFormat: 'png',
      width: 16,
      height: 16,
      previewUrl: createTrackedPreviewUrl(buffer, 'image/png'),
      validationError: null,
      status: 'idle',
      progress: 0,
      outputBuffer: null,
      outputBlob: null,
      outputName: null,
      outputWidth: null,
      outputHeight: null,
      outputBytes: null,
      processError: null,
    };

    setItems((prev) => [...prev, sampleItem]);
    if (validItems.length === 0) {
      setSelectedId(id);
      syncDimensionsFromItem(sampleItem);
    }

    showToast({
      message: '테스트용 16×16 PNG 샘플 이미지를 추가했습니다.',
      variant: 'info',
    });
  };

  const handleSelectItem = (item: ResizeFileItem) => {
    setSelectedId(item.id);
    if (!item.validationError) {
      syncDimensionsFromItem(item);
    }
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      revokeTrackedPreviewUrl(target?.previewUrl ?? null);
      return prev.filter((i) => i.id !== id);
    });
    if (selectedId === id) {
      setSelectedId(null);
    }
  };

  const handleWidthChange = (nextW: number) => {
    const safeW = Number.isFinite(nextW) ? Math.max(1, Math.round(nextW)) : 1;
    setTargetWidth(safeW);
    if (lockAspectRatio && selectedItem && selectedItem.width > 0) {
      const calculated = calculateTargetDimensions({
        originalWidth: selectedItem.width,
        originalHeight: selectedItem.height,
        mode: 'pixels',
        targetWidth: safeW,
        changedAxis: 'width',
        lockAspectRatio: true,
      });
      setTargetHeight(calculated.height);
    }
  };

  const handleHeightChange = (nextH: number) => {
    const safeH = Number.isFinite(nextH) ? Math.max(1, Math.round(nextH)) : 1;
    setTargetHeight(safeH);
    if (lockAspectRatio && selectedItem && selectedItem.height > 0) {
      const calculated = calculateTargetDimensions({
        originalWidth: selectedItem.width,
        originalHeight: selectedItem.height,
        mode: 'pixels',
        targetHeight: safeH,
        changedAxis: 'height',
        lockAspectRatio: true,
      });
      setTargetWidth(calculated.width);
    }
  };

  const computeOutputDimsForItem = (item: ResizeFileItem) => {
    const baseW = item.width > 0 ? item.width : targetWidth;
    const baseH = item.height > 0 ? item.height : targetHeight;
    return calculateTargetDimensions({
      originalWidth: baseW,
      originalHeight: baseH,
      mode: resizeMode,
      targetWidth,
      targetHeight,
      changedAxis: 'width',
      scalePercent,
      lockAspectRatio,
    });
  };

  const previewTargetDims = selectedItem
    ? computeOutputDimsForItem(selectedItem)
    : { width: targetWidth, height: targetHeight };

  const handleRunResize = async () => {
    if (validItems.length === 0 || isBatchProcessing) return;

    setIsBatchProcessing(true);
    let successCount = 0;

    for (const item of validItems) {
      if (!item.sourceFormat) continue;
      const outDims = computeOutputDimsForItem(item);

      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? { ...row, status: 'processing', progress: 15, processError: null }
            : row,
        ),
      );

      try {
        const res = await processImageLocally(item.buffer, {
          sourceFormat: item.sourceFormat,
          targetFormat: item.sourceFormat,
          quality,
          width: outDims.width,
          height: outDims.height,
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
          item.sourceFormat,
          `_${res.width}x${res.height}`,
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
                  outputWidth: res.width,
                  outputHeight: res.height,
                  outputBytes: res.buffer.byteLength,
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
            : '이미지 크기 조절 중 오류가 발생했습니다.';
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
        message: `${successCount}개 이미지 크기 조절을 완료했습니다.`,
        variant: 'success',
      });
    }
  };

  const handleDownloadSingle = (item: ResizeFileItem) => {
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
    triggerBlobDownload(zipBlob, 'resized-images.zip');
    showToast({
      message: `${zipEntries.length}개 리사이즈 이미지를 ZIP 파일로 다운로드합니다.`,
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
            <h1 className="img-tool-title">이미지 크기 조절</h1>
            <StatusBadge variant="success">
              Web Worker 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="img-tool-subtitle">
            가로·세로 비율 잠금 또는 배율(%) 지정으로 이미지 해상도를 브라우저 내부에서 선명하게 조절합니다.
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
              onClick={() => {
                for (const item of items) revokeTrackedPreviewUrl(item.previewUrl);
                setItems([]);
                setSelectedId(null);
              }}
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
        title="크기를 조절할 이미지를 끌어다 놓거나 파일 선택 버튼을 누르세요"
        description="JPEG, PNG, WebP, AVIF 포맷 지원 · 파일당 최대 50MB"
        buttonLabel="이미지 파일 선택"
        onFilesSelected={(files) => {
          void handleFilesSelected(files);
        }}
      />

      <div className="img-two-col">
        {/* 좌측: 리사이즈 설정 */}
        <section className="img-panel" aria-label="크기 조절 설정">
          <h2 className="img-panel-title">해상도 설정</h2>

          <div className="img-field-group">
            <span className="img-field-label">조절 방식</span>
            <SegmentedControl
              ariaLabel="크기 조절 방식 선택"
              size="sm"
              value={resizeMode}
              onChange={(val) => setResizeMode(val as ResizeMode)}
              options={[
                { value: 'pixels', label: '픽셀(px) 지정' },
                { value: 'percent', label: '비율(%) 조절' },
              ]}
            />
          </div>

          {resizeMode === 'pixels' ? (
            <>
              <Checkbox
                label="가로·세로 비율 잠금 (종횡비 유지)"
                description="한쪽 길이를 변경하면 기준 이미지의 종횡비에 맞춰 반대편 길이를 자동 계산합니다."
                checked={lockAspectRatio}
                onChange={(e) => setLockAspectRatio(e.target.checked)}
              />

              <div className="img-form-grid-2">
                <TextInput
                  label="가로 너비"
                  type="number"
                  min={1}
                  max={16384}
                  suffix="px"
                  value={String(targetWidth)}
                  onChange={(e) => handleWidthChange(Number(e.target.value))}
                />
                <TextInput
                  label="세로 높이"
                  type="number"
                  min={1}
                  max={16384}
                  suffix="px"
                  value={String(targetHeight)}
                  onChange={(e) => handleHeightChange(Number(e.target.value))}
                />
              </div>

              <div className="img-chip-row">
                {WIDTH_PRESETS.map((presetW) => (
                  <FilterChip
                    key={presetW}
                    label={`${presetW}px`}
                    selected={targetWidth === presetW}
                    onClick={() => handleWidthChange(presetW)}
                  />
                ))}
              </div>
            </>
          ) : (
            <div className="img-field-group">
              <div className="img-field-header">
                <label htmlFor="resize-percent" className="img-field-label">
                  크기 배율
                </label>
                <span className="img-mono-num">{scalePercent}%</span>
              </div>
              <input
                id="resize-percent"
                type="range"
                min={10}
                max={400}
                value={scalePercent}
                className="img-range-input"
                onChange={(e) => setScalePercent(Number(e.target.value))}
              />
              <div className="img-chip-row">
                {PERCENT_PRESETS.map((pct) => (
                  <FilterChip
                    key={pct}
                    label={`${pct}%`}
                    selected={scalePercent === pct}
                    onClick={() => setScalePercent(pct)}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="img-field-group">
            <div className="img-field-header">
              <label htmlFor="resize-quality" className="img-field-label">
                인코딩 품질 (JPEG·WebP·AVIF)
              </label>
              <span className="img-mono-num">{quality}%</span>
            </div>
            <input
              id="resize-quality"
              type="range"
              min={10}
              max={100}
              value={quality}
              className="img-range-input"
              onChange={(e) => setQuality(Number(e.target.value))}
            />
          </div>
        </section>

        {/* 우측: 미리보기 & 목록 */}
        <section className="img-panel" aria-label="미리보기 및 결과 목록">
          <div className="img-panel-header">
            <h2 className="img-panel-title">미리보기 및 목록 ({items.length}개)</h2>
          </div>

          {selectedItem && !selectedItem.validationError && (
            <div className="img-preview-box">
              <div className="img-preview-thumb-wrap">
                {selectedItem.previewUrl ? (
                  <img
                    src={selectedItem.previewUrl}
                    alt={`${selectedItem.name} 미리보기`}
                    className="img-preview-thumb"
                  />
                ) : (
                  <span className="img-item-meta">미리보기</span>
                )}
              </div>
              <div className="img-item-info">
                <span className="img-field-label">{selectedItem.name}</span>
                <span className="img-item-meta">
                  원본 해상도:{' '}
                  {selectedItem.width > 0
                    ? `${selectedItem.width} × ${selectedItem.height} px`
                    : '해상도 확인 중'}
                </span>
                <span className="img-mono-num">
                  예상 출력: {previewTargetDims.width} × {previewTargetDims.height}{' '}
                  px
                </span>
              </div>
            </div>
          )}

          {items.length === 0 ? (
            <StateView
              kind="empty"
              compact
              title="크기를 조절할 이미지를 추가해주세요"
              description="목록에서 기준 이미지를 선택하면 종횡비에 맞춘 예상 출력 해상도를 실시간 확인할 수 있습니다."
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
                const isSelected = selectedItem?.id === item.id;
                const plannedDims = item.sourceFormat
                  ? computeOutputDimsForItem(item)
                  : null;

                return (
                  <div
                    key={item.id}
                    className={`img-item-card ${isSelected ? 'is-selected' : ''} ${
                      item.validationError || item.status === 'error'
                        ? 'is-error'
                        : ''
                    }`}
                  >
                    <div className="img-item-top">
                      <div className="img-item-info">
                        <button
                          type="button"
                          className="img-item-select-btn"
                          onClick={() => handleSelectItem(item)}
                        >
                          {item.name}
                        </button>
                        <span className="img-item-meta">
                          {item.sourceFormat
                            ? `${IMAGE_FORMAT_LABEL[item.sourceFormat]} · `
                            : ''}
                          {item.width > 0 ? `${item.width}×${item.height}` : ''}
                          {item.status === 'done' &&
                          item.outputWidth &&
                          item.outputHeight
                            ? ` → ${item.outputWidth}×${item.outputHeight}`
                            : plannedDims
                              ? ` → 예상 ${plannedDims.width}×${plannedDims.height}`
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
                        ) : item.status === 'done' ? (
                          <StatusBadge variant="success">완료</StatusBadge>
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
          allValidDone ? '이미지 크기 조절 완료' : '크기 조절 실행 준비'
        }
        summaryMeta={
          validItems.length === 0
            ? '유효한 이미지 파일을 추가해주세요.'
            : allValidDone
              ? `${completedItems.length}개 완료`
              : `유효 이미지 ${validItems.length}개 · ${
                  resizeMode === 'pixels'
                    ? `${targetWidth}×${targetHeight} px`
                    : `${scalePercent}% 배율`
                }`
        }
        secondaryAction={
          allValidDone ? (
            <Button
              variant="secondary"
              disabled={isBatchProcessing}
              onClick={() => {
                void handleRunResize();
              }}
            >
              다시 조절
            </Button>
          ) : undefined
        }
        primaryAction={
          allValidDone ? (
            <Button variant="primary" onClick={handleDownloadResult}>
              {completedItems.length > 1
                ? `일괄 ZIP 다운로드 (${completedItems.length})`
                : '리사이즈 이미지 다운로드'}
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={validItems.length === 0 || isBatchProcessing}
              isLoading={isBatchProcessing}
              onClick={() => {
                void handleRunResize();
              }}
            >
              크기 조절 실행
            </Button>
          )
        }
      />
    </div>
  );
};

export default ImageResizeToolPage;
