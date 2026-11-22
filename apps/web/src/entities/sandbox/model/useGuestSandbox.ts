import { useMemo, useSyncExternalStore } from 'react';
import { guestSandboxStore } from './guestSandboxStore';
import type { GuestSandboxSnapshot, GuestSandboxStore } from './types';

export interface UseGuestSandboxReturn extends GuestSandboxSnapshot {
  store: GuestSandboxStore;
  resetToInitialSeed: GuestSandboxStore['resetToInitialSeed'];
  createFolder: GuestSandboxStore['createFolder'];
  updateFolder: GuestSandboxStore['updateFolder'];
  deleteFolder: GuestSandboxStore['deleteFolder'];
  createNote: GuestSandboxStore['createNote'];
  updateNote: GuestSandboxStore['updateNote'];
  deleteNote: GuestSandboxStore['deleteNote'];
  searchNotes: GuestSandboxStore['searchNotes'];
  markFeedAsRead: GuestSandboxStore['markFeedAsRead'];
  setFeedRead: GuestSandboxStore['setFeedRead'];
  markAllFeedsAsRead: GuestSandboxStore['markAllFeedsAsRead'];
  markFilteredFeedsAsRead: GuestSandboxStore['markFilteredFeedsAsRead'];
  toggleFeedStar: GuestSandboxStore['toggleFeedStar'];
  addFeedSource: GuestSandboxStore['addFeedSource'];
  toggleFeedSourceActive: GuestSandboxStore['toggleFeedSourceActive'];
  deleteFeedSource: GuestSandboxStore['deleteFeedSource'];
  createFilterRule: GuestSandboxStore['createFilterRule'];
  updateFilterRule: GuestSandboxStore['updateFilterRule'];
  deleteFilterRule: GuestSandboxStore['deleteFilterRule'];
  createSchedule: GuestSandboxStore['createSchedule'];
  updateSchedule: GuestSandboxStore['updateSchedule'];
  renewSchedule: GuestSandboxStore['renewSchedule'];
  deleteSchedule: GuestSandboxStore['deleteSchedule'];
  markNotificationAsRead: GuestSandboxStore['markNotificationAsRead'];
  setNotificationRead: GuestSandboxStore['setNotificationRead'];
  markAllNotificationsAsRead: GuestSandboxStore['markAllNotificationsAsRead'];
  appendAiSampleTurn: GuestSandboxStore['appendAiSampleTurn'];
  resetAiMessages: GuestSandboxStore['resetAiMessages'];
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

  return useMemo(
    () => ({
      ...snapshot,
      store,
      resetToInitialSeed: store.resetToInitialSeed,
      createFolder: store.createFolder,
      updateFolder: store.updateFolder,
      deleteFolder: store.deleteFolder,
      createNote: store.createNote,
      updateNote: store.updateNote,
      deleteNote: store.deleteNote,
      searchNotes: store.searchNotes,
      markFeedAsRead: store.markFeedAsRead,
      setFeedRead: store.setFeedRead,
      markAllFeedsAsRead: store.markAllFeedsAsRead,
      markFilteredFeedsAsRead: store.markFilteredFeedsAsRead,
      toggleFeedStar: store.toggleFeedStar,
      addFeedSource: store.addFeedSource,
      toggleFeedSourceActive: store.toggleFeedSourceActive,
      deleteFeedSource: store.deleteFeedSource,
      createFilterRule: store.createFilterRule,
      updateFilterRule: store.updateFilterRule,
      deleteFilterRule: store.deleteFilterRule,
      createSchedule: store.createSchedule,
      updateSchedule: store.updateSchedule,
      renewSchedule: store.renewSchedule,
      deleteSchedule: store.deleteSchedule,
      markNotificationAsRead: store.markNotificationAsRead,
      setNotificationRead: store.setNotificationRead,
      markAllNotificationsAsRead: store.markAllNotificationsAsRead,
      appendAiSampleTurn: store.appendAiSampleTurn,
      resetAiMessages: store.resetAiMessages,
    }),
    [snapshot, store],
  );
}
