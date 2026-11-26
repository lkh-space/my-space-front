import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../shared/api/types';
import {
  fetchAiSessionMessages,
  fetchAiSessions,
  interruptAiRequest,
  MAX_VOICE_AUDIO_BYTES,
  saveAiMessageToMarkdown,
  searchAiDocuments,
  streamAiChat,
  streamAiVoice,
} from './aiClient';

function createSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('aiClient v2 API', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetchAiSessions는 offset 페이지네이션 파라미터로 세션 목록을 조회한다', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'sess-1',
              title: '첫 번째 세션',
              mode: 'CHAT',
              updatedAt: '2026-11-26T10:00:00Z',
            },
          ],
          meta: {
            currentPage: 2,
            limit: 10,
            totalCount: 15,
            totalPages: 2,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await fetchAiSessions(2, 10);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/ai/sessions?page=2&limit=10',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin' }),
    );
    expect(result.items).toHaveLength(1);
    expect(result.meta.totalPages).toBe(2);
  });

  it('fetchAiSessionMessages는 커서와 limit으로 메시지 이력을 조회한다', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'msg-1',
              requestId: 'req-1',
              role: 'ASSISTANT',
              content: '이전 답변',
              streamStatus: 'COMPLETED',
              createdAt: '2026-11-26T10:01:00Z',
            },
          ],
          meta: { nextCursor: 'cur-2', hasMore: true },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await fetchAiSessionMessages('sess-1', 'cur-1', 25);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/ai/sessions/sess-1/messages?limit=25&cursor=cur-1',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin' }),
    );
    expect(result.meta).toEqual({ nextCursor: 'cur-2', hasMore: true });
  });

  it('streamAiChat은 청크로 쪼개진 SSE 7종 이벤트를 순서대로 파싱한다', async () => {
    fetchMock.mockResolvedValueOnce(
      createSseResponse([
        'event: start\ndata: {"requestId":"req-1","sessionId":"sess-1","messageId":"msg-1"}\n\n',
        'event: token\ndata: {"token":"안녕"}\r\n\r\nevent: tok',
        'en\ndata: {"token":"하세요"}\n\n',
        'event: audio\ndata: {"chunk":"AQID","mimeType":"audio/mpeg"}\n\n',
        'event: done\ndata: {"messageId":"msg-1","totalTokens":2}\n\n',
      ]),
    );

    const onStart = vi.fn();
    const onToken = vi.fn();
    const onAudio = vi.fn();
    const onDone = vi.fn();
    const onUnexpectedEof = vi.fn();

    await streamAiChat({
      requestId: 'req-1',
      sessionId: null,
      text: '안녕',
      useRag: true,
      handlers: { onStart, onToken, onAudio, onDone, onUnexpectedEof },
    });

    const [, init] = fetchMock.mock.calls[0];
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/ai/chat/stream');
    expect(init?.credentials).toBe('same-origin');
    expect(JSON.parse(String(init?.body))).toEqual({
      requestId: 'req-1',
      sessionId: null,
      text: '안녕',
      useRag: true,
    });
    expect(onStart).toHaveBeenCalledWith({
      requestId: 'req-1',
      sessionId: 'sess-1',
      messageId: 'msg-1',
    });
    expect(onToken).toHaveBeenNthCalledWith(1, { token: '안녕' });
    expect(onToken).toHaveBeenNthCalledWith(2, { token: '하세요' });
    expect(onAudio).toHaveBeenCalledWith({
      chunk: 'AQID',
      mimeType: 'audio/mpeg',
    });
    expect(onDone).toHaveBeenCalledWith({ messageId: 'msg-1', totalTokens: 2 });
    expect(onUnexpectedEof).not.toHaveBeenCalled();
  });

  it('종료 이벤트 없이 EOF로 닫히면 onDone 대신 onUnexpectedEof를 호출한다', async () => {
    fetchMock.mockResolvedValueOnce(
      createSseResponse([
        'event: start\ndata: {"requestId":"req-2","sessionId":"sess-2","messageId":"msg-2"}\n\n',
        'event: token\ndata: {"token":"중간"}\n\n',
      ]),
    );

    const onDone = vi.fn();
    const onUnexpectedEof = vi.fn();

    await streamAiChat({
      requestId: 'req-2',
      sessionId: 'sess-2',
      text: '질문',
      handlers: { onDone, onUnexpectedEof },
    });

    expect(onDone).not.toHaveBeenCalled();
    expect(onUnexpectedEof).toHaveBeenCalledTimes(1);
  });

  it('streamAiVoice는 20MiB 초과 음성 업로드를 사전 차단한다', async () => {
    const oversizedBlob = new Blob([new Uint8Array(1)], { type: 'audio/webm' });
    Object.defineProperty(oversizedBlob, 'size', {
      value: MAX_VOICE_AUDIO_BYTES + 1,
    });

    await expect(
      streamAiVoice({
        requestId: 'req-3',
        audioBlob: oversizedBlob,
        handlers: {},
      }),
    ).rejects.toMatchObject({
      code: 'ERR_AUDIO_TOO_LARGE',
      statusCode: 413,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('streamAiVoice는 새 대화일 때 sessionId 필드를 생략하고 transcript 이벤트를 수신한다', async () => {
    fetchMock.mockResolvedValueOnce(
      createSseResponse([
        'event: start\ndata: {"requestId":"req-4","sessionId":"sess-4","messageId":"msg-4"}\n\n',
        'event: transcript\ndata: {"text":"음성 질문입니다"}\n\n',
        'event: interrupt\ndata: {"requestId":"req-4","reason":"USER_ABORT"}\n\n',
      ]),
    );

    const onTranscript = vi.fn();
    const onInterrupt = vi.fn();
    await streamAiVoice({
      requestId: 'req-4',
      sessionId: null,
      audioBlob: new Blob(['voice'], { type: 'audio/webm' }),
      useRag: false,
      handlers: { onTranscript, onInterrupt },
    });

    const [, init] = fetchMock.mock.calls[0];
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/ai/voice/stream');
    expect(init?.credentials).toBe('same-origin');
    const body = init?.body as FormData;
    expect(body.get('requestId')).toBe('req-4');
    expect(body.has('sessionId')).toBe(false);
    expect(body.get('useRag')).toBe('false');
    expect(onTranscript).toHaveBeenCalledWith({ text: '음성 질문입니다' });
    expect(onInterrupt).toHaveBeenCalledWith({
      requestId: 'req-4',
      reason: 'USER_ABORT',
    });
  });

  it('streamAiChat HTTP 오류 시 Problem JSON과 Retry-After를 ApiError로 변환한다', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          title: 'Too Many Requests',
          detail: '요청이 너무 많습니다.',
          code: 'ERR_RATE_LIMIT',
          traceId: 'trace-429',
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/problem+json',
            'Retry-After': '15',
          },
        },
      ),
    );

    let captured: unknown;
    try {
      await streamAiChat({
        requestId: 'req-err',
        sessionId: null,
        text: 'hello',
        handlers: {},
      });
    } catch (err) {
      captured = err;
    }

    expect(captured).toBeInstanceOf(ApiError);
    expect(captured).toMatchObject({
      statusCode: 429,
      code: 'ERR_RATE_LIMIT',
      traceId: 'trace-429',
      retryAfterSeconds: 15,
    });
  });

  it('interruptAiRequest, saveAiMessageToMarkdown, searchAiDocuments가 v2 계약을 준수한다', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ requestId: 'req-1', status: 'INTERRUPTED' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ documentId: 'doc-1', version: 1 }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                documentId: 'doc-1',
                title: '노트',
                snippet: '발췌',
                revision: 2,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const interruptRes = await interruptAiRequest('req-1');
    expect(interruptRes.status).toBe('INTERRUPTED');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/ai/chat/interrupt');

    const saveRes = await saveAiMessageToMarkdown(
      'msg-1',
      { title: 'AI 요약', folderId: null },
      'idem-fixed-key',
    );
    expect(saveRes).toEqual({ documentId: 'doc-1', version: 1 });
    expect(fetchMock.mock.calls[1][0]).toBe(
      '/api/v1/ai/messages/msg-1/save-to-markdown',
    );
    expect(fetchMock.mock.calls[1][1]?.headers).toMatchObject({
      'Idempotency-Key': 'idem-fixed-key',
    });

    const ragRes = await searchAiDocuments('검색어');
    expect(ragRes.items).toHaveLength(1);
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/ai/search');
  });

  it('HTTP 200 응답의 Content-Type이 text/event-stream이 아니면 SSE로 파싱하지 않고 오류를 반환한다', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(
      streamAiChat({
        requestId: 'req-bad-ct',
        sessionId: null,
        text: 'hello',
        handlers: {},
      }),
    ).rejects.toMatchObject({
      code: 'ERR_SSE_INVALID_CONTENT_TYPE',
      path: '/api/v1/ai/chat/stream',
    });
  });
});
