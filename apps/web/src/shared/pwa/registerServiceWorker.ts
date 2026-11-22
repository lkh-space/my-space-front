/**
 * 프로덕션 빌드 환경에서 Service Worker를 안전하게 등록하는 유틸리티
 */

interface RegisterServiceWorkerOptions {
  isProd?: boolean;
  swUrl?: string;
}

/**
 * 개발/테스트 환경이나 Service Worker 미지원 브라우저에서는 등록을 건너뛴다.
 */
export function shouldRegisterServiceWorker(
  isProd: boolean = import.meta.env.PROD,
  nav: Navigator | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined,
): boolean {
  return Boolean(isProd && nav && 'serviceWorker' in nav);
}

/**
 * 애플리케이션 루트 스코프('/')에 Service Worker를 등록한다.
 * 등록에 실패하더라도 앱 초기 렌더링을 방해하지 않도록 null을 반환한다.
 */
export async function registerAppServiceWorker(
  options: RegisterServiceWorkerOptions = {},
): Promise<ServiceWorkerRegistration | null> {
  const isProd = options.isProd ?? import.meta.env.PROD;
  const swUrl = options.swUrl ?? '/sw.js';

  if (!shouldRegisterServiceWorker(isProd)) {
    return null;
  }

  try {
    return await navigator.serviceWorker.register(swUrl, { scope: '/' });
  } catch {
    return null;
  }
}
