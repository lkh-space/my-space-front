import { getJson } from '../../../shared/api';
import {
  normalizeHomeSummaryResponse,
  type HomeSectionKey,
  type HomeSummaryResponse,
} from '../model/types';

/**
 * OWNER 홈 대시보드 카드별 요약 정보를 조회합니다 (`GET /api/v1/home/summary`).
 * - sections 미지정 시 전체 6개 섹션을 조회하며, 개별 카드 재시도 시 해당 section 이름만 전달합니다.
 */
export async function getHomeSummary(
  sections?: HomeSectionKey[],
  signal?: AbortSignal,
): Promise<HomeSummaryResponse> {
  const url =
    sections && sections.length > 0
      ? `/api/v1/home/summary?sections=${encodeURIComponent(sections.join(','))}`
      : '/api/v1/home/summary';

  const raw = await getJson<unknown>(url, {
    cache: 'no-store',
    signal,
  });
  return normalizeHomeSummaryResponse(raw);
}
