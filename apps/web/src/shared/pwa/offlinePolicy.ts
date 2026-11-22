/**
 * PWA 오프라인 보장 범위 및 Service Worker 캐시 정책 모듈 (ADR-0009, NFR-005)
 * - 브라우저 런타임과 Vite 빌드 플러그인(vite-plugin-pwa.ts) 양쪽에서 공유되므로
 *   Node 내장 모듈을 사용하지 않는 순수 TypeScript로 유지한다.
 */

export const MANDATORY_OFFLINE_CHUNK_NAMES = [
  'ToolsHubPage',
  'CronToolPage',
  'RegexToolPage',
  'JwtToolPage',
  'TimestampToolPage',
  'DutchpayToolPage',
  'SalaryToolPage',
  'LoanToolPage',
  'UnitPriceToolPage',
  'DateBusinessToolPage',
] as const;

export const MANDATORY_OFFLINE_CSS_PREFIXES = [
  'index',
  'ToolsHubPage',
  'dev-tools',
  'calc-tools',
] as const;

export const STATIC_PRECACHE_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/app-icon.svg',
  '/icons/app-icon-maskable.svg',
  '/favicon.ico',
] as const;

export const NON_CACHEABLE_PATH_PREFIXES = [
  '/api/',
  '/ai/',
  '/auth/',
  '/version',
  '/env-config.js',
  '/sw.js',
] as const;

const MANDATORY_OFFLINE_ROUTES: ReadonlySet<string> = new Set([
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
]);

export interface MinimalBundleChunk {
  type: 'chunk';
  fileName: string;
  name?: string;
  isEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  viteMetadata?: {
    importedCss?: Set<string> | string[];
    importedAssets?: Set<string> | string[];
  };
}

export interface MinimalBundleAsset {
  type: 'asset';
  fileName: string;
  name?: string;
}

export type MinimalBundleEntry = MinimalBundleChunk | MinimalBundleAsset;

