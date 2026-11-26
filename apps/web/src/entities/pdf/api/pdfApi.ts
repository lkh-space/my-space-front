import { downloadBlob, postFormData } from '../../../shared/api/client';
import { DownloadResult, InspectPdfResponse } from '../../../shared/api/types';

const BASE_PATH = '/api/v1/tools/pdf';

function buildPdfFormData(
  filesInput: File | File[],
  passwordsInput?: string | string[],
  range?: string,
): FormData {
  const files = Array.isArray(filesInput) ? filesInput : [filesInput];
  const formData = new FormData();

  for (const file of files) {
    formData.append('files', file);
  }

  if (passwordsInput !== undefined) {
    const rawPasswords = Array.isArray(passwordsInput)
      ? passwordsInput
      : [passwordsInput];
    const alignedPasswords = files.map((_, idx) => rawPasswords[idx] ?? '');
    if (alignedPasswords.some((pw) => pw.length > 0)) {
      formData.append('passwords', JSON.stringify(alignedPasswords));
    }
  }

  if (range !== undefined) {
    formData.append('range', range);
  }

  return formData;
}

/**
 * 서버 PDF 메타데이터 검사 (POST /api/v1/tools/pdf/inspect, GUEST 허용)
 */
export async function inspectPdf(
  files: File | File[],
  passwords?: string | string[],
  init?: RequestInit,
): Promise<InspectPdfResponse> {
  const formData = buildPdfFormData(files, passwords);
  return postFormData<InspectPdfResponse>(
    `${BASE_PATH}/inspect`,
    formData,
    init,
  );
}

/**
 * PDF 암호 해제 (POST /api/v1/tools/pdf/unlock, GUEST 허용)
 */
export async function unlockPdf(
  file: File,
  password: string,
  init?: RequestInit,
): Promise<DownloadResult> {
  const formData = buildPdfFormData(file, password);
  return downloadBlob(`${BASE_PATH}/unlock`, formData, 'unlocked.pdf', init);
}

/**
 * PDF 다중 파일 병합 (POST /api/v1/tools/pdf/merge, GUEST 허용)
 * @param files 병합할 PDF 파일 목록 (2~20개)
 * @param passwords 각 파일 인덱스별 비밀번호 배열 (암호 없으면 빈 문자열)
 */
export async function mergePdf(
  files: File[],
  passwords?: string[],
  init?: RequestInit,
): Promise<DownloadResult> {
  const formData = buildPdfFormData(files, passwords);
  return downloadBlob(`${BASE_PATH}/merge`, formData, 'merged.pdf', init);
}

/**
 * PDF 특정 페이지 범위 추출/분할 (POST /api/v1/tools/pdf/split, GUEST 허용)
 * @param file 대상 PDF 파일
 * @param range 추출할 페이지 범위 (예: "1-3, 5")
 * @param password 암호화된 파일인 경우 비밀번호
 */
export async function splitPdfRange(
  file: File,
  range: string,
  password?: string,
  init?: RequestInit,
): Promise<DownloadResult> {
  const formData = buildPdfFormData(file, password, range);
  return downloadBlob(`${BASE_PATH}/split`, formData, 'extracted.pdf', init);
}

/**
 * PDF 전체 페이지 낱장 분할 (ZIP 압축) (POST /api/v1/tools/pdf/split/all, GUEST 허용)
 * @param file 대상 PDF 파일
 * @param password 암호화된 파일인 경우 비밀번호
 */
export async function splitPdfAll(
  file: File,
  password?: string,
  init?: RequestInit,
): Promise<DownloadResult> {
  const formData = buildPdfFormData(file, password);
  return downloadBlob(
    `${BASE_PATH}/split/all`,
    formData,
    'split-pages.zip',
    init,
  );
}
