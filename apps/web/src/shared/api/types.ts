/**
 * RFC 9457 (Problem Details) 입력 필드 검증 실패 상세 항목 (BE-013)
 */
export interface ProblemInvalidParam {
  name: string;
  reason: string;
}

/**
 * 백엔드 공통 API 에러 응답 객체 인터페이스
 * - v1 레거시 필드(statusCode, message, path, timestamp)와 v2 RFC 9457 필드(status, detail, title, instance, traceId, invalidParams)를 모두 수용한다.
 */
export interface ApiErrorResponse {
  statusCode?: number;
  status?: number;
  code: string;
  message?: string;
  detail?: string;
  title?: string;
  timestamp?: string;
  path?: string;
  instance?: string;
  traceId?: string;
  invalidParams?: ProblemInvalidParam[];
  retryAfterSeconds?: number;
  details?: Record<string, unknown>;
}

/**
 * PDF 검사 개별 파일 결과 항목 (POST /api/v1/tools/pdf/inspect)
 */
export interface PdfInspectionItem {
  index: number;
  name: string;
  pageCount: number | null;
  encrypted: boolean;
}

/**
 * PDF 검사 결과 응답 인터페이스 (POST /api/v1/tools/pdf/inspect)
 */
export interface InspectPdfResponse {
  items: PdfInspectionItem[];
}

export type PdfInspectionResponse = InspectPdfResponse;

/**
 * 바이너리 다운로드 결과 객체
 */
export interface DownloadResult {
  blob: Blob;
  filename: string;
}

/**
 * 백엔드 도메인 비즈니스 에러 래핑 클래스
 */
export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly timestamp: string;
  readonly path: string;
  readonly traceId?: string;
  readonly invalidParams?: ProblemInvalidParam[];
  readonly retryAfterSeconds?: number;
  readonly details?: Record<string, unknown>;

  constructor(errorResponse: ApiErrorResponse) {
    const resolvedMessage =
      errorResponse.message ||
      errorResponse.detail ||
      errorResponse.title ||
      errorResponse.code;
    super(resolvedMessage);
    this.name = 'ApiError';
    this.statusCode = errorResponse.statusCode ?? errorResponse.status ?? 0;
    this.code = errorResponse.code;
    this.timestamp = errorResponse.timestamp || '';
    this.path = errorResponse.path || errorResponse.instance || '';
    this.traceId = errorResponse.traceId;
    this.invalidParams = errorResponse.invalidParams;
    this.retryAfterSeconds = errorResponse.retryAfterSeconds;
    this.details = errorResponse.details;
  }
}
