import { useSyncExternalStore } from 'react';

interface OwnerUnreadIndicatorState {
  hasUnread: boolean;
  sessionGeneration: number | null;
}

const INITIAL_STATE: OwnerUnreadIndicatorState = {
  hasUnread: false,
  sessionGeneration: null,
};

let currentState: OwnerUnreadIndicatorState = INITIAL_STATE;
const listeners = new Set<() => void>();

function emitChange(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): OwnerUnreadIndicatorState {
  return currentState;
}

/**
 * OWNER 모드의 미읽음 알림 존재 여부를 상단 헤더 인디케이터에 동기화합니다.
 */
export function setOwnerHasUnreadNotifications(
  hasUnread: boolean,
  sessionGeneration: number | null = null,
): void {
  if (
    currentState.hasUnread === hasUnread &&
    currentState.sessionGeneration === sessionGeneration
  ) {
    return;
  }
  currentState = {
    hasUnread,
    sessionGeneration,
  };
  emitChange();
}

/**
 * 세션 전환·로그아웃 시 이전 OWNER 미읽음 알림 상태를 초기화합니다.
 */
export function resetOwnerUnreadNotifications(): void {
  if (!currentState.hasUnread && currentState.sessionGeneration === null) {
    return;
  }
  currentState = INITIAL_STATE;
  emitChange();
}

/**
 * 현재 세션 세대(sessionGeneration)와 일치하는 OWNER 미읽음 알림 여부를 반환합니다.
 */
export function useOwnerHasUnreadNotifications(
  sessionGeneration?: number | null,
): boolean {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  if (
    snapshot.sessionGeneration !== null &&
    sessionGeneration !== undefined &&
    sessionGeneration !== null &&
    snapshot.sessionGeneration !== sessionGeneration
  ) {
    return false;
  }
  return snapshot.hasUnread;
}
