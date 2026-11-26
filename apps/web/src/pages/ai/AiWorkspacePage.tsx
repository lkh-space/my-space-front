import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useInRouterContext, useSearchParams } from 'react-router-dom';
import './ai-workspace-page.css';
import { useOptionalCurrentUser } from '../../entities/auth';
import { useAiStream } from '../../entities/ai';
import { createDocument } from '../../entities/markdown';
import { useGuestSandbox } from '../../entities/sandbox';
import { Button, InlineCallout, useOptionalToast } from '../../shared/ui';
import { addRecentTask } from '../../shared/utils/storage';
import {
  JarvisHoloCore,
  VoiceVisualizer,
  TacticalAudioBar,
  PttInputBar,
  SpokenMessageCard,
  FollowUpInputBar,
  NeuralStreamList,
} from '../../features/ai';

const GUEST_TOAST_MESSAGE = '체험 데이터가 임시 반영되었습니다. (서버 미저장)';

interface AiWorkspacePageContentProps {
  sessionIdFromUrl?: string | null;
  onSyncSessionQuery?: (sessionId: string) => void;
}

const AiWorkspacePageContent: React.FC<AiWorkspacePageContentProps> = ({
  sessionIdFromUrl = null,
  onSyncSessionQuery,
}) => {
  const auth = useOptionalCurrentUser();
  const isGuest = Boolean(auth?.isGuest && !auth?.isOwner);
  const sessionGeneration = auth?.sessionGeneration ?? 0;
  const registerSessionCleanup = auth?.registerSessionCleanup;
  const sessionGenRef = useRef(sessionGeneration);
  sessionGenRef.current = sessionGeneration;
  const sandbox = useGuestSandbox();
  const { createNote: sandboxCreateNote } = sandbox;
  const toast = useOptionalToast();
  const [actionFeedback, setActionFeedback] = useState<{
    variant: 'success' | 'danger';
    title: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    return registerSessionCleanup?.(() => {
      setActionFeedback(null);
    });
  }, [registerSessionCleanup]);

  const {
    engineState,
    isProcessing,
    processingElapsedMs,
    lastLatencyMs,
    sessions,
    activeSessionId,
    selectSession,
    messages,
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
    createNewSession,
  } = useAiStream({
    isGuest,
    initialSessionId: sessionIdFromUrl,
    sessionGeneration,
    registerSessionCleanup,
  });

  useEffect(() => {
    if (!isGuest && activeSessionId && onSyncSessionQuery && !sessionIdFromUrl) {
      onSyncSessionQuery(activeSessionId);
    }
  }, [activeSessionId, isGuest, onSyncSessionQuery, sessionIdFromUrl]);

  const handleSelectSession = useCallback(
    (sessionId: string) => {
      selectSession(sessionId);
      onSyncSessionQuery?.(sessionId);
    },
    [onSyncSessionQuery, selectSession],
  );

  const handleCreateNewSession = useCallback(async () => {
    const newId = await createNewSession();
    if (!isGuest && newId) {
      onSyncSessionQuery?.(newId);
    }
  }, [createNewSession, isGuest, onSyncSessionQuery]);

  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const isSpaceKeyDownRef = useRef<boolean>(false);

  // 메시지 업데이트 시 자동 스크롤
  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight;
    }
  }, [messages]);

  // 전역 단축키 (Space PTT & Alt+M)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 인풋 필드나 텍스트에어리어에 포커스가 있을 때는 단축키 무시
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      // Alt+M : 마이크 음소거 토글
      if (e.altKey && (e.key === 'm' || e.key === 'M' || e.code === 'KeyM')) {
        e.preventDefault();
        toggleMicMute();
        return;
      }

      if (isInput) return;

      // Spacebar (Push-to-Talk)
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();

        // 키를 꾹 누르고 있을 때 발생하는 브라우저 키 반복(repeat) 무시
        if (e.repeat) return;

        if (engineState === 'SPEAKING') {
          interruptSpeech();
          return;
        }

        if (!isSpaceKeyDownRef.current && (engineState === 'IDLE' || engineState === 'LISTENING')) {
          isSpaceKeyDownRef.current = true;
          startListening();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (isInput) return;

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (isSpaceKeyDownRef.current) {
          isSpaceKeyDownRef.current = false;
          stopListeningAndSend();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    engineState,
    interruptSpeech,
    startListening,
    stopListeningAndSend,
    toggleMicMute,
  ]);

  const handleSaveToMarkdown = useCallback(
    async (content: string) => {
      const title = `AI 어시스턴트 노트 - ${new Date().toLocaleDateString()}`;
      if (isGuest) {
        sandboxCreateNote({
          title,
          content,
          tags: ['ai-assistant', '체험'],
        });
        toast?.showToast({
          variant: 'info',
          message: GUEST_TOAST_MESSAGE,
        });
        return;
      }

      const capturedGen = sessionGenRef.current;
      try {
        setActionFeedback(null);
        await createDocument({
          folderId: null,
          title,
          body: content,
          tags: ['ai-assistant', 'ai-note'],
          assetIds: [],
        });
        if (sessionGenRef.current !== capturedGen) return;
        addRecentTask(
          {
            title: `${title}.md`,
            type: 'markdown',
            status: 'COMPLETED',
            detail: 'AI 어시스턴트 대화 마크다운 저장 완료',
          },
          { memoryOnly: isGuest },
        );
        const successMsg = '마크다운 문서 스튜디오에 성공적으로 저장되었습니다.';
        toast?.showToast({
          variant: 'success',
          message: successMsg,
        });
        setActionFeedback({
          variant: 'success',
          title: '노트 저장 완료',
          message: successMsg,
        });
      } catch (err) {
        if (sessionGenRef.current !== capturedGen) return;
        const msg =
          err instanceof Error
            ? err.message
            : '마크다운 노트 저장에 실패했습니다.';
        toast?.showToast({
          variant: 'danger',
          message: msg,
        });
        setActionFeedback({
          variant: 'danger',
          title: '노트 저장 실패',
          message: msg,
        });
      }
    },
    [isGuest, sandboxCreateNote, toast],
  );

  return (
    <div
      className="ai-workspace-container"
      aria-label="my-space AI 어시스턴트 워크스페이스"
    >
      <div className="ai-workspace-grid">
        {/* ======================================================== */}
        {/* 1. LEFT SIDEBAR: 대화 이력 세션 목록                      */}
        {/* ======================================================== */}
        <aside className="ai-sessions-col" aria-label="대화 이력">
          <NeuralStreamList
            sessions={sessions}
            activeSessionId={activeSessionId}
            onSelectSession={handleSelectSession}
            onNewSession={() => void handleCreateNewSession()}
          />
        </aside>

        {/* ======================================================== */}
        {/* 2. CENTER COLUMN: Assistant Core & Voice Stage           */}
        {/* ======================================================== */}
        <section
          className="ai-neural-stage-col"
          aria-label="AI 어시스턴트 제어 및 음성 스테이지"
        >
          {/* Stage Header */}
          <header className="stage-header-bar">
            <div className="stage-persona-pill">
              <span className="persona-active-lamp" />
              <span>AI 어시스턴트</span>
            </div>

            <div className="stage-telemetry-strip">
              <span className="telemetry-online-tag">
                <span className="tag-dot" />
                {isGuest ? '체험 모의 응답 대기' : '실시간 스트림 연결됨'}
              </span>
              {lastLatencyMs !== null && (
                <>
                  <span>/</span>
                  <span className="telemetry-api-latency">
                    첫 응답:{' '}
                    <strong className="text-tertiary">
                      {lastLatencyMs < 1000
                        ? `${lastLatencyMs}ms`
                        : `${(lastLatencyMs / 1000).toFixed(2)}s`}
                    </strong>
                  </span>
                </>
              )}
              <span>/</span>
              <span className="telemetry-tag-synth">홈랩 컨텍스트 연동</span>
            </div>
          </header>

          {isGuest && (
            <InlineCallout
              variant="info"
              title="방문자 체험 AI 모의 어시스턴트"
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    sandbox.resetAiMessages();
                    toast?.showToast({
                      variant: 'info',
                      message: '체험 AI 대화를 초기 안내로 복원했습니다.',
                    });
                  }}
                >
                  체험 대화 초기화
                </Button>
              }
            >
              체험 모드에서는 실제 외부 LLM 및 개인 데이터 RAG 호출 없이 사전 정의된 모의 응답을 제공합니다.
            </InlineCallout>
          )}

          {/* Central Assistant Status Core */}
          <JarvisHoloCore engineState={engineState} />

          {/* Bottom Audio Controls & PTT Input */}
          <div className="stage-bottom-controls-wrap">
            <VoiceVisualizer
              engineState={engineState}
              audioSettings={audioSettings}
            />

            <TacticalAudioBar
              audioSettings={audioSettings}
              isSpeaking={engineState === 'SPEAKING'}
              onToggleMicMute={toggleMicMute}
              onInterruptSpeech={interruptSpeech}
              onSpeedChange={setSpeechSpeed}
              onVoiceChange={setSelectedVoice}
            />

            <PttInputBar
              engineState={engineState}
              onStartListening={startListening}
              onStopListeningAndSend={stopListeningAndSend}
              onSendQuery={sendFollowUpText}
            />
          </div>
        </section>

        {/* ======================================================== */}
        {/* 3. RIGHT COLUMN: Conversation Transcript                 */}
        {/* ======================================================== */}
        <section
          className="ai-transcript-col"
          aria-label="실시간 AI 대화 및 응답 기록"
        >
          {/* Header */}
          <header className="transcript-header-bar">
            <div className="transcript-header-left">
              <span className="online-glow-lamp" />
              <h2 className="transcript-header-title">대화 기록</h2>
              <span className="model-badge-tag">
                {isGuest ? '체험 모드' : 'RAG · 음성'}
              </span>
            </div>

            <div className="transcript-header-actions">
              <button
                type="button"
                className="header-icon-btn"
                onClick={() => void handleCreateNewSession()}
                title="새 대화 시작"
                aria-label="새 대화 시작"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
              </button>
              <button
                type="button"
                className="header-icon-btn"
                onClick={clearMessages}
                title="대화 지우기"
                aria-label="대화 지우기"
              >
                <span className="material-symbols-outlined text-[16px]">
                  delete_sweep
                </span>
              </button>
              <button
                type="button"
                className="header-icon-btn"
                title="더보기 옵션"
                aria-label="더보기 옵션"
              >
                <span className="material-symbols-outlined text-[16px]">
                  more_horiz
                </span>
              </button>
            </div>
          </header>

          {actionFeedback && (
            <div className="px-4 pt-3">
              <InlineCallout
                variant={actionFeedback.variant}
                title={actionFeedback.title}
                action={
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setActionFeedback(null)}
                  >
                    닫기
                  </Button>
                }
              >
                {actionFeedback.message}
              </InlineCallout>
            </div>
          )}

          {/* Active Streaming Indeterminate Progress Bar */}
          {isProcessing && (
            <div
              className="stream-progress-strip"
              role="progressbar"
              aria-label="AI 어시스턴트 응답 생성 중"
            >
              <div className="stream-progress-bar-glow" />
              <div className="stream-progress-meta">
                <span className="stream-progress-lamp" />
                <span className="stream-progress-text">
                  AI 어시스턴트 응답 생성 중 ({(processingElapsedMs / 1000).toFixed(1)}s)
                </span>
              </div>
            </div>
          )}

          {/* Scrollable Transcript Area */}
          <div className="transcript-scroll-area" ref={scrollAreaRef}>
            {messages.map((message) => (
              <SpokenMessageCard
                key={message.id}
                message={message}
                isPlayingAudio={isPlayingAudio}
                onTogglePlayAudio={toggleAudioPlayback}
                onSaveToMarkdown={handleSaveToMarkdown}
                onRetry={sendFollowUpText}
              />
            ))}
          </div>

          {/* Follow-up Query Input Bar */}
          <FollowUpInputBar
            onSend={sendFollowUpText}
            disabled={engineState === 'THINKING'}
          />
        </section>
      </div>
    </div>
  );
};

const AiWorkspacePageWithRouter: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const sessionIdFromUrl = searchParams.get('session');

  const handleSyncSessionQuery = useCallback(
    (sessionId: string) => {
      if (!sessionId || searchParams.get('session') === sessionId) {
        return;
      }
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('session', sessionId);
          return next;
        },
        { replace: true },
      );
    },
    [searchParams, setSearchParams],
  );

  return (
    <AiWorkspacePageContent
      sessionIdFromUrl={sessionIdFromUrl}
      onSyncSessionQuery={handleSyncSessionQuery}
    />
  );
};

export const AiWorkspacePage: React.FC = () => {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <AiWorkspacePageWithRouter />;
  }
  return <AiWorkspacePageContent />;
};

export default AiWorkspacePage;
