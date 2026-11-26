import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as aiClient from '../api/aiClient';
import { useAiStream } from './useAiStream';

describe('useAiStream v2 SSE 훅', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('세션 목록이 비어 있거나 조회 실패 시 가짜 로컬 세션을 생성하지 않고 오류를 노출한다', async () => {
    vi.spyOn(aiClient, 'fetchAiSessions').mockRejectedValueOnce(
      new Error('세션 서버 응답 실패'),
    );

    const { result } = renderHook(() => useAiStream({ isGuest: false }));

    await waitFor(() => {
      expect(result.current.sessionError).toBe(
        'AI 대화 세션 목록을 불러오지 못했습니다.',
      );
    });
    expect(result.current.sessions).toEqual([]);
    expect(result.current.activeSessionId).toBe('');
  });

  it('초기 세션 조회 후 커서 기반 메시지 이력을 불러오고 이전 대화를 추가 로드할 수 있다', async () => {
    vi.spyOn(aiClient, 'fetchAiSessions').mockResolvedValueOnce({
      items: [
        {
          id: 'sess-1',
          title: '아키텍처 논의',
          mode: 'CHAT',
          updatedAt: '2026-11-26T10:00:00Z',
        },
      ],
      meta: { currentPage: 1, limit: 20, totalCount: 1, totalPages: 1 },
    });

    const fetchMsgSpy = vi
      .spyOn(aiClient, 'fetchAiSessionMessages')
      .mockResolvedValueOnce({
        items: [
          {
            id: 'msg-2',
            requestId: 'req-2',
            role: 'ASSISTANT',
            content: '최근 응답',
            streamStatus: 'COMPLETED',
            createdAt: '2026-11-26T10:05:00Z',
          },
        ],
        meta: { nextCursor: 'cur-older', hasMore: true },
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'msg-1',
            requestId: 'req-1',
            role: 'USER',
            content: '이전 질문',
            streamStatus: 'COMPLETED',
            createdAt: '2026-11-26T10:00:00Z',
          },
        ],
        meta: { nextCursor: null, hasMore: false },
      });

    const { result } = renderHook(() => useAiStream({ isGuest: false }));

    await waitFor(() => {
      expect(result.current.activeSessionId).toBe('sess-1');
      expect(result.current.messages).toHaveLength(1);
    });
    expect(result.current.hasMoreMessages).toBe(true);

    await act(async () => {
      await result.current.loadOlderMessages();
    });

    expect(fetchMsgSpy).toHaveBeenLastCalledWith('sess-1', 'cur-older', 30);
    expect(result.current.messages.map((m) => m.content)).toEqual([
      '이전 질문',
      '최근 응답',
    ]);
    expect(result.current.hasMoreMessages).toBe(false);
  });

  it('sendFollowUpText는 SSE start/token/done 이벤트를 반영해 새 세션을 등록하고 응답을 완료한다', async () => {
    vi.spyOn(aiClient, 'fetchAiSessions').mockResolvedValueOnce({
      items: [],
      meta: { currentPage: 1, limit: 20, totalCount: 0, totalPages: 0 },
    });

    vi.spyOn(aiClient, 'streamAiChat').mockImplementationOnce(async ({ handlers, requestId }) => {
      handlers.onStart?.({
        requestId,
        sessionId: 'sess-new',
        messageId: 'msg-server-1',
      });
      handlers.onToken?.({ token: '안녕하세요, ' });
      handlers.onToken?.({ token: '도움이 되셨나요?' });
      handlers.onDone?.({ messageId: 'msg-server-1', totalTokens: 6 });
    });

    const { result } = renderHook(() => useAiStream({ isGuest: false }));

    await waitFor(() => {
      expect(result.current.isLoadingSessions).toBe(false);
    });

    await act(async () => {
      await result.current.sendFollowUpText('새 질문입니다');
    });

    expect(result.current.activeSessionId).toBe('sess-new');
    expect(result.current.sessions[0]?.id).toBe('sess-new');
    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[1]).toMatchObject({
      id: 'msg-server-1',
      content: '안녕하세요, 도움이 되셨나요?',
      streamStatus: 'COMPLETED',
      isCompleted: true,
      isStreaming: false,
    });
    expect(result.current.engineState).toBe('IDLE');
  });

  it('interruptSpeech는 활성 requestId로 중단 API를 호출하고 INTERRUPTED 상태로 전환한다', async () => {
    vi.spyOn(aiClient, 'fetchAiSessions').mockResolvedValueOnce({
      items: [
        {
          id: 'sess-1',
          title: '세션 1',
          mode: 'CHAT',
          updatedAt: '2026-11-26T10:00:00Z',
        },
      ],
      meta: { currentPage: 1, limit: 20, totalCount: 1, totalPages: 1 },
    });
    vi.spyOn(aiClient, 'fetchAiSessionMessages').mockResolvedValueOnce({
      items: [],
      meta: { nextCursor: null, hasMore: false },
    });

    let capturedRequestId = '';
    vi.spyOn(aiClient, 'streamAiChat').mockImplementationOnce(
      ({ requestId, handlers, signal }) =>
        new Promise((resolve) => {
          capturedRequestId = requestId;
          handlers.onStart?.({
            requestId,
            sessionId: 'sess-1',
            messageId: 'msg-live',
          });
          handlers.onToken?.({ token: '부분 생성...' });
          signal?.addEventListener('abort', () => resolve());
        }),
    );

    const interruptSpy = vi
      .spyOn(aiClient, 'interruptAiRequest')
      .mockImplementationOnce(async (reqId) => ({
        requestId: reqId,
        status: 'INTERRUPTED',
      }));

    const { result } = renderHook(() => useAiStream({ isGuest: false }));

    await waitFor(() => {
      expect(result.current.activeSessionId).toBe('sess-1');
    });

    act(() => {
      void result.current.sendFollowUpText('길게 답변해줘');
    });

    await waitFor(() => {
      expect(result.current.engineState).toBe('SPEAKING');
    });

    await act(async () => {
      result.current.interruptSpeech();
    });

    await waitFor(() => {
      expect(interruptSpy).toHaveBeenCalledWith(capturedRequestId);
      expect(result.current.engineState).toBe('IDLE');
    });

    const assistantMsg = result.current.messages.find(
      (m) => m.id === 'msg-live',
    );
    expect(assistantMsg?.streamStatus).toBe('INTERRUPTED');
    expect(assistantMsg?.isCompleted).toBe(false);
  });

  it('종료 이벤트 없는 EOF 발생 시 재추론하지 않고 세션 메시지를 다시 조회해 복구한다', async () => {
    vi.spyOn(aiClient, 'fetchAiSessions').mockResolvedValueOnce({
      items: [
        {
          id: 'sess-1',
          title: '세션 1',
          mode: 'CHAT',
          updatedAt: '2026-11-26T10:00:00Z',
        },
      ],
      meta: { currentPage: 1, limit: 20, totalCount: 1, totalPages: 1 },
    });

    const fetchMsgSpy = vi
      .spyOn(aiClient, 'fetchAiSessionMessages')
      .mockResolvedValueOnce({
        items: [],
        meta: { nextCursor: null, hasMore: false },
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'msg-recovered',
            requestId: 'req-eof',
            role: 'ASSISTANT',
            content: '서버에 저장된 최종 답변',
            streamStatus: 'COMPLETED',
            createdAt: '2026-11-26T10:06:00Z',
          },
        ],
        meta: { nextCursor: null, hasMore: false },
      });

    const chatSpy = vi
      .spyOn(aiClient, 'streamAiChat')
      .mockImplementationOnce(async ({ handlers, requestId }) => {
        handlers.onStart?.({
          requestId,
          sessionId: 'sess-1',
          messageId: 'msg-temp',
        });
        handlers.onToken?.({ token: '끊긴 토큰' });
        handlers.onUnexpectedEof?.();
      });

    const { result } = renderHook(() => useAiStream({ isGuest: false }));

    await waitFor(() => {
      expect(result.current.activeSessionId).toBe('sess-1');
    });

    await act(async () => {
      await result.current.sendFollowUpText('복구 테스트');
    });

    await waitFor(() => {
      expect(fetchMsgSpy).toHaveBeenCalledTimes(2);
      expect(result.current.messages[0]?.content).toBe(
        '서버에 저장된 최종 답변',
      );
    });
    expect(chatSpy).toHaveBeenCalledTimes(1);
    expect(result.current.streamNotice).toContain('대화 이력을 복구했습니다');
  });

  it('SSE error 이벤트 수신 시 traceId 안내와 함께 해당 세션 메시지를 서버에서 다시 조회한다', async () => {
    vi.spyOn(aiClient, 'fetchAiSessions').mockResolvedValueOnce({
      items: [
        {
          id: 'sess-err',
          title: '오류 복구 세션',
          mode: 'CHAT',
          updatedAt: '2026-11-26T10:00:00Z',
        },
      ],
      meta: { currentPage: 1, limit: 20, totalCount: 1, totalPages: 1 },
    });

    const fetchMsgSpy = vi
      .spyOn(aiClient, 'fetchAiSessionMessages')
      .mockResolvedValueOnce({
        items: [],
        meta: { nextCursor: null, hasMore: false },
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'msg-err-server',
            requestId: 'req-err-1',
            role: 'ASSISTANT',
            content: '서버 기록 오류 응답',
            streamStatus: 'FAILED',
            createdAt: '2026-11-26T10:07:00Z',
          },
        ],
        meta: { nextCursor: null, hasMore: false },
      });

    vi.spyOn(aiClient, 'streamAiChat').mockImplementationOnce(
      async ({ handlers, requestId }) => {
        handlers.onStart?.({
          requestId,
          sessionId: 'sess-err',
          messageId: 'msg-err-server',
        });
        handlers.onError?.({
          code: 'ERR_AI_UPSTREAM',
          detail: '모델 응답 시간 초과',
          requestId,
          traceId: 'trace-sse-99',
        });
      },
    );

    const { result } = renderHook(() => useAiStream({ isGuest: false }));

    await waitFor(() => {
      expect(result.current.activeSessionId).toBe('sess-err');
    });

    await act(async () => {
      await result.current.sendFollowUpText('오류 테스트');
    });

    await waitFor(() => {
      expect(fetchMsgSpy).toHaveBeenCalledTimes(2);
      expect(result.current.messages[0]?.streamStatus).toBe('FAILED');
      expect(result.current.messages[0]?.content).toBe('서버 기록 오류 응답');
    });
    expect(result.current.streamNotice).toContain('모델 응답 시간 초과');
    expect(result.current.streamNotice).toContain('trace-sse-99');
  });
});
