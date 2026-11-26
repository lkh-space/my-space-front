import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../../shared/api/types';
import { fetchAiSessions, toNeuralStreamSession } from '../api/aiClient';
import { AiChatMode, NeuralStreamSession } from '../model/types';

export interface UseNeuralSessionsOptions {
  isGuest?: boolean;
  initialSessionId?: string | null;
  sessionGeneration?: number;
}

export function useNeuralSessions(options: UseNeuralSessionsOptions = {}) {
  const { isGuest = false, initialSessionId = null, sessionGeneration = 0 } =
    options;

  const [rawSessions, setRawSessions] = useState<NeuralStreamSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(
    initialSessionId ?? '',
  );
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const hasInitializedRef = useRef(false);
  const initialSessionIdRef = useRef(initialSessionId);
  initialSessionIdRef.current = initialSessionId;
  const locallyCreatedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    locallyCreatedIdsRef.current.clear();
  }, [sessionGeneration]);

  const reloadSessions = useCallback(
    async (signal?: AbortSignal) => {
      if (isGuest) {
        setRawSessions([]);
        setSessionError(null);
        setIsLoadingSessions(false);
        return;
      }

      setIsLoadingSessions(true);
      setSessionError(null);

      try {
        const res = await fetchAiSessions(1, 20, signal);
        if (signal?.aborted) {
          return;
        }

        const mapped = res.items.map(toNeuralStreamSession);
        const serverIds = new Set(mapped.map((s) => s.id));
        setRawSessions((prev) => {
          const localOnly = prev.filter(
            (s) => locallyCreatedIdsRef.current.has(s.id) && !serverIds.has(s.id),
          );
          return [...localOnly, ...mapped];
        });

        const wasInitialized = hasInitializedRef.current;
        hasInitializedRef.current = true;
        const targetInitialId = initialSessionIdRef.current;

        setActiveSessionId((currentId) => {
          if (currentId && locallyCreatedIdsRef.current.has(currentId)) {
            return currentId;
          }
          if (mapped.length === 0) {
            return '';
          }
          if (targetInitialId && mapped.some((s) => s.id === targetInitialId)) {
            return targetInitialId;
          }
          if (currentId && mapped.some((s) => s.id === currentId)) {
            return currentId;
          }
          if (!wasInitialized) {
            return mapped[0].id;
          }
          return currentId;
        });
      } catch (err) {
        if (
          signal?.aborted ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }

        const detail =
          err instanceof ApiError
            ? err.message
            : 'AI 대화 세션 목록을 불러오지 못했습니다.';
        setSessionError(detail);
        setRawSessions((prev) =>
          prev.filter((s) => locallyCreatedIdsRef.current.has(s.id)),
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoadingSessions(false);
        }
      }
    },
    [isGuest],
  );

  useEffect(() => {
    if (isGuest) {
      setRawSessions([]);
      setActiveSessionId('');
      setSessionError(null);
      setIsLoadingSessions(false);
      return;
    }

    const controller = new AbortController();
    void reloadSessions(controller.signal);

    return () => {
      controller.abort();
    };
  }, [isGuest, reloadSessions, sessionGeneration]);

  const createNewSession = useCallback(() => {
    setActiveSessionId('');
    setSessionError(null);
  }, []);

  const upsertSessionFromStart = useCallback(
    (sessionId: string, titleHint?: string, mode: AiChatMode = 'CHAT') => {
      locallyCreatedIdsRef.current.add(sessionId);
      const now = new Date().toISOString();
      setRawSessions((prev) => {
        const existingIndex = prev.findIndex((s) => s.id === sessionId);
        if (existingIndex >= 0) {
          const updated = {
            ...prev[existingIndex],
            updatedAt: now,
          };
          const rest = prev.filter((s) => s.id !== sessionId);
          return [updated, ...rest];
        }

        const cleanTitle = titleHint?.trim();
        const derivedTitle = cleanTitle
          ? cleanTitle.length > 36
            ? `${cleanTitle.slice(0, 36)}...`
            : cleanTitle
          : '새 AI 대화';

        const created: NeuralStreamSession = {
          id: sessionId,
          title: derivedTitle,
          mode,
          updatedAt: now,
          status: 'LIVE',
        };
        return [created, ...prev];
      });
      setActiveSessionId(sessionId);
    },
    [],
  );

  const sessions = useMemo(
    () =>
      rawSessions.map((session) => ({
        ...session,
        status: (session.id === activeSessionId
          ? 'LIVE'
          : 'ARCHIVED') as NeuralStreamSession['status'],
      })),
    [activeSessionId, rawSessions],
  );

  return {
    sessions,
    activeSessionId,
    setActiveSessionId,
    isLoadingSessions,
    sessionError,
    reloadSessions,
    createNewSession,
    upsertSessionFromStart,
  };
}
