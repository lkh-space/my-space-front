import React from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { PdfOperationMode, PDF_OPERATION_METAS, SelectedPdfFile } from '../types';
import { evaluatePdfExecutionRoute } from '../pdfExecutionPolicy';

interface PdfExecutionSummaryProps {
  mode: PdfOperationMode;
  files: SelectedPdfFile[];
  splitRangeInput: string;
  isProcessing: boolean;
  isOnline?: boolean;
  onExecute: () => void;
  onReset: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const PdfExecutionSummary: React.FC<PdfExecutionSummaryProps> = ({
  mode,
  files,
  splitRangeInput,
  isProcessing,
  isOnline = true,
  onExecute,
  onReset,
}) => {
  const { t } = useTranslation();
  const meta = PDF_OPERATION_METAS[mode];
  const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
  const routeInfo = evaluatePdfExecutionRoute(mode, files);
  const isBlockedByOffline = !isOnline && routeInfo.route === 'server-required';

  // 실행 유효성 검증
  let canExecute = false;
  let validationMessage = '';

  if (files.length === 0) {
    validationMessage = t('pdfTools.summary.validation.noFiles');
  } else if (mode === 'merge') {
    if (files.length < 2) {
      validationMessage = t('pdfTools.summary.validation.mergeMinFiles');
    } else {
      canExecute = true;
    }
  } else if (mode === 'split-range') {
    if (files.length !== 1) {
      validationMessage = t(
        'pdfTools.summary.validation.splitRangeSingleOnly',
      );
    } else if (!splitRangeInput.trim()) {
      validationMessage = t('pdfTools.summary.validation.splitRangeRequired');
    } else {
      canExecute = true;
    }
  } else if (mode === 'split-all' || mode === 'unlock') {
    if (files.length !== 1) {
      validationMessage = t('pdfTools.summary.validation.singleFileOnly');
    } else {
      canExecute = true;
    }
  }

  return (
    <div className="pdf-summary-card">
      <div className="pdf-summary-header">
        <h3>
          <span className="material-symbols-outlined" aria-hidden="true">
            receipt_long
          </span>
          <span>{t('pdfTools.summary.title')}</span>
        </h3>
      </div>

      <div className="pdf-summary-body">
        <div className="pdf-summary-row">
          <span className="label">{t('pdfTools.summary.modeLabel')}</span>
          <span className="val">{t(`pdfTools.modes.${mode}.label`)}</span>
        </div>

        <div className="pdf-summary-row">
          <span className="label">
            {t('pdfTools.summary.expectedOutputLabel')}
          </span>
          <span className="val">{meta.expectedOutput}</span>
        </div>

        <div className="pdf-summary-row">
          <span className="label">{t('pdfTools.summary.fileCountLabel')}</span>
          <span className="val">
            {t('pdfTools.summary.fileCountValue', { count: files.length })}
          </span>
        </div>

        <div className="pdf-summary-row">
          <span className="label">{t('pdfTools.summary.totalSizeLabel')}</span>
          <span className="val">{formatBytes(totalBytes)}</span>
        </div>

        <div className="pdf-summary-row">
          <span className="label">처리 경로</span>
          <span className={`pdf-route-badge ${routeInfo.badgeTone}`}>
            {routeInfo.badgeLabel}
          </span>
        </div>

        <p className="pdf-route-reason">{routeInfo.reason}</p>

        <div className="pdf-summary-divider" />

        {/* 로컬 격리 보안 안내 박스 */}
        <div className="pdf-security-card">
          <div className="pdf-security-title">
            <span className="material-symbols-outlined">shield</span>
            <span>{t('pdfTools.summary.securityTitle')}</span>
          </div>
          <p className="pdf-security-desc">
            {t('pdfTools.summary.securityDesc')}
          </p>
        </div>

        {isBlockedByOffline && (
          <p role="status" className="pdf-offline-warning">
            오프라인 상태에서는 서버 PDF 처리를 실행할 수 없습니다. 네트워크
            연결 후 다시 시도해 주세요.
          </p>
        )}

        {validationMessage && !canExecute && (
          <p
            className="pdf-input-hint"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            * {validationMessage}
          </p>
        )}

        {/* 액션 툴바 */}
        <div className="pdf-action-toolbar">
          <button
            type="button"
            className="pdf-reset-btn"
            onClick={onReset}
            disabled={files.length === 0 && !splitRangeInput}
          >
            {t('pdfTools.summary.resetBtn')}
          </button>

          <button
            type="button"
            className="pdf-execute-btn"
            onClick={onExecute}
            disabled={!canExecute || isProcessing || isBlockedByOffline}
          >
            <span className="material-symbols-outlined">
              {isProcessing ? 'progress_activity' : 'play_arrow'}
            </span>
            <span>
              {isProcessing
                ? t('pdfTools.summary.processingBtn')
                : t('pdfTools.summary.executeBtn')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default PdfExecutionSummary;
