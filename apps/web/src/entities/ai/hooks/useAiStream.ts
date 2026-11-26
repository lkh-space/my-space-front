import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createIdempotencyKey } from '../../../shared/api/client';
import { ApiError } from '../../../shared/api/types';
import { useGuestSandbox } from '../../sandbox';
import {
  fetchAiSessionMessages,
  interruptAiRequest,
  streamAiChat,
  streamAiVoice,
  toSpokenTranscriptMessage,
} from '../api/aiClient';
import {
  speakBrowserSpeech,
  stopSpeaking as stopBrowserSpeech,
} from '../lib/browserSpeech';
import {
  AiChatMode,
  AiEngineState,
  AudioSettings,
  NeuralStreamSession,
  SpokenTranscriptMessage,
} from '../model/types';
import { useMediaRecorderPtt } from './useMediaRecorderPtt';
import { useNeuralSessions } from './useNeuralSessions';

export interface UseAiStreamOptions {
  isGuest?: boolean;
  initialSessionId?: string | null;
  sessionGeneration?: number;
  registerSessionCleanup?: (fn: () => void) => () => void;
}

const GUEST_VIRTUAL_SESSION: NeuralStreamSession = {
  id: 'guest-sandbox-session',
  title: '체험 AI 모의 세션',
  mode: 'CHAT',
  updatedAt: '2026-11-22T09:00:00.000Z',
  status: 'LIVE',
};

function decodeBase64ToBlob(base64: string, mimeType: string): Blob | null {
  try {
    const clean = base64.trim();
    if (!clean || typeof atob !== 'function') {
      return null;
    }
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType || 'audio/mpeg' });
  } catch {
    return null;
  }
}

