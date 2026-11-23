import { useState, useCallback, useRef, useEffect } from 'react';
import { NeuralStreamSession } from '../model/types';
import {
  INITIAL_NEURAL_SESSIONS,
  fetchNeuralSessions,
  createNeuralSession,
} from '../api/aiClient';

export function useNeuralSessions(
  onSessionReset?: () => void,
  enabled = true,
  initialSessionId?: string | null,
  sessionGeneration = 0,
) {
  const [sessions, setSessions] = useState<NeuralStreamSession[]>(INITIAL_NEURAL_SESSIONS);
  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => initialSessionId || '',
  );
  const currentSessionIdRef = useRef<string>(initialSessionId || '');
  const sessionGenRef = useRef<number>(sessionGeneration);
  sessionGenRef.current = sessionGeneration;

  // 세션 목록 초기 로드 (세션이 비어있는 경우 백엔드에 초기 세션 자동 생성)
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let isMounted = true;
    const capturedGen = sessionGenRef.current;
    void fetchNeuralSessions()
      .then(async (fetched) => {
        if (!isMounted || sessionGenRef.current !== capturedGen) return;
        if (fetched && fetched.length > 0) {
          setSessions(fetched);
          setActiveSessionId((prev) => {
            const preferredId =
              initialSessionId && fetched.some((s) => s.id === initialSessionId)
                ? initialSessionId
                : prev && fetched.some((s) => s.id === prev)
                  ? prev
                  : fetched[0].id;
            currentSessionIdRef.current = preferredId;
            return preferredId;
          });
        } else {
          try {
            const created = await createNeuralSession('새 AI 대화');
            if (isMounted && sessionGenRef.current === capturedGen) {
              setSessions([created]);
              setActiveSessionId(created.id);
              currentSessionIdRef.current = created.id;
            }
          } catch (e) {
            if (isMounted && sessionGenRef.current === capturedGen) {
              console.warn('초기 세션 생성 실패:', e);
            }
          }
        }
      })
      .catch((err) => {
        if (isMounted && sessionGenRef.current === capturedGen) {
          console.error('Failed to fetch neural sessions:', err);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [enabled, initialSessionId, sessionGeneration]);

  const selectSession = useCallback(
    (sessionId: string) => {
      if (!sessionId) return;
      setActiveSessionId(sessionId);
      currentSessionIdRef.current = sessionId;
      onSessionReset?.();
    },
    [onSessionReset],
  );

  const ensureSessionId = useCallback((): string => {
    const targetSessionId =
      activeSessionId || currentSessionIdRef.current || `session-ai-${Date.now()}`;
    currentSessionIdRef.current = targetSessionId;
    if (!activeSessionId) {
      setActiveSessionId(targetSessionId);
    }
    return targetSessionId;
  }, [activeSessionId]);

  const createNewSession = useCallback(async (): Promise<string> => {
    const capturedGen = sessionGenRef.current;
    try {
      const created = await createNeuralSession('새 AI 대화');
      if (sessionGenRef.current !== capturedGen) {
        return '';
      }
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created.id);
      currentSessionIdRef.current = created.id;
      onSessionReset?.();
      return created.id;
    } catch {
      if (sessionGenRef.current !== capturedGen) {
        return '';
      }
      const fallbackId = `session-${Date.now()}`;
      const newSession: NeuralStreamSession = {
        id: fallbackId,
        title: '새 AI 대화',
        status: 'LIVE',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setSessions((prev) => [newSession, ...prev]);
      setActiveSessionId(newSession.id);
      currentSessionIdRef.current = newSession.id;
      onSessionReset?.();
      return newSession.id;
    }
  }, [onSessionReset]);

  return {
    sessions,
    activeSessionId,
    setActiveSessionId,
    selectSession,
    currentSessionIdRef,
    ensureSessionId,
    createNewSession,
  };
}
