/**
 * HTTP 계층에서 감지된 401(미인증·세션 만료) 및 403(인가 실패·요청 출처 차단) 전역 이벤트 버스
 * - shared 레이어 독립성을 유지해 AuthContext가 직접 구독할 수 있도록 한다.
 */
export type HttpAuthEvent =
  | {
      type: 'unauthorized';
      statusCode: 401;
      code: string;
      message: string;
      path: string;
    }
  | {
      type: 'forbidden';
      statusCode: 403;
      code: string;
      message: string;
      path: string;
    }
  | {
      type: 'origin_rejected';
      statusCode: 403;
      code: 'ERR_AUTH_ORIGIN_REJECTED';
      message: string;
      path: string;
    };

type HttpAuthEventListener = (event: HttpAuthEvent) => void;

const listeners = new Set<HttpAuthEventListener>();

/**
 * HTTP 인증/인가 실패 이벤트를 구독하고 해제 함수를 반환합니다.
 */
export function subscribeHttpAuthEvents(
  listener: HttpAuthEventListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * 등록된 구독자들에게 HTTP 인증/인가 실패 이벤트를 전파합니다.
 */
export function emitHttpAuthEvent(event: HttpAuthEvent): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener(event);
    } catch {
      // 개별 리스너 오류가 다른 구독자 알림을 중단시키지 않도록 격리
    }
  }
}

/**
 * 테스트 격리를 위해 등록된 모든 리스너를 제거합니다.
 */
export function clearHttpAuthEventListeners(): void {
  listeners.clear();
}
