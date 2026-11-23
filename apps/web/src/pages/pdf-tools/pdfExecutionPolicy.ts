import type { PdfOperationMode, SelectedPdfFile } from './types';

export const PDF_MAX_SINGLE_FILE_BYTES = 50 * 1024 * 1024; // 50MB
export const PDF_MAX_TOTAL_BYTES = 100 * 1024 * 1024; // 100MB
export const PDF_LOCAL_TOTAL_LIMIT_BYTES = 20 * 1024 * 1024; // 20MB (ADR-0009)
export const PDF_MAX_FILE_COUNT = 20;

export interface PdfExecutionRouteInfo {
  route: 'local' | 'server-required';
  badgeLabel: string;
  reason: string;
  badgeTone: 'success' | 'warning';
}

/**
 * ADR-0009 작업 단위 경로 판정 규칙:
 * - unlock 모드, 암호화 PDF 포함, 입력 총합 20MB 초과 시 작업 전체를 서버 qpdf 엔진에 위임한다.
 * - 비암호화 20MB 이하 병합·분할 작업은 서버 업로드 없이 브라우저 로컬(pdf-lib)에서 즉시 처리한다.
 */
export function evaluatePdfExecutionRoute(
  mode: PdfOperationMode,
  files: SelectedPdfFile[],
): PdfExecutionRouteInfo {
  if (mode === 'unlock') {
    return {
      route: 'server-required',
      badgeLabel: '서버 위임 (qpdf)',
      reason: '암호 해제 작업은 홈랩 서버 qpdf 엔진으로 안전하게 처리됩니다.',
      badgeTone: 'warning',
    };
  }

  const hasEncryptedFile = files.some(
    (f) => f.isEncrypted === true || Boolean(f.password?.trim()),
  );
  if (hasEncryptedFile) {
    return {
      route: 'server-required',
      badgeLabel: '서버 위임 (qpdf)',
      reason:
        '암호화된 PDF가 포함되어 작업 전체를 서버 qpdf 엔진에 위임합니다.',
      badgeTone: 'warning',
    };
  }

  const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
  if (totalBytes > PDF_LOCAL_TOTAL_LIMIT_BYTES) {
    return {
      route: 'server-required',
      badgeLabel: '서버 위임 (qpdf)',
      reason:
        '입력 총합이 20MB를 초과해 작업 전체를 서버 qpdf 엔진에 위임합니다.',
      badgeTone: 'warning',
    };
  }

  return {
    route: 'local',
    badgeLabel: '브라우저 로컬 (≤20MB)',
    reason:
      '비암호화 20MB 이하 작업은 서버 업로드 없이 브라우저(pdf-lib)에서 즉시 처리됩니다.',
    badgeTone: 'success',
  };
}
