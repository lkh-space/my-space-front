import type { Plugin } from 'vite';
import {
  buildServiceWorkerSource,
  collectMandatoryPrecacheUrls,
  computeDeterministicHash,
  type MinimalBundleEntry,
} from './src/shared/pwa/offlinePolicy.ts';

/**
 * 프로덕션 빌드 시 App Shell과 필수 오프라인 도구(FN-016~FN-023) 자산을 추출해
 * Service Worker(/sw.js)를 자동 방출하는 Vite 플러그인 (ADR-0009, NFR-005)
 */
export function pwaOfflinePlugin(): Plugin {
  return {
    name: 'vite-plugin-pwa-offline',

    generateBundle(_options, bundle) {
      const precacheUrls = collectMandatoryPrecacheUrls(
        bundle as unknown as Record<string, MinimalBundleEntry>,
      );
      const cacheVersion = computeDeterministicHash(precacheUrls.join('|'));
      const source = buildServiceWorkerSource({
        cacheVersion,
        precacheUrls,
      });

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source,
      });
    },
  };
}

export default pwaOfflinePlugin;
