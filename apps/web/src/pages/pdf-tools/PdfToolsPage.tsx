import React, { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import '../../shared/i18n';
import {
  PdfOperationMode,
  PDF_OPERATION_METAS,
  SelectedPdfFile,
} from './types';
import { PdfViewHeader } from './components/PdfViewHeader';
import { PdfOperationTabs } from './components/PdfOperationTabs';
import { PdfDropzone } from './components/PdfDropzone';
import { PdfFileList } from './components/PdfFileList';
import { PdfOperationConfig } from './components/PdfOperationConfig';
import { PdfExecutionSummary } from './components/PdfExecutionSummary';
import {
  PDF_MAX_FILE_COUNT,
  PDF_MAX_SINGLE_FILE_BYTES,
  PDF_MAX_TOTAL_BYTES,
  evaluatePdfExecutionRoute,
} from './pdfExecutionPolicy';
import {
  LocalPdfUnsupportedError,
  LocalPdfValidationError,
  mergePdfLocally,
  splitPdfAllLocally,
  splitPdfRangeLocally,
} from './localPdfEngine';
import { useOptionalCurrentUser } from '../../entities/auth';
import {
  mergePdf,
  splitPdfAll,
  splitPdfRange,
  unlockPdf,
} from '../../entities/pdf';
import {
  Button,
  FixedResultPanel,
  ensureFileExtension,
  useOnlineStatus,
} from '../../shared/ui';
import { addRecentTask } from '../../shared/utils/storage';
import { ApiError, triggerBlobDownload } from '../../shared/api';
import {
  inspectPdfLocally,
  LocalPdfCorruptedError,
} from './localPdfInspector';
import './pdf-tools.css';

interface BannerAlert {
  type: 'success' | 'error';
  message: string;
}

/**
 * 백엔드 도메인 비즈니스 에러 코드를 친절한 안내 메시지로 변환합니다.
 */
function getDomainErrorMessage(err: unknown, t: TFunction): string {
  if (err instanceof LocalPdfValidationError) {
    if (err.code === 'PDF_INVALID_PAGE_RANGE') {
      return t('pdfTools.alerts.errors.invalidPageRange');
    }
    return t('pdfTools.alerts.errors.minFileCountNotMet');
  }

  if (err instanceof LocalPdfCorruptedError) {
    return err.message || t('pdfTools.alerts.errors.corruptedFile');
  }

  if (err instanceof ApiError) {
    switch (err.code) {
      case 'ERR_PDF_WRONG_PASSWORD':
      case 'PDF_INVALID_PASSWORD':
        return t('pdfTools.alerts.errors.invalidPassword');
      case 'ERR_PDF_PASSWORD_REQUIRED':
      case 'PDF_PASSWORD_REQUIRED':
        return t('pdfTools.alerts.errors.passwordRequired');
      case 'PDF_NOT_PASSWORD_PROTECTED':
        return t('pdfTools.alerts.errors.notPasswordProtected');
      case 'PDF_MIN_FILE_COUNT_NOT_MET':
        return t('pdfTools.alerts.errors.minFileCountNotMet');
      case 'PDF_MAX_FILE_COUNT_EXCEEDED':
        return t('pdfTools.alerts.errors.maxFileCountExceeded');
      case 'ERR_PDF_INVALID_RANGE':
      case 'PDF_INVALID_PAGE_RANGE':
        return t('pdfTools.alerts.errors.invalidPageRange');
      case 'ERR_PDF_LIMIT_EXCEEDED':
      case 'PDF_FILE_SIZE_EXCEEDED':
        return err.message || t('pdfTools.alerts.errors.fileSizeExceeded');
      case 'ERR_PDF_INVALID_FILE':
      case 'PDF_FILE_CORRUPTED':
      case 'PDF_CORRUPTED_FILE':
        return t('pdfTools.alerts.errors.corruptedFile');
      case 'ERR_PDF_UNSUPPORTED':
        return err.message || '서버 엔진에서 지원하지 않는 PDF 형식입니다.';
      case 'ERR_PDF_TIMEOUT':
        return (
          err.message ||
          'PDF 처리 시간이 초과되었습니다. 파일 크기나 범위를 줄여 다시 시도해 주세요.'
        );
      default:
        return err.message || t('pdfTools.alerts.errors.defaultError');
    }
  }

  if (err instanceof Error) {
    return err.message;
  }

  return t('pdfTools.alerts.errors.networkError');
}

function formatBytesSummary(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface PdfToolsPageProps {
  initialMode?: PdfOperationMode;
}

export const PdfToolsPage: React.FC<PdfToolsPageProps> = ({
  initialMode = 'merge',
}) => {
  const { t } = useTranslation();
  const auth = useOptionalCurrentUser();
  const isGuest = Boolean(auth?.isGuest && !auth?.isOwner);
  const isOnline = useOnlineStatus();
  const [mode, setMode] = useState<PdfOperationMode>(initialMode);
  const [files, setFiles] = useState<SelectedPdfFile[]>([]);
  const [outputFilename, setOutputFilename] = useState<string>(
    () => PDF_OPERATION_METAS[initialMode].expectedOutput,
  );
  const [lastCompletedResult, setLastCompletedResult] = useState<{
    blob: Blob;
    filename: string;
    detail: string;
  } | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setOutputFilename(PDF_OPERATION_METAS[initialMode].expectedOutput);
    setLastCompletedResult(null);
  }, [initialMode]);
  const [splitRangeInput, setSplitRangeInput] = useState<string>('');
  const [unlockPassword, setUnlockPassword] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [alert, setAlert] = useState<BannerAlert | null>(null);

  // ADR-0009: 파일 드롭·선택 시 서버 업로드 없이 브라우저 로컬 메타데이터만 검사
  const inspectSelectedFile = useCallback(
    async (fileItem: SelectedPdfFile) => {
      try {
        const inspectRes = await inspectPdfLocally(fileItem.file);
        setFiles((prev) =>
          prev.map((f) =>
            f.id === fileItem.id
              ? {
                  ...f,
                  ...inspectRes,
                  isInspecting: false,
                }
              : f,
          ),
        );
      } catch (err) {
        if (
          err instanceof LocalPdfCorruptedError ||
          (err instanceof ApiError &&
            (err.code === 'ERR_PDF_INVALID_FILE' ||
              err.code === 'PDF_FILE_CORRUPTED' ||
              err.code === 'PDF_CORRUPTED_FILE'))
        ) {
          // 손상된 파일인 경우 목록에서 제거하고 에러 알림
          setFiles((prev) => prev.filter((f) => f.id !== fileItem.id));
          setAlert({
            type: 'error',
            message: t('pdfTools.alerts.corruptedFileNamed', {
              name: fileItem.name,
            }),
          });
        } else {
          // 기타 검사 실패 시 검사 상태만 해제
          setFiles((prev) =>
            prev.map((f) =>
              f.id === fileItem.id ? { ...f, isInspecting: false } : f,
            ),
          );
        }
      }
    },
    [t],
  );

  // 파일 추가 핸들러
  const handleFilesSelected = useCallback(
    (newFiles: File[]) => {
      setAlert(null);
      setLastCompletedResult(null);

      // 용량 및 형식 검증
      const validFiles: SelectedPdfFile[] = [];
      let currentTotalSize = files.reduce((acc, f) => acc + f.size, 0);

      for (const file of newFiles) {
        const isPdf =
          file.type === 'application/pdf' ||
          file.name.toLowerCase().endsWith('.pdf');
        if (!isPdf) {
          setAlert({
            type: 'error',
            message: t('pdfTools.alerts.unsupportedFormat', {
              name: file.name,
            }),
          });
          continue;
        }

        if (file.size > PDF_MAX_SINGLE_FILE_BYTES) {
          setAlert({
            type: 'error',
            message: t('pdfTools.alerts.singleSizeExceeded', {
              name: file.name,
            }),
          });
          continue;
        }

        if (currentTotalSize + file.size > PDF_MAX_TOTAL_BYTES) {
          setAlert({
            type: 'error',
            message: t('pdfTools.alerts.totalSizeExceeded'),
          });
          break;
        }

        currentTotalSize += file.size;
        const newFileItem: SelectedPdfFile = {
          id: `pdf-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
          file,
          name: file.name,
          size: file.size,
          isInspecting: true,
        };

        validFiles.push(newFileItem);
      }

      if (validFiles.length === 0) return;

      if (mode === 'merge') {
        const remainingSlots = Math.max(0, PDF_MAX_FILE_COUNT - files.length);
        const acceptedNewFiles = validFiles.slice(0, remainingSlots);
        if (acceptedNewFiles.length === 0) return;

        setFiles([...files, ...acceptedNewFiles]);
        // 실제 목록에 추가된 신규 파일에 대해서만 백엔드 검사 실행
        acceptedNewFiles.forEach((f) => {
          void inspectSelectedFile(f);
        });
      } else {
        // 단일 파일 처리 모드인 경우 첫 번째 파일로 대체
        const targetFile: SelectedPdfFile = {
          ...validFiles[0],
          password: unlockPassword || validFiles[0].password,
        };
        setFiles([targetFile]);
        void inspectSelectedFile(targetFile);
      }
    },
    [files, mode, unlockPassword, inspectSelectedFile, t],
  );

  // 파일 순서 변경 (SortableFileList 연동)
  const handleReorderFiles = useCallback(
    (fromIndex: number, toIndex: number) => {
      setLastCompletedResult(null);
      setFiles((prev) => {
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= prev.length ||
          toIndex >= prev.length ||
          fromIndex === toIndex
        ) {
          return prev;
        }
        const next = [...prev];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return next;
      });
    },
    [],
  );

  // 개별 파일 삭제
  const handleRemoveFile = useCallback((id: string) => {
    setLastCompletedResult(null);
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  // 전체 파일 비우기
  const handleClearFiles = useCallback(() => {
    setFiles([]);
    setLastCompletedResult(null);
    setAlert(null);
  }, []);

  // 암호화 파일 비밀번호 변경
  const handlePasswordChange = useCallback((id: string, password: string) => {
    setFiles((prev) =>
      prev.map((f, index) => {
        if (f.id === id) {
          if (index === 0) {
            setUnlockPassword(password);
          }
          return { ...f, password };
        }
        return f;
      }),
    );
  }, []);

  // 암호 해제 모드 설정 패널 비밀번호 변경
  const handleUnlockPasswordChange = useCallback((password: string) => {
    setUnlockPassword(password);
    setFiles((prev) =>
      prev.map((f, index) => (index === 0 ? { ...f, password } : f)),
    );
  }, []);

  // 전체 초기화
  const handleReset = useCallback(() => {
    setFiles([]);
    setSplitRangeInput('');
    setUnlockPassword('');
    setOutputFilename(PDF_OPERATION_METAS[mode].expectedOutput);
    setLastCompletedResult(null);
    setAlert(null);
  }, [mode]);

  // 모드 전환
  const handleModeChange = useCallback(
    (newMode: PdfOperationMode) => {
      setMode(newMode);
      setOutputFilename(PDF_OPERATION_METAS[newMode].expectedOutput);
      setLastCompletedResult(null);
      setAlert(null);
      // 단일 파일 모드로 변경 시 파일이 2개 이상이면 첫 번째 파일만 유지
      if (newMode !== 'merge' && files.length > 1) {
        setFiles([files[0]]);
      }
      if (newMode === 'unlock' && files[0]?.password) {
        setUnlockPassword(files[0].password);
      }
    },
    [files],
  );

  const routeInfo = evaluatePdfExecutionRoute(mode, files);
  const isBlockedByOffline = !isOnline && routeInfo.route === 'server-required';

  // 작업 실행 핸들러 (비암호화 ≤20MB 로컬 pdf-lib 처리 + 초과/암호화 시 서버 위임)
  const handleExecute = useCallback(async () => {
    setAlert(null);

    if (isBlockedByOffline) {
      setAlert({
        type: 'error',
        message:
          '오프라인 상태에서는 서버 PDF 처리를 실행할 수 없습니다. 네트워크 연결 후 다시 시도해 주세요.',
      });
      return;
    }

    // 1. 모드별 사전 유효성 검사
    if (files.length === 0) {
      setAlert({
        type: 'error',
        message: t('pdfTools.alerts.selectFileFirst'),
      });
      return;
    }

    if (mode === 'merge' && files.length < 2) {
      setAlert({
        type: 'error',
        message: t('pdfTools.alerts.mergeMinFiles'),
      });
      return;
    }

    if (mode === 'split-range' && !splitRangeInput.trim()) {
      setAlert({
        type: 'error',
        message: t('pdfTools.alerts.enterSplitRange'),
      });
      return;
    }

    const effectiveUnlockPassword = (
      files[0]?.password || unlockPassword
    ).trim();

    if (mode === 'unlock' && !effectiveUnlockPassword) {
      setAlert({
        type: 'error',
        message: t('pdfTools.alerts.enterUnlockPassword'),
      });
      return;
    }

    setIsProcessing(true);

    const executeViaServer = async (): Promise<{
      result: { blob: Blob; filename: string };
      detail: string;
    }> => {
      switch (mode) {
        case 'merge': {
          const rawFiles = files.map((f) => f.file);
          const passwords = files.map((f) => f.password || '');
          return {
            result: await mergePdf(rawFiles, passwords),
            detail: t('pdfTools.alerts.taskDetailMerge', {
              count: files.length,
            }),
          };
        }
        case 'split-range':
          return {
            result: await splitPdfRange(
              files[0].file,
              splitRangeInput.trim(),
              files[0].password,
            ),
            detail: t('pdfTools.alerts.taskDetailSplitRange', {
              range: splitRangeInput,
            }),
          };
        case 'split-all':
          return {
            result: await splitPdfAll(files[0].file, files[0].password),
            detail: t('pdfTools.alerts.taskDetailSplitAll'),
          };
        case 'unlock':
          return {
            result: await unlockPdf(files[0].file, effectiveUnlockPassword),
            detail: t('pdfTools.alerts.taskDetailUnlock'),
          };
      }
    };

    try {
      let downloadResult: { blob: Blob; filename: string };
      let taskDetail = '';

      if (routeInfo.route === 'local' && mode !== 'unlock') {
        try {
          switch (mode) {
            case 'merge':
              downloadResult = await mergePdfLocally(files.map((f) => f.file));
              taskDetail = t('pdfTools.alerts.taskDetailMerge', {
                count: files.length,
              });
              break;
            case 'split-range':
              downloadResult = await splitPdfRangeLocally(
                files[0].file,
                splitRangeInput.trim(),
              );
              taskDetail = t('pdfTools.alerts.taskDetailSplitRange', {
                range: splitRangeInput,
              });
              break;
            case 'split-all':
              downloadResult = await splitPdfAllLocally(files[0].file);
              taskDetail = t('pdfTools.alerts.taskDetailSplitAll');
              break;
          }
        } catch (localErr) {
          if (localErr instanceof LocalPdfUnsupportedError) {
            if (!isOnline) {
              throw new Error(
                '브라우저 로컬 엔진에서 지원하지 않는 PDF 구조입니다. 서버 위임(qpdf) 처리를 위해 네트워크 연결 후 다시 시도해 주세요.',
              );
            }
            const serverOutcome = await executeViaServer();
            downloadResult = serverOutcome.result;
            taskDetail = serverOutcome.detail;
          } else {
            throw localErr;
          }
        }
      } else {
        const serverOutcome = await executeViaServer();
        downloadResult = serverOutcome.result;
        taskDetail = serverOutcome.detail;
      }

      // 2. 출력 파일명 확장자 정규화 및 브라우저 자동 다운로드 트리거
      const outputExtension = mode === 'split-all' ? '.zip' : '.pdf';
      const resolvedFilename = ensureFileExtension(
        outputFilename || downloadResult.filename,
        outputExtension,
      );
      setOutputFilename(resolvedFilename);
      triggerBlobDownload(downloadResult.blob, resolvedFilename);
      setLastCompletedResult({
        blob: downloadResult.blob,
        filename: resolvedFilename,
        detail: taskDetail,
      });

      // 3. 최근 작업 이력 등록 (GUEST는 인메모리 전용 격리)
      const firstFileName = files[0]?.name || 'document.pdf';
      addRecentTask(
        {
          title: firstFileName,
          type: 'pdf',
          status: 'COMPLETED',
          detail: taskDetail,
        },
        { memoryOnly: isGuest },
      );

      // 4. 윈도우 이벤트 디스패치 (대시보드 동기화)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('recent-tasks-updated'));
      }

      setAlert({
        type: 'success',
        message: t('pdfTools.alerts.successDownload', {
          filename: resolvedFilename,
        }),
      });
    } catch (err) {
      setAlert({
        type: 'error',
        message: getDomainErrorMessage(err, t),
      });
    } finally {
      setIsProcessing(false);
    }
  }, [
    files,
    isBlockedByOffline,
    isGuest,
    isOnline,
    mode,
    outputFilename,
    routeInfo.route,
    splitRangeInput,
    t,
    unlockPassword,
  ]);

  const outputExtension = mode === 'split-all' ? '.zip' : '.pdf';
  const totalFileBytes = files.reduce((acc, f) => acc + f.size, 0);
  const canExecuteFromPanel =
    files.length > 0 &&
    (mode === 'merge'
      ? files.length >= 2
      : mode === 'split-range'
        ? Boolean(splitRangeInput.trim())
        : files.length === 1);
  const panelPrimaryLabel =
    mode === 'merge'
      ? 'PDF 병합하기'
      : mode === 'split-range'
        ? '범위 분할 실행'
        : mode === 'split-all'
          ? '낱장 분할 실행'
          : '암호 해제 실행';

  return (
    <div className="pdf-tools-page">
      {/* 1. View Header */}
      <PdfViewHeader />

      {alert && (
        <div
          role="status"
          className={`pdf-alert-banner ${alert.type}`}
          aria-live="polite"
        >
          <span className="material-symbols-outlined">
            {alert.type === 'success' ? 'check_circle' : 'error'}
          </span>
          <span>{alert.message}</span>
        </div>
      )}

      {/* 2. 4-Zone Workflow Grid */}
      <div className="pdf-workflow-grid">
        {/* Left Column (7열): 입력 및 모드 설정 */}
        <div className="pdf-workflow-left">
          {/* 작업 모드 탭 */}
          <PdfOperationTabs currentMode={mode} onModeChange={handleModeChange} />

          {/* 파일 드롭존 */}
          <PdfDropzone
            onFilesSelected={handleFilesSelected}
            multiple={mode === 'merge'}
            disabled={isProcessing}
          />

          {/* 선택된 파일 목록 */}
          <PdfFileList
            files={files}
            onRemoveFile={handleRemoveFile}
            onClearFiles={handleClearFiles}
            onPasswordChange={handlePasswordChange}
            onReorderFiles={handleReorderFiles}
          />

          {/* 모드별 세부 설정 */}
          <PdfOperationConfig
            mode={mode}
            splitRangeInput={splitRangeInput}
            onSplitRangeChange={setSplitRangeInput}
            unlockPassword={unlockPassword}
            onUnlockPasswordChange={handleUnlockPasswordChange}
            fileCount={files.length}
          />
        </div>

        {/* Right Column (5열): 실행 요약 및 보안 안내 */}
        <div className="pdf-workflow-right">
          <PdfExecutionSummary
            mode={mode}
            files={files}
            splitRangeInput={splitRangeInput}
            isProcessing={isProcessing}
            isOnline={isOnline}
            onExecute={handleExecute}
            onReset={handleReset}
          />
        </div>
      </div>

      {/* 3. 하단 고정 출력 파일명 및 결과 패널 (DSN-006-09) */}
      <FixedResultPanel
        visible={files.length > 0 || lastCompletedResult !== null}
        summaryTitle={
          lastCompletedResult
            ? `작업 완료 · ${lastCompletedResult.filename}`
            : `${files.length}개 파일 선택됨`
        }
        summaryMeta={
          lastCompletedResult
            ? lastCompletedResult.detail
            : `총 ${files.length}개 파일 · ${formatBytesSummary(totalFileBytes)}`
        }
        outputFilename={outputFilename}
        outputExtension={outputExtension}
        onOutputFilenameChange={setOutputFilename}
        secondaryAction={
          lastCompletedResult ? (
            <Button variant="secondary" size="sm" onClick={handleReset}>
              새 작업 시작
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleClearFiles}
              disabled={isProcessing}
            >
              목록 비우기
            </Button>
          )
        }
        primaryAction={
          lastCompletedResult ? (
            <Button
              variant="primary"
              size="md"
              onClick={() =>
                triggerBlobDownload(
                  lastCompletedResult.blob,
                  ensureFileExtension(outputFilename, outputExtension),
                )
              }
            >
              다시 다운로드
            </Button>
          ) : (
            <Button
              variant="primary"
              size="md"
              isLoading={isProcessing}
              disabled={!canExecuteFromPanel || isProcessing || isBlockedByOffline}
              onClick={() => void handleExecute()}
            >
              {panelPrimaryLabel}
            </Button>
          )
        }
      />
    </div>
  );
};

export default PdfToolsPage;