function normalizePathname(pathname: string): string {
  if (!pathname) return '/';
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * 인증·API·AI 스트리밍·버전/환경 동적 스크립트는 Service Worker 정적 캐시에서 완전히 배제한다.
 */
export function isNeverCachePath(pathname: string): boolean {
  const path = normalizePathname(pathname);
  return (
    path === '/api' ||
    path.startsWith('/api/') ||
    path === '/ai' ||
    path.startsWith('/ai/') ||
    path === '/auth' ||
    path.startsWith('/auth/') ||
    path === '/version' ||
    path.startsWith('/version.') ||
    path === '/env-config.js' ||
    path === '/sw.js'
  );
}

/**
 * 지연 캐싱(Cache-first)이 허용되는 정적 번들 및 앱 아이콘 리소스인지 판별한다.
 */
export function isStaticRuntimeCacheablePath(pathname: string): boolean {
  const path = normalizePathname(pathname);
  if (isNeverCachePath(path)) {
    return false;
  }
  return (
    path.startsWith('/assets/') ||
    path.startsWith('/icons/') ||
    path === '/manifest.webmanifest' ||
    path === '/favicon.ico'
  );
}

/**
 * 최초 캐시 완료 후 네트워크 없이도 동작해야 하는 필수 오프라인 경로(FN-016~FN-023)인지 판별한다.
 */
export function isMandatoryOfflineRoute(pathname: string): boolean {
  const path = normalizePathname(pathname);
  return MANDATORY_OFFLINE_ROUTES.has(path);
}

function toPublicAssetUrl(fileName: string): string {
  return fileName.startsWith('/') ? fileName : `/${fileName}`;
}

function isMandatoryChunkEntry(entry: MinimalBundleChunk): boolean {
  if (entry.isEntry) {
    return true;
  }
  if (
    entry.name &&
    (MANDATORY_OFFLINE_CHUNK_NAMES as readonly string[]).includes(entry.name)
  ) {
    return true;
  }
  return MANDATORY_OFFLINE_CHUNK_NAMES.some(
    (chunkName) =>
      entry.fileName.startsWith(`assets/${chunkName}-`) ||
      entry.fileName.startsWith(`assets/${chunkName}.`) ||
      entry.fileName.startsWith(`${chunkName}-`) ||
      entry.fileName === `${chunkName}.js`,
  );
}

const MANDATORY_CSS_PATTERN = new RegExp(
  `^(?:assets/)?(?:${MANDATORY_OFFLINE_CSS_PREFIXES.join('|')})(?:-[^/]+)?\\.css$`,
);

/**
 * Vite/Rolldown OutputBundle에서 App Shell과 필수 오프라인 도구(계산기 5종·개발 도구 4종)의
 * 정적 import 그래프만 추출해 프리캐시 URL 목록을 구성한다.
 * - dynamicImports는 따라가지 않으므로 elk/cytoscape/mermaid/katex 등 대형 비필수 청크는 제외된다.
 */
export function collectMandatoryPrecacheUrls(
  bundle: Record<string, MinimalBundleEntry>,
): string[] {
  const precacheUrls = new Set<string>(STATIC_PRECACHE_SHELL_URLS);
  const visitedChunks = new Set<string>();
  const queue: string[] = [];

  for (const [key, entry] of Object.entries(bundle)) {
    if (entry.type === 'chunk') {
      if (isMandatoryChunkEntry(entry)) {
        queue.push(key);
      }
      continue;
    }

    if (
      entry.type === 'asset' &&
      MANDATORY_CSS_PATTERN.test(entry.fileName)
    ) {
      precacheUrls.add(toPublicAssetUrl(entry.fileName));
    }
  }

  while (queue.length > 0) {
    const currentKey = queue.shift();
    if (!currentKey || visitedChunks.has(currentKey)) {
      continue;
    }
    visitedChunks.add(currentKey);

    const entry = bundle[currentKey];
    if (!entry || entry.type !== 'chunk') {
      continue;
    }

    precacheUrls.add(toPublicAssetUrl(entry.fileName));

    const importedCss = entry.viteMetadata?.importedCss;
    if (importedCss) {
      for (const cssFile of importedCss) {
        precacheUrls.add(toPublicAssetUrl(cssFile));
      }
    }

    if (entry.imports) {
      for (const importedKey of entry.imports) {
        if (!visitedChunks.has(importedKey)) {
          queue.push(importedKey);
        }
      }
    }
  }

  return Array.from(precacheUrls).sort();
}

/**
 * 순수 JS FNV-1a 32비트 결정적 해시(8자리 16진수)를 계산한다.
 */
export function computeDeterministicHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * 프로덕션 빌드에서 방출할 Service Worker(sw.js) 소스를 생성한다.
 */
export function buildServiceWorkerSource(options: {
  cacheVersion: string;
  precacheUrls: string[];
}): string {
  const { cacheVersion, precacheUrls } = options;
  const serializedUrls = JSON.stringify(precacheUrls, null, 2);

  return `/* my-space v2 PWA Service Worker (자동 생성됨) */
const SHELL_CACHE = ${JSON.stringify(`my-space-shell-${cacheVersion}`)};
const RUNTIME_CACHE = ${JSON.stringify(`my-space-runtime-${cacheVersion}`)};
const PRECACHE_URLS = ${serializedUrls};

function normalizePath(pathname) {
  if (!pathname) return '/';
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

function isNeverCachePath(pathname) {
  const path = normalizePath(pathname);
  return (
    path === '/api' ||
    path.startsWith('/api/') ||
    path === '/ai' ||
    path.startsWith('/ai/') ||
    path === '/auth' ||
    path.startsWith('/auth/') ||
    path === '/version' ||
    path.startsWith('/version.') ||
    path === '/env-config.js' ||
    path === '/sw.js'
  );
}

function isStaticRuntimeCacheablePath(pathname) {
  const path = normalizePath(pathname);
  if (isNeverCachePath(path)) return false;
  return (
    path.startsWith('/assets/') ||
    path.startsWith('/icons/') ||
    path === '/manifest.webmanifest' ||
    path === '/favicon.ico'
  );
}

function isCacheableResponse(response) {
  if (!response || !response.ok || response.type !== 'basic') {
    return false;
  }
  const cacheControl = (response.headers && response.headers.get('cache-control')) || '';
  const lowerCc = cacheControl.toLowerCase();
  if (lowerCc.indexOf('no-store') !== -1 || lowerCc.indexOf('private') !== -1) {
    return false;
  }
  return true;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map((url) =>
            cache.add(url).catch(() => undefined),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith('my-space-shell-') ||
                  key.startsWith('my-space-runtime-')) &&
                key !== SHELL_CACHE &&
                key !== RUNTIME_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (!request || request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (isNeverCachePath(url.pathname)) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (
            (url.pathname === '/' || url.pathname === '/index.html') &&
            isCacheableResponse(response)
          ) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() =>
          caches.match('/index.html').then(
            (cached) =>
              cached ||
              new Response('Offline shell unavailable', {
                status: 503,
                statusText: 'Service Unavailable',
              }),
          ),
        ),
    );
    return;
  }

  if (isStaticRuntimeCacheablePath(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) {
          return cached;
        }
        return fetch(request)
          .then((response) => {
            if (isCacheableResponse(response)) {
              const copy = response.clone();
              caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(
            () =>
              new Response('Offline asset unavailable', {
                status: 503,
                statusText: 'Service Unavailable',
              }),
          );
      }),
    );
  }
});
`;
}
