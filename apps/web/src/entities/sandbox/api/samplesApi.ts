import { getJson } from '../../../shared/api';
import type { SampleSpace } from '../model/types';

/**
 * 인증된 방문자 또는 주 사용자가 읽기 전용 체험 샘플 데이터를 조회합니다 (BE-004, FE-005).
 */
export async function fetchSpaceSample<T = unknown>(
  space: SampleSpace,
): Promise<T> {
  return getJson<T>(`/api/v1/samples/${space}`, { cache: 'no-store' });
}
