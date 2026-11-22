import React from 'react';
import { TextInput } from './TextInput';
import './file-tools-ui.css';

export interface FixedResultPanelProps {
  visible: boolean;
  summaryTitle: string;
  summaryMeta?: string;
  outputFilename?: string;
  outputExtension?: string;
  outputFilenameLabel?: string;
  onOutputFilenameChange?: (filename: string) => void;
  primaryAction: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
}

/**
 * 출력 파일명에 지정된 확장자(예: '.pdf')가 없으면 자동으로 부착합니다.
 */
export function ensureFileExtension(
  filename: string,
  extension = '.pdf',
): string {
  const normalizedExt = extension.startsWith('.')
    ? extension
    : `.${extension}`;
  const trimmed = filename.trim();
  if (!trimmed) {
    return `result${normalizedExt}`;
  }
  if (trimmed.toLowerCase().endsWith(normalizedExt.toLowerCase())) {
    return trimmed;
  }
  return `${trimmed}${normalizedExt}`;
}

/**
 * DESIGN.md(DSN-006-09) 및 FE-006 §6 하단 고정 결과/액션 패널
 * - 출력 파일명 입력 필드(.pdf 자동 부착) + 요약 + CTA
 * - 모바일(<= 767px): 하단 탭 바(56px + Safe Area) 위 16px 오프셋 자동 적용
 */
export const FixedResultPanel: React.FC<FixedResultPanelProps> = ({
  visible,
  summaryTitle,
  summaryMeta,
  outputFilename,
  outputExtension = '.pdf',
  outputFilenameLabel = '출력 파일명',
  onOutputFilenameChange,
  primaryAction,
  secondaryAction,
  className = '',
}) => {
  if (!visible) {
    return null;
  }

  return (
    <section
      className={`ui-fixed-result-panel ${className}`}
      aria-label={summaryTitle}
    >
      <div className="ui-fixed-result-summary">
        <div className="ui-fixed-result-title">{summaryTitle}</div>
        {summaryMeta && (
          <div className="ui-fixed-result-meta">{summaryMeta}</div>
        )}
      </div>

      {outputFilename !== undefined && onOutputFilenameChange && (
        <div className="ui-fixed-result-filename">
          <TextInput
            label={outputFilenameLabel}
            value={outputFilename}
            suffix={outputExtension}
            onChange={(event) => onOutputFilenameChange(event.target.value)}
            onBlur={(event) =>
              onOutputFilenameChange(
                ensureFileExtension(event.target.value, outputExtension),
              )
            }
          />
        </div>
      )}

      <div className="ui-fixed-result-actions">
        {secondaryAction}
        {primaryAction}
      </div>
    </section>
  );
};

export default FixedResultPanel;
