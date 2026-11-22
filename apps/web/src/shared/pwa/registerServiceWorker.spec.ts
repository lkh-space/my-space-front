import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  registerAppServiceWorker,
  shouldRegisterServiceWorker,
} from './registerServiceWorker';

describe('registerServiceWorker', () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(
    window.navigator,
    'serviceWorker',
  );

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(
        window.navigator,
        'serviceWorker',
        originalDescriptor,
      );
    } else {
      delete (window.navigator as unknown as Record<string, unknown>)
        .serviceWorker;
    }
    vi.restoreAllMocks();
  });

  it('프로덕션 환경이 아니면 Service Worker를 등록하지 않는다', async () => {
    const registerMock = vi.fn();
    Object.defineProperty(window.navigator, 'serviceWorker', {
      configurable: true,
      value: { register: registerMock },
    });

    expect(shouldRegisterServiceWorker(false, window.navigator)).toBe(false);
    const reg = await registerAppServiceWorker({ isProd: false });
    expect(reg).toBeNull();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('프로덕션 환경에서는 루트 스코프(/)로 /sw.js를 등록한다', async () => {
    const mockRegistration = { scope: '/' } as ServiceWorkerRegistration;
    const registerMock = vi.fn().mockResolvedValue(mockRegistration);
    Object.defineProperty(window.navigator, 'serviceWorker', {
      configurable: true,
      value: { register: registerMock },
    });

    expect(shouldRegisterServiceWorker(true, window.navigator)).toBe(true);
    const reg = await registerAppServiceWorker({ isProd: true });
    expect(registerMock).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    expect(reg).toBe(mockRegistration);
  });

  it('등록 중 오류가 발생해도 예외를 던지지 않고 null을 반환한다', async () => {
    const registerMock = vi
      .fn()
      .mockRejectedValue(new Error('Registration blocked'));
    Object.defineProperty(window.navigator, 'serviceWorker', {
      configurable: true,
      value: { register: registerMock },
    });

    const reg = await registerAppServiceWorker({ isProd: true });
    expect(reg).toBeNull();
  });
});