export function useAiStream(options: UseAiStreamOptions = {}) {
  const {
    isGuest = false,
    initialSessionId = null,
    sessionGeneration = 0,
    registerSessionCleanup,
  } = options;

  const {
    aiMessages: guestAiMessages,
    appendAiSampleTurn,
    resetAiMessages,
  } = useGuestSandbox();

  const {
    sessions,
    activeSessionId,
    setActiveSessionId,
    isLoadingSessions,
    sessionError,
    reloadSessions,
    createNewSession: resetSessionDraft,
    upsertSessionFromStart,
  } = useNeuralSessions({
    isGuest,
    initialSessionId,
    sessionGeneration,
  });

  const [engineState, setEngineState] = useState<AiEngineState>('IDLE');
  const [messages, setMessages] = useState<SpokenTranscriptMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [streamNotice, setStreamNotice] = useState<string | null>(null);
  const [processingElapsedMs, setProcessingElapsedMs] = useState(0);
  const [lastLatencyMs, setLastLatencyMs] = useState<number>(0);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>({
    isMicMuted: false,
    speechSpeed: 1.0,
    selectedVoice: 'Korean Male (기본)',
    volumeDb: -18.0,
    pitchHz: 115,
    synthBufferMs: 120,
  });

  const { startRecording, stopRecording, cancelRecording } =
    useMediaRecorderPtt();

  const activeRequestIdRef = useRef<string | null>(null);
  const activeStreamSessionIdRef = useRef<string | null>(null);
  const skipNextHistoryLoadSessionRef = useRef<string | null>(null);
  const streamAbortControllerRef = useRef<AbortController | null>(null);
  const processingStartAtRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  const audioQueueRef = useRef<Array<{ blob: Blob }>>([]);
  const currentAudioElRef = useRef<HTMLAudioElement | null>(null);
  const currentObjectUrlRef = useRef<string | null>(null);
  const isAudioDrainingRef = useRef(false);
  const browserSpeechCancelRef = useRef<(() => void) | null>(null);
  const speechSpeedRef = useRef(audioSettings.speechSpeed);
  speechSpeedRef.current = audioSettings.speechSpeed;

  const stopAllAudio = useCallback(() => {
    audioQueueRef.current = [];
    isAudioDrainingRef.current = false;

    if (currentAudioElRef.current) {
      currentAudioElRef.current.pause();
      currentAudioElRef.current.onended = null;
      currentAudioElRef.current.onerror = null;
      currentAudioElRef.current = null;
    }

    if (currentObjectUrlRef.current && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(currentObjectUrlRef.current);
      currentObjectUrlRef.current = null;
    }

    if (browserSpeechCancelRef.current) {
      browserSpeechCancelRef.current();
      browserSpeechCancelRef.current = null;
    }
    stopBrowserSpeech();
    setIsPlayingAudio(false);
  }, []);

  const drainAudioQueue = useCallback(() => {
    if (isAudioDrainingRef.current) {
      return;
    }
    if (
      typeof Audio === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      audioQueueRef.current = [];
      return;
    }

    const nextItem = audioQueueRef.current.shift();
    if (!nextItem) {
      isAudioDrainingRef.current = false;
      setIsPlayingAudio(false);
      if (!activeRequestIdRef.current && isMountedRef.current) {
        setEngineState('IDLE');
      }
      return;
    }

    isAudioDrainingRef.current = true;
    setIsPlayingAudio(true);

    try {
      const objectUrl = URL.createObjectURL(nextItem.blob);
      currentObjectUrlRef.current = objectUrl;
      const audio = new Audio(objectUrl);
      audio.playbackRate = speechSpeedRef.current;
      currentAudioElRef.current = audio;

      const finishChunk = () => {
        if (currentObjectUrlRef.current) {
          URL.revokeObjectURL(currentObjectUrlRef.current);
          currentObjectUrlRef.current = null;
        }
        currentAudioElRef.current = null;
        isAudioDrainingRef.current = false;
        drainAudioQueue();
      };

      audio.onended = finishChunk;
      audio.onerror = finishChunk;

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          finishChunk();
        });
      }
    } catch {
      isAudioDrainingRef.current = false;
      setIsPlayingAudio(false);
    }
  }, []);

  const enqueueAudioChunk = useCallback(
    (base64Chunk: string, mimeType: string) => {
      const blob = decodeBase64ToBlob(base64Chunk, mimeType);
      if (!blob) {
        return;
      }
      audioQueueRef.current.push({ blob });
      drainAudioQueue();
    },
    [drainAudioQueue],
  );

  // THINKING 경과 시간 타이머
  useEffect(() => {
    if (engineState !== 'THINKING') {
      return;
    }
    const startAt = Date.now();
    processingStartAtRef.current = startAt;
    setProcessingElapsedMs(0);

    const interval = setInterval(() => {
      setProcessingElapsedMs(Date.now() - startAt);
    }, 100);

    return () => {
      clearInterval(interval);
    };
  }, [engineState]);

  // 언마운트 정리
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      streamAbortControllerRef.current?.abort();
      cancelRecording();
      stopAllAudio();
    };
  }, [cancelRecording, stopAllAudio]);

  // 활성 세션 메시지 이력 로드
  useEffect(() => {
    if (isGuest) {
      return;
    }

    if (!activeSessionId) {
      setMessages([]);
      setNextCursor(null);
      setHasMoreMessages(false);
      setIsLoadingMessages(false);
      return;
    }

    if (skipNextHistoryLoadSessionRef.current === activeSessionId) {
      skipNextHistoryLoadSessionRef.current = null;
      return;
    }

    const controller = new AbortController();
    setIsLoadingMessages(true);
    setStreamNotice(null);

    void fetchAiSessionMessages(activeSessionId, null, 30, controller.signal)
      .then((res) => {
        if (controller.signal.aborted || !isMountedRef.current) {
          return;
        }
        setMessages(res.items.map(toSpokenTranscriptMessage));
        setNextCursor(res.meta.nextCursor);
        setHasMoreMessages(res.meta.hasMore);
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }
        const detail =
          err instanceof ApiError
            ? err.message
            : '대화 이력을 불러오지 못했습니다.';
        setStreamNotice(detail);
      })
      .finally(() => {
        if (!controller.signal.aborted && isMountedRef.current) {
          setIsLoadingMessages(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [activeSessionId, isGuest]);

  const loadOlderMessages = useCallback(async () => {
    if (isGuest || !activeSessionId || !hasMoreMessages || !nextCursor) {
      return;
    }

    setIsLoadingMessages(true);
    try {
      const res = await fetchAiSessionMessages(activeSessionId, nextCursor, 30);
      const older = res.items.map(toSpokenTranscriptMessage);
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const filtered = older.filter((m) => !existingIds.has(m.id));
        return [...filtered, ...prev];
      });
      setNextCursor(res.meta.nextCursor);
      setHasMoreMessages(res.meta.hasMore);
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? err.message
          : '이전 대화 이력을 추가로 불러오지 못했습니다.';
      setStreamNotice(detail);
    } finally {
      if (isMountedRef.current) {
        setIsLoadingMessages(false);
      }
    }
  }, [activeSessionId, hasMoreMessages, isGuest, nextCursor]);

  const clearMessages = useCallback(() => {
    if (isGuest) {
      resetAiMessages();
      return;
    }
    setMessages([]);
    setNextCursor(null);
    setHasMoreMessages(false);
    setStreamNotice(null);
  }, [isGuest, resetAiMessages]);

  const clearStreamNotice = useCallback(() => {
    setStreamNotice(null);
  }, []);

  const markMessageSaved = useCallback((messageId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, isCompleted: true } : m)),
    );
  }, []);

  const interruptSpeech = useCallback(() => {
    const reqId = activeRequestIdRef.current;
    cancelRecording();
    stopAllAudio();

    if (isGuest || !reqId) {
      streamAbortControllerRef.current?.abort();
      activeRequestIdRef.current = null;
      setEngineState('IDLE');
      return;
    }

    void interruptAiRequest(reqId)
      .then((res) => {
        if (!isMountedRef.current) {
          return;
        }
        streamAbortControllerRef.current?.abort();
        activeRequestIdRef.current = null;

        setMessages((prev) =>
          prev.map((m) => {
            if (m.requestId !== reqId || m.role !== 'assistant') {
              return m;
            }
            if (res.status === 'COMPLETED') {
              return {
                ...m,
                streamStatus: 'COMPLETED',
                isStreaming: false,
                isCompleted: true,
              };
            }
            return {
              ...m,
              streamStatus: res.status,
              isStreaming: false,
              isCompleted: false,
            };
          }),
        );

        if (res.status === 'INTERRUPTED') {
          setStreamNotice('응답 생성을 중단했습니다.');
        }
        setEngineState('IDLE');
      })
      .catch(() => {
        streamAbortControllerRef.current?.abort();
        activeRequestIdRef.current = null;
        if (isMountedRef.current) {
          setEngineState('IDLE');
        }
      });
  }, [cancelRecording, isGuest, stopAllAudio]);

  // 로그아웃/세션 정리 등록
  useEffect(() => {
    if (!registerSessionCleanup) {
      return;
    }
    return registerSessionCleanup(() => {
      streamAbortControllerRef.current?.abort();
      activeRequestIdRef.current = null;
      cancelRecording();
      stopAllAudio();
      if (!isGuest) {
        setMessages([]);
        setNextCursor(null);
        setHasMoreMessages(false);
      } else {
        resetAiMessages();
      }
      setEngineState('IDLE');
    });
  }, [cancelRecording, isGuest, registerSessionCleanup, resetAiMessages, stopAllAudio]);

  const runOwnerStream = useCallback(
    async (params: {
      mode: AiChatMode;
      text?: string;
      audioBlob?: Blob;
      fallbackTranscript?: string;
    }) => {
      streamAbortControllerRef.current?.abort();
      stopAllAudio();
      setStreamNotice(null);

      const controller = new AbortController();
      streamAbortControllerRef.current = controller;

      const requestId = createIdempotencyKey();
      const targetSessionId = activeSessionId ? activeSessionId : null;
      activeRequestIdRef.current = requestId;
      activeStreamSessionIdRef.current = targetSessionId;

      const userMsgId = `local-user-${requestId}`;
      const assistantPlaceholderId = `local-assistant-${requestId}`;
      const startTimestamp = Date.now();
      let firstTokenRecorded = false;
      let firstTokenLatencyMs: number | undefined;

      const initialUserMessage: SpokenTranscriptMessage = {
        id: userMsgId,
        requestId,
        role: 'user',
        content:
          params.mode === 'VOICE'
            ? params.fallbackTranscript?.trim() || '음성 입력 인식 중...'
            : (params.text ?? ''),
        timestamp: new Date().toISOString(),
        streamStatus: params.mode === 'VOICE' ? 'STREAMING' : 'COMPLETED',
        isCompleted: params.mode !== 'VOICE',
      };

      const initialAssistantMessage: SpokenTranscriptMessage = {
        id: assistantPlaceholderId,
        requestId,
        role: 'assistant',
        content: '',
        timestamp: new Date().toISOString(),
        streamStatus: 'GENERATING',
        isStreaming: true,
        isCompleted: false,
      };

      setMessages((prev) => [...prev, initialUserMessage, initialAssistantMessage]);
      setEngineState('THINKING');

      const titleHint = params.text ?? params.fallbackTranscript;

      const handlers = {
        onStart: (event: { requestId: string; sessionId: string; messageId: string }) => {
          if (controller.signal.aborted || !isMountedRef.current) {
            return;
          }
          activeStreamSessionIdRef.current = event.sessionId;
          if (!activeSessionId || activeSessionId !== event.sessionId) {
            skipNextHistoryLoadSessionRef.current = event.sessionId;
            upsertSessionFromStart(event.sessionId, titleHint, params.mode);
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantPlaceholderId
                ? {
                    ...m,
                    id: event.messageId,
                    requestId: event.requestId,
                    streamStatus: 'GENERATING',
                    isStreaming: true,
                  }
                : m,
            ),
          );
        },
        onTranscript: (event: { text: string }) => {
          if (controller.signal.aborted || !isMountedRef.current) {
            return;
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === userMsgId
                ? {
                    ...m,
                    content: event.text,
                    streamStatus: 'COMPLETED',
                    isCompleted: true,
                  }
                : m,
            ),
          );
        },
        onToken: (event: { token: string }) => {
          if (controller.signal.aborted || !isMountedRef.current) {
            return;
          }
          if (!firstTokenRecorded) {
            firstTokenRecorded = true;
            firstTokenLatencyMs = Date.now() - startTimestamp;
            setLastLatencyMs(firstTokenLatencyMs);
            setEngineState('SPEAKING');
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.requestId === requestId && m.role === 'assistant'
                ? {
                    ...m,
                    content: `${m.content}${event.token}`,
                    streamStatus: 'STREAMING',
                    isStreaming: true,
                  }
                : m,
            ),
          );
        },
        onAudio: (event: { chunk: string; mimeType: string }) => {
          if (controller.signal.aborted || !isMountedRef.current) {
            return;
          }
          setEngineState('SPEAKING');
          enqueueAudioChunk(event.chunk, event.mimeType);
        },
        onDone: (event: { messageId: string; totalTokens?: number }) => {
          if (controller.signal.aborted || !isMountedRef.current) {
            return;
          }
          const totalDurationMs = Date.now() - startTimestamp;
          activeRequestIdRef.current = null;
          setMessages((prev) =>
            prev.map((m) =>
              m.requestId === requestId && m.role === 'assistant'
                ? {
                    ...m,
                    id: event.messageId || m.id,
                    streamStatus: 'COMPLETED',
                    isStreaming: false,
                    isCompleted: true,
                    latencyMs: totalDurationMs,
                    benchmark: {
                      firstTokenMs: firstTokenLatencyMs,
                      totalTokens: event.totalTokens,
                    },
                  }
                : m,
            ),
          );
          if (!isAudioDrainingRef.current && audioQueueRef.current.length === 0) {
            setEngineState('IDLE');
          }
        },
        onInterrupt: (event: { requestId: string; reason?: string }) => {
          if (controller.signal.aborted || !isMountedRef.current) {
            return;
          }
          activeRequestIdRef.current = null;
          stopAllAudio();
          setMessages((prev) =>
            prev.map((m) =>
              m.requestId === event.requestId && m.role === 'assistant'
                ? {
                    ...m,
                    streamStatus: 'INTERRUPTED',
                    isStreaming: false,
                    isCompleted: false,
                  }
                : m,
            ),
          );
          setStreamNotice('응답 생성이 중단되었습니다.');
          setEngineState('IDLE');
        },
        onError: (event: { code: string; detail: string; traceId?: string }) => {
          if (controller.signal.aborted || !isMountedRef.current) {
            return;
          }
          activeRequestIdRef.current = null;
          stopAllAudio();
          setMessages((prev) =>
            prev.map((m) =>
              m.requestId === requestId && m.role === 'assistant'
                ? {
                    ...m,
                    content: m.content || event.detail,
                    streamStatus: 'FAILED',
                    traceId: event.traceId,
                    isStreaming: false,
                    isCompleted: false,
                  }
                : m,
            ),
          );
          setStreamNotice(
            event.traceId
              ? `${event.detail} (traceId: ${event.traceId})`
              : event.detail,
          );
          setEngineState('IDLE');

          const errorSessionId = activeStreamSessionIdRef.current;
          if (errorSessionId) {
            void fetchAiSessionMessages(errorSessionId, null, 30)
              .then((res) => {
                if (isMountedRef.current && !controller.signal.aborted) {
                  setMessages(res.items.map(toSpokenTranscriptMessage));
                  setNextCursor(res.meta.nextCursor);
                  setHasMoreMessages(res.meta.hasMore);
                }
              })
              .catch(() => undefined);
          }
        },
        onUnexpectedEof: () => {
          if (controller.signal.aborted || !isMountedRef.current) {
            return;
          }
          activeRequestIdRef.current = null;
          setEngineState('IDLE');
          setStreamNotice(
            '스트림 연결이 예기치 않게 종료되어 서버 상태에서 대화 이력을 복구했습니다.',
          );

          const recoverySessionId = activeStreamSessionIdRef.current;
          if (recoverySessionId) {
            void fetchAiSessionMessages(recoverySessionId, null, 30)
              .then((res) => {
                if (isMountedRef.current) {
                  setMessages(res.items.map(toSpokenTranscriptMessage));
                  setNextCursor(res.meta.nextCursor);
                  setHasMoreMessages(res.meta.hasMore);
                }
              })
              .catch(() => undefined);
          } else {
            void reloadSessions();
          }
        },
      };

      try {
        if (params.mode === 'VOICE' && params.audioBlob) {
          await streamAiVoice({
            requestId,
            sessionId: targetSessionId,
            audioBlob: params.audioBlob,
            useRag: true,
            signal: controller.signal,
            handlers,
          });
        } else {
          await streamAiChat({
            requestId,
            sessionId: targetSessionId,
            text: params.text ?? '',
            useRag: true,
            signal: controller.signal,
            handlers,
          });
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }
        activeRequestIdRef.current = null;
        stopAllAudio();

        const detail =
          err instanceof ApiError
            ? err.message
            : 'AI 응답 요청 중 네트워크 오류가 발생했습니다.';
        const traceId = err instanceof ApiError ? err.traceId : undefined;

        setMessages((prev) =>
          prev.map((m) =>
            m.requestId === requestId && m.role === 'assistant'
              ? {
                  ...m,
                  content: m.content || detail,
                  streamStatus: 'FAILED',
                  traceId,
                  isStreaming: false,
                  isCompleted: false,
                }
              : m,
          ),
        );
        setStreamNotice(traceId ? `${detail} (traceId: ${traceId})` : detail);
        setEngineState('IDLE');
      }
    },
    [
      activeSessionId,
      enqueueAudioChunk,
      reloadSessions,
      stopAllAudio,
      upsertSessionFromStart,
    ],
  );

  const sendFollowUpText = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) {
        return;
      }

      if (isGuest) {
        stopAllAudio();
        const { assistantMessage } = appendAiSampleTurn(trimmed);
        setEngineState('SPEAKING');
        browserSpeechCancelRef.current = speakBrowserSpeech({
          text: assistantMessage.content,
          speed: audioSettings.speechSpeed,
          voiceName: audioSettings.selectedVoice,
          onEnd: () => {
            if (isMountedRef.current) {
              setIsPlayingAudio(false);
              setEngineState('IDLE');
            }
          },
          onError: () => {
            if (isMountedRef.current) {
              setIsPlayingAudio(false);
              setEngineState('IDLE');
            }
          },
        }).cancel;
        setIsPlayingAudio(true);
        return;
      }

      await runOwnerStream({ mode: 'CHAT', text: trimmed });
    },
    [
      appendAiSampleTurn,
      audioSettings.selectedVoice,
      audioSettings.speechSpeed,
      isGuest,
      runOwnerStream,
      stopAllAudio,
    ],
  );

  const startListening = useCallback(async () => {
    if (audioSettings.isMicMuted) {
      return;
    }
    if (engineState === 'SPEAKING' || engineState === 'THINKING') {
      interruptSpeech();
    }
    setEngineState('LISTENING');
    await startRecording();
  }, [audioSettings.isMicMuted, engineState, interruptSpeech, startRecording]);

  const stopListeningAndSend = useCallback(() => {
    stopRecording(({ audioBlob, recognizedText }) => {
      const fallbackText = (recognizedText ?? '').trim();

      if (isGuest) {
        const promptText =
          fallbackText || '오늘 등록된 일정과 노트 요약을 확인해 줘.';
        const { assistantMessage } = appendAiSampleTurn(promptText);
        setEngineState('SPEAKING');
        browserSpeechCancelRef.current = speakBrowserSpeech({
          text: assistantMessage.content,
          speed: audioSettings.speechSpeed,
          voiceName: audioSettings.selectedVoice,
          onEnd: () => {
            if (isMountedRef.current) {
              setIsPlayingAudio(false);
              setEngineState('IDLE');
            }
          },
          onError: () => {
            if (isMountedRef.current) {
              setIsPlayingAudio(false);
              setEngineState('IDLE');
            }
          },
        }).cancel;
        setIsPlayingAudio(true);
        return;
      }

      if (audioBlob && audioBlob.size > 0) {
        void runOwnerStream({
          mode: 'VOICE',
          audioBlob,
          fallbackTranscript: fallbackText || undefined,
        });
        return;
      }

      if (fallbackText) {
        void runOwnerStream({
          mode: 'CHAT',
          text: fallbackText,
        });
        return;
      }

      setEngineState('IDLE');
    });
  }, [
    appendAiSampleTurn,
    audioSettings.selectedVoice,
    audioSettings.speechSpeed,
    isGuest,
    runOwnerStream,
    stopRecording,
  ]);

  const toggleMicMute = useCallback(() => {
    setAudioSettings((prev) => ({
      ...prev,
      isMicMuted: !prev.isMicMuted,
    }));
  }, []);

  const setSpeechSpeed = useCallback((speechSpeed: number) => {
    setAudioSettings((prev) => ({ ...prev, speechSpeed }));
    if (currentAudioElRef.current) {
      currentAudioElRef.current.playbackRate = speechSpeed;
    }
  }, []);

  const setSelectedVoice = useCallback((selectedVoice: string) => {
    setAudioSettings((prev) => ({ ...prev, selectedVoice }));
  }, []);

  const toggleAudioPlayback = useCallback(
    (_messageId?: string, textToSpeak?: string) => {
      if (isPlayingAudio) {
        stopAllAudio();
        setEngineState('IDLE');
        return;
      }

      const content =
        textToSpeak ??
        [...messages].reverse().find((m) => m.role === 'assistant')?.content ??
        '';
      if (!content) {
        return;
      }

      setIsPlayingAudio(true);
      setEngineState('SPEAKING');
      browserSpeechCancelRef.current = speakBrowserSpeech({
        text: content,
        speed: audioSettings.speechSpeed,
        voiceName: audioSettings.selectedVoice,
        onEnd: () => {
          if (isMountedRef.current) {
            setIsPlayingAudio(false);
            setEngineState('IDLE');
          }
        },
        onError: () => {
          if (isMountedRef.current) {
            setIsPlayingAudio(false);
            setEngineState('IDLE');
          }
        },
      }).cancel;
    },
    [
      audioSettings.selectedVoice,
      audioSettings.speechSpeed,
      isPlayingAudio,
      messages,
      stopAllAudio,
    ],
  );

  const handleSelectSession = useCallback(
    (sessionId: string) => {
      if (isGuest) {
        return;
      }
      streamAbortControllerRef.current?.abort();
      activeRequestIdRef.current = null;
      stopAllAudio();
      setEngineState('IDLE');
      setStreamNotice(null);
      setActiveSessionId(sessionId);
    },
    [isGuest, setActiveSessionId, stopAllAudio],
  );

  const handleCreateSession = useCallback(() => {
    if (isGuest) {
      return;
    }
    streamAbortControllerRef.current?.abort();
    activeRequestIdRef.current = null;
    stopAllAudio();
    setEngineState('IDLE');
    setStreamNotice(null);
    setMessages([]);
    setNextCursor(null);
    setHasMoreMessages(false);
    resetSessionDraft();
  }, [isGuest, resetSessionDraft, stopAllAudio]);

  const guestMappedMessages = useMemo<SpokenTranscriptMessage[]>(
    () =>
      guestAiMessages.map((msg) => ({
        id: msg.id,
        role: msg.role,
        content: msg.content,
        timestamp: msg.createdAt,
        streamStatus: 'COMPLETED',
        isCompleted: true,
      })),
    [guestAiMessages],
  );

  const guestSessions = useMemo(
    () => (isGuest ? [GUEST_VIRTUAL_SESSION] : sessions),
    [isGuest, sessions],
  );

  return {
    engineState,
    isProcessing: engineState === 'THINKING',
    processingElapsedMs,
    lastLatencyMs,
    sessions: guestSessions,
    activeSessionId: isGuest ? GUEST_VIRTUAL_SESSION.id : activeSessionId,
    setActiveSessionId,
    selectSession: handleSelectSession,
    messages: isGuest ? guestMappedMessages : messages,
    isLoadingSessions,
    isLoadingMessages,
    hasMoreMessages,
    loadOlderMessages,
    sessionError,
    streamNotice,
    clearStreamNotice,
    reloadSessions,
    markMessageSaved,
    audioSettings,
    isPlayingAudio,
    toggleMicMute,
    setSpeechSpeed,
    setSelectedVoice,
    toggleAudioPlayback,
    interruptSpeech,
    startListening,
    stopListeningAndSend,
    sendFollowUpText,
    clearMessages,
    createNewSession: handleCreateSession,
  };
}
