import { useSyncExternalStore } from 'react';
import { guestSandboxStore } from './guestSandboxStore';
import type { GuestSandboxSnapshot, GuestSandboxStore } from './types';

export interface UseGuestSandboxReturn extends GuestSandboxSnapshot {
  store: GuestSandboxStore;
  resetToInitialSeed: GuestSandboxStore['resetToInitialSeed'];
  createNote: GuestSandboxStore['createNote'];
  updateNote: GuestSandboxStore['updateNote'];
  deleteNote: GuestSandboxStore['deleteNote'];
  searchNotes: GuestSandboxStore['searchNotes'];
  markFeedAsRead: GuestSandboxStore['markFeedAsRead'];
  markAllFeedsAsRead: GuestSandboxStore['markAllFeedsAsRead'];
  toggleFeedStar: GuestSandboxStore['toggleFeedStar'];
  createSchedule: GuestSandboxStore['createSchedule'];
  updateSchedule: GuestSandboxStore['updateSchedule'];
  renewSchedule: GuestSandboxStore['renewSchedule'];
  deleteSchedule: GuestSandboxStore['deleteSchedule'];
  markNotificationAsRead: GuestSandboxStore['markNotificationAsRead'];
  setNotificationRead: GuestSandboxStore['setNotificationRead'];
  markAllNotificationsAsRead: GuestSandboxStore['markAllNotificationsAsRead'];
  appendAiSampleTurn: GuestSandboxStore['appendAiSampleTurn'];
}

/**
 * FE-005 인메모리 방문자 샌드박스 상태를 구독하고 CRUD 액션을 제공하는 훅
 */
export function useGuestSandbox(
  store: GuestSandboxStore = guestSandboxStore,
): UseGuestSandboxReturn {
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );

  return {
    ...snapshot,
    store,
    resetToInitialSeed: store.resetToInitialSeed,
    createNote: store.createNote,
    updateNote: store.updateNote,
    deleteNote: store.deleteNote,
    searchNotes: store.searchNotes,
    markFeedAsRead: store.markFeedAsRead,
    markAllFeedsAsRead: store.markAllFeedsAsRead,
    toggleFeedStar: store.toggleFeedStar,
    createSchedule: store.createSchedule,
    updateSchedule: store.updateSchedule,
    renewSchedule: store.renewSchedule,
    deleteSchedule: store.deleteSchedule,
    markNotificationAsRead: store.markNotificationAsRead,
    setNotificationRead: store.setNotificationRead,
    markAllNotificationsAsRead: store.markAllNotificationsAsRead,
    appendAiSampleTurn: store.appendAiSampleTurn,
  };
}
