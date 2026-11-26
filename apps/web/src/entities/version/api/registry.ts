import { getEnv } from '../../../shared/config';
import { ServiceEndpointConfig } from '../model/types';

/**
 * 모니터링 대상 백엔드 서비스 레지스트리 (서비스 기준)
 * - 백엔드 각 서비스는 OWNER 전용 `GET /version`을 노출하며, 프론트엔드 프록시 별칭을 통해 조회합니다.
 */
export const DEFAULT_SERVICE_REGISTRY: ServiceEndpointConfig[] = [
  {
    id: 'backend-api',
    name: 'Backend API Service',
    endpoint: getEnv('VITE_API_VERSION_ENDPOINT', '/api/v1/version'),
    isCritical: true,
    requiresOwner: true,
  },
  {
    id: 'backend-ai',
    name: 'AI Service',
    endpoint: getEnv('VITE_AI_VERSION_ENDPOINT', '/api/v1/ai/version'),
    isCritical: false,
    requiresOwner: true,
  },
];
