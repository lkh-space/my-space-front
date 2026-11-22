import { describe, expect, it } from 'vitest';
import {
  buildServiceWorkerSource,
  collectMandatoryPrecacheUrls,
  computeDeterministicHash,
  isMandatoryOfflineRoute,
  isNeverCachePath,
  isStaticRuntimeCacheablePath,
  type MinimalBundleEntry,
} from './offlinePolicy';

describe('offlinePolicy (ADR-0009, NFR-005)', () => {
  it('인증·API·AI·버전 및 SW 자체 경로는 정적 캐시 대상에서 완전히 제외한다', () => {
    expect(isNeverCachePath('/api/v1/notes')).toBe(true);
    expect(isNeverCachePath('/api')).toBe(true);
    expect(isNeverCachePath('/ai/stream')).toBe(true);
    expect(isNeverCachePath('/auth/session')).toBe(true);
    expect(isNeverCachePath('/version')).toBe(true);
    expect(isNeverCachePath('/version.json')).toBe(true);
    expect(isNeverCachePath('/env-config.js')).toBe(true);
    expect(isNeverCachePath('/sw.js')).toBe(true);

    expect(isNeverCachePath('/tools/calc/unit-price')).toBe(false);
    expect(isNeverCachePath('/assets/index-123.js')).toBe(false);
  });

  it('정적 번들·아이콘·매니페스트만 런타임 Cache-first 대상으로 허용한다', () => {
    expect(
      isStaticRuntimeCacheablePath('/assets/ImageCompressToolPage-abc.js'),
    ).toBe(true);
    expect(
      isStaticRuntimeCacheablePath('/assets/imageProcessing.worker-xyz.js'),
    ).toBe(true);
    expect(isStaticRuntimeCacheablePath('/icons/app-icon.svg')).toBe(true);
    expect(isStaticRuntimeCacheablePath('/manifest.webmanifest')).toBe(true);

    expect(isStaticRuntimeCacheablePath('/api/assets/x')).toBe(false);
    expect(isStaticRuntimeCacheablePath('/spaces/notes')).toBe(false);
    expect(isStaticRuntimeCacheablePath('/env-config.js')).toBe(false);
  });

  it('필수 오프라인 경로는 도구 목록(/tools), 계산기 5종, 개발 도구 4종만 true로 판별한다', () => {
    const mandatoryRoutes = [
      '/tools',
      '/tools/development/cron',
      '/tools/development/regex',
      '/tools/development/jwt',
      '/tools/development/timestamp',
      '/tools/calculator/dutchpay',
      '/tools/calculator/salary',
      '/tools/calculator/loan',
      '/tools/calculator/unit-price',
      '/tools/calculator/date',
    ];
    for (const route of mandatoryRoutes) {
      expect(isMandatoryOfflineRoute(route)).toBe(true);
    }

    expect(isMandatoryOfflineRoute('/spaces/notes')).toBe(false);
    expect(isMandatoryOfflineRoute('/tools/documents/pdf/merge')).toBe(false);
    expect(isMandatoryOfflineRoute('/spaces/ai')).toBe(false);
  });

  it('collectMandatoryPrecacheUrls는 필수 도구의 정적 import 그래프만 포함하고 대형 동적 청크는 제외한다', () => {
    const mockBundle: Record<string, MinimalBundleEntry> = {
      'assets/index-main.js': {
        type: 'chunk',
        fileName: 'assets/index-main.js',
        name: 'index',
        isEntry: true,
        imports: ['assets/shared-vendor.js'],
        dynamicImports: [
          'assets/elk-heavy.js',
          'assets/DbmlToolsPage-heavy.js',
          'assets/AiWorkspacePage-heavy.js',
        ],
        viteMetadata: {
          importedCss: new Set(['assets/index-main.css']),
        },
      },
      'assets/shared-vendor.js': {
        type: 'chunk',
        fileName: 'assets/shared-vendor.js',
        name: 'shared-vendor',
      },
      'assets/CronToolPage-aaa.js': {
        type: 'chunk',
        fileName: 'assets/CronToolPage-aaa.js',
        name: 'CronToolPage',
        imports: ['assets/dev-tools-bbb.js'],
        viteMetadata: {
          importedCss: ['assets/dev-tools-bbb.css'],
        },
      },
      'assets/dev-tools-bbb.js': {
        type: 'chunk',
        fileName: 'assets/dev-tools-bbb.js',
        name: 'dev-tools',
      },
      'assets/UnitPriceToolPage-ccc.js': {
        type: 'chunk',
        fileName: 'assets/UnitPriceToolPage-ccc.js',
        name: 'UnitPriceToolPage',
        imports: ['assets/calc-tools-ddd.js'],
        viteMetadata: {
          importedCss: ['assets/calc-tools-ddd.css'],
        },
      },
      'assets/calc-tools-ddd.js': {
        type: 'chunk',
        fileName: 'assets/calc-tools-ddd.js',
        name: 'calc-tools',
      },
      'assets/elk-heavy.js': {
        type: 'chunk',
        fileName: 'assets/elk-heavy.js',
        name: 'elk',
      },
      'assets/DbmlToolsPage-heavy.js': {
        type: 'chunk',
        fileName: 'assets/DbmlToolsPage-heavy.js',
        name: 'DbmlToolsPage',
        viteMetadata: {
          importedCss: ['assets/DbmlToolsPage-heavy.css'],
        },
      },
      'assets/AiWorkspacePage-heavy.js': {
        type: 'chunk',
        fileName: 'assets/AiWorkspacePage-heavy.js',
        name: 'AiWorkspacePage',
      },
      'assets/index-main.css': {
        type: 'asset',
        fileName: 'assets/index-main.css',
      },
      'assets/ToolsHubPage-eee.css': {
        type: 'asset',
        fileName: 'assets/ToolsHubPage-eee.css',
      },
    };

    const urls = collectMandatoryPrecacheUrls(mockBundle);

    expect(urls).toContain('/');
    expect(urls).toContain('/index.html');
    expect(urls).toContain('/manifest.webmanifest');
    expect(urls).toContain('/icons/app-icon.svg');
    expect(urls).toContain('/icons/app-icon-maskable.svg');
    expect(urls).toContain('/assets/index-main.js');
    expect(urls).toContain('/assets/index-main.css');
    expect(urls).toContain('/assets/shared-vendor.js');
    expect(urls).toContain('/assets/CronToolPage-aaa.js');
    expect(urls).toContain('/assets/dev-tools-bbb.js');
    expect(urls).toContain('/assets/dev-tools-bbb.css');
    expect(urls).toContain('/assets/UnitPriceToolPage-ccc.js');
    expect(urls).toContain('/assets/calc-tools-ddd.js');
    expect(urls).toContain('/assets/calc-tools-ddd.css');
    expect(urls).toContain('/assets/ToolsHubPage-eee.css');

    expect(urls).not.toContain('/assets/elk-heavy.js');
    expect(urls).not.toContain('/assets/DbmlToolsPage-heavy.js');
    expect(urls).not.toContain('/assets/DbmlToolsPage-heavy.css');
    expect(urls).not.toContain('/assets/AiWorkspacePage-heavy.js');
  });

  it('buildServiceWorkerSource는 버전 캐시 키와 비캐시 가드, 오프라인 폴백 로직을 포함한다', () => {
    const hash = computeDeterministicHash('a|b|c');
    expect(hash).toMatch(/^[0-9a-f]{8}$/);

    const swSource = buildServiceWorkerSource({
      cacheVersion: hash,
      precacheUrls: ['/', '/index.html', '/assets/index-123.js'],
    });

    expect(swSource).toContain('PRECACHE_URLS');
    expect(swSource).toContain(`my-space-shell-${hash}`);
    expect(swSource).toContain(`my-space-runtime-${hash}`);
    expect(swSource).toContain('no-store');
    expect(swSource).toContain('private');
    expect(swSource).toContain('/api');
    expect(swSource).toContain('/auth');
    expect(swSource).toContain('/index.html');
    expect(swSource).toContain('clients.claim()');
  });
});
