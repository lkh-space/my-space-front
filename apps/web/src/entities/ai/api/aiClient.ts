import {
  createIdempotencyKey,
  getJson,
  parseRetryAfterHeader,
  postJson,
} from '../../../shared/api/client';
import { emitHttpAuthEvent } from '../../../shared/api/authEvents';
import { ApiError } from '../../../shared/api/types';
import {
  AiSearchResponseDto,
  AiSseAudioEvent,
  AiSseDoneEvent,
  AiSseErrorEvent,
  AiSseInterruptEvent,
  AiSseStartEvent,
  AiSseTokenEvent,
  AiSseTranscriptEvent,
  ChatMessageDto,
  ChatMessagesResponseDto,
  ChatSessionDto,
  ChatSessionsResponseDto,
  InterruptResultDto,
  NeuralStreamSession,
  SaveMessageToMarkdownInput,
  SaveMessageToMarkdownResultDto,
  SpokenTranscriptMessage,
  StreamEventHandlers,
  TextChatStreamParams,
  VoiceChatStreamParams,
} from '../model/types';

const AI_BASE_PATH = '/api/v1/ai';

/** 백엔드 음성 업로드 제한(20 MiB) */
export const MAX_VOICE_AUDIO_BYTES = 20 * 1024 * 1024;

interface ProblemJsonShape {
  title?: string;
  detail?: string;
  code?: string;
  traceId?: string;
  path?: string;
  invalidParams?: Array<{ name: string; reason: string }>;
}

/**
 * ChatSessionDto를 UI용 NeuralStreamSession으로 변환한다.
 */
export function toNeuralStreamSession(dto: ChatSessionDto): NeuralStreamSession {
  return {
    id: dto.id,
    title: dto.title,
    mode: dto.mode,
    updatedAt: dto.updatedAt,
    status: 'ARCHIVED',
  };
}

/**
 * ChatMessageDto를 UI용 SpokenTranscriptMessage로 변환한다.
 */
export function toSpokenTranscriptMessage(
  dto: ChatMessageDto,
): SpokenTranscriptMessage {
  const roleMap: Record<ChatMessageDto['role'], SpokenTranscriptMessage['role']> = {
    USER: 'user',
    ASSISTANT: 'assistant',
    SYSTEM: 'system',
  };

  return {
    id: dto.id,
    requestId: dto.requestId,
    role: roleMap[dto.role] ?? 'assistant',
    content: dto.content,
    timestamp: dto.createdAt,
    streamStatus: dto.streamStatus,
    isStreaming:
      dto.streamStatus === 'GENERATING' || dto.streamStatus === 'STREAMING',
    isCompleted: dto.streamStatus === 'COMPLETED',
  };
}

/**
 * AI 대화 세션 목록을 조회한다. (GET /api/v1/ai/sessions)
 */
export async function fetchAiSessions(
  page = 1,
  limit = 20,
  signal?: AbortSignal,
): Promise<ChatSessionsResponseDto> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return getJson<ChatSessionsResponseDto>(
    `${AI_BASE_PATH}/sessions?${params.toString()}`,
    { signal },
  );
}

/**
 * 특정 AI 세션의 메시지 이력을 커서 기반으로 조회한다.
 * (GET /api/v1/ai/sessions/{sessionId}/messages)
 */
export async function fetchAiSessionMessages(
  sessionId: string,
  cursor?: string | null,
  limit = 30,
  signal?: AbortSignal,
): Promise<ChatMessagesResponseDto> {
  const params = new URLSearchParams({
    limit: String(limit),
  });
  if (cursor) {
    params.set('cursor', cursor);
  }
  return getJson<ChatMessagesResponseDto>(
    `${AI_BASE_PATH}/sessions/${encodeURIComponent(sessionId)}/messages?${params.toString()}`,
    { signal },
  );
}

async function createAiHttpError(
  response: Response,
  requestPath: string,
): Promise<ApiError> {
  let problem: ProblemJsonShape = {};
  try {
    const rawText = await response.text();
    if (rawText.trim()) {
      problem = JSON.parse(rawText) as ProblemJsonShape;
    }
  } catch {
    problem = {};
  }

  const retryAfterSeconds = parseRetryAfterHeader(
    response.headers.get('Retry-After'),
  );
  const code = problem.code ?? `HTTP_${response.status}`;
  const message =
    problem.detail ??
    problem.title ??
    `AI 요청 처리 중 오류가 발생했습니다. (${response.status})`;
  const path = problem.path ?? requestPath;

  if (response.status === 401) {
    emitHttpAuthEvent({
      type: 'unauthorized',
      statusCode: 401,
      code,
      message,
      path,
    });
  } else if (response.status === 403) {
    if (code === 'ERR_AUTH_ORIGIN_REJECTED') {
      emitHttpAuthEvent({
        type: 'origin_rejected',
        statusCode: 403,
        code,
        message,
        path,
      });
    } else {
      emitHttpAuthEvent({
        type: 'forbidden',
        statusCode: 403,
        code,
        message,
        path,
      });
    }
  }

  return new ApiError({
    status: response.status,
    code,
    message,
    traceId: problem.traceId,
    path,
    invalidParams: problem.invalidParams,
    retryAfterSeconds,
  });
}

function dispatchSseEvent(
  eventName: string,
  rawData: string,
  handlers: StreamEventHandlers,
): { isTerminal: boolean } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    handlers.onError?.({
      code: 'ERR_SSE_PARSE',
      detail: 'AI 스트림 응답 데이터를 파싱하지 못했습니다.',
    });
    return { isTerminal: true };
  }

  switch (eventName) {
    case 'start':
      handlers.onStart?.(parsed as AiSseStartEvent);
      return { isTerminal: false };
    case 'transcript':
      handlers.onTranscript?.(parsed as AiSseTranscriptEvent);
      return { isTerminal: false };
    case 'token':
      handlers.onToken?.(parsed as AiSseTokenEvent);
      return { isTerminal: false };
    case 'audio':
      handlers.onAudio?.(parsed as AiSseAudioEvent);
      return { isTerminal: false };
    case 'done':
      handlers.onDone?.(parsed as AiSseDoneEvent);
      return { isTerminal: true };
    case 'interrupt':
      handlers.onInterrupt?.(parsed as AiSseInterruptEvent);
      return { isTerminal: true };
    case 'error':
      handlers.onError?.(parsed as AiSseErrorEvent);
      return { isTerminal: true };
    default:
      return { isTerminal: false };
  }
}

function parseSseBlock(block: string): { eventName: string; data: string } | null {
  const trimmed = block.trim();
  if (!trimmed) {
    return null;
  }

  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of trimmed.split('\n')) {
    if (!line || line.startsWith(':')) {
      continue;
    }
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  return { eventName, data: dataLines.join('\n') };
}

async function consumeAiSseStream(
  response: Response,
  handlers: StreamEventHandlers,
  signal?: AbortSignal,
): Promise<void> {
  if (!response.body) {
    throw new Error('SSE 스트림 응답 본문이 비어 있습니다.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let hasTerminalEvent = false;

  const processAvailableBlocks = () => {
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() ?? '';

    for (const block of blocks) {
      const parsed = parseSseBlock(block);
      if (!parsed) {
        continue;
      }
      const { isTerminal } = dispatchSseEvent(
        parsed.eventName,
        parsed.data,
        handlers,
      );
      if (isTerminal) {
        hasTerminalEvent = true;
      }
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        buffer = `${buffer}${decoder.decode()}`.replace(/\r\n/g, '\n');
        processAvailableBlocks();
        const trailing = parseSseBlock(buffer);
        if (trailing) {
          const { isTerminal } = dispatchSseEvent(
            trailing.eventName,
            trailing.data,
            handlers,
          );
          if (isTerminal) {
            hasTerminalEvent = true;
          }
        }
        break;
      }

      buffer = `${buffer}${decoder.decode(value, { stream: true })}`.replace(
        /\r\n/g,
        '\n',
      );
      processAvailableBlocks();
    }

    if (!hasTerminalEvent && !signal?.aborted) {
      handlers.onUnexpectedEof?.();
    }
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return;
    }
    if (!hasTerminalEvent) {
      handlers.onUnexpectedEof?.();
      return;
    }
    throw err;
  } finally {
    reader.releaseLock();
  }
}

async function assertSseResponse(
  response: Response,
  requestPath: string,
): Promise<void> {
  if (!response.ok) {
    throw await createAiHttpError(response, requestPath);
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('text/event-stream')) {
    throw new ApiError({
      status: response.status,
      code: 'ERR_SSE_INVALID_CONTENT_TYPE',
      message: 'AI 스트림 응답 형식이 올바르지 않습니다.',
      path: requestPath,
    });
  }
}

/**
 * 텍스트 질의를 전송하고 SSE 7종 이벤트로 응답을 수신한다.
 * (POST /api/v1/ai/chat/stream)
 */
export async function streamAiChat(
  params: TextChatStreamParams,
): Promise<void> {
  const requestPath = `${AI_BASE_PATH}/chat/stream`;
  const response = await fetch(requestPath, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({
      requestId: params.requestId,
      sessionId: params.sessionId,
      text: params.text,
      useRag: params.useRag ?? true,
    }),
    signal: params.signal,
  });

  await assertSseResponse(response, requestPath);
  await consumeAiSseStream(response, params.handlers, params.signal);
}

/**
 * 음성 오디오를 업로드하고 STT + SSE 7종 이벤트로 응답을 수신한다.
 * (POST /api/v1/ai/voice/stream, multipart/form-data)
 */
export async function streamAiVoice(
  params: VoiceChatStreamParams,
): Promise<void> {
  if (params.audioBlob.size > MAX_VOICE_AUDIO_BYTES) {
    throw new ApiError({
      status: 413,
      code: 'ERR_AUDIO_TOO_LARGE',
      message: '음성 파일은 최대 20MB까지 업로드할 수 있습니다.',
    });
  }

  const formData = new FormData();
  formData.append('requestId', params.requestId);
  if (params.sessionId) {
    formData.append('sessionId', params.sessionId);
  }
  formData.append('audio', params.audioBlob, 'voice-input.webm');
  formData.append('useRag', String(params.useRag ?? true));

  const requestPath = `${AI_BASE_PATH}/voice/stream`;
  const response = await fetch(requestPath, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'text/event-stream',
    },
    body: formData,
    signal: params.signal,
  });

  await assertSseResponse(response, requestPath);
  await consumeAiSseStream(response, params.handlers, params.signal);
}

/**
 * 진행 중인 AI 요청의 생성 및 TTS 스트림을 중단한다.
 * (POST /api/v1/ai/chat/interrupt)
 */
export async function interruptAiRequest(
  requestId: string,
): Promise<InterruptResultDto> {
  return postJson<InterruptResultDto>(`${AI_BASE_PATH}/chat/interrupt`, {
    requestId,
  });
}

/**
 * 완료된 어시스턴트 응답 메시지를 마크다운 문서로 저장한다.
 * (POST /api/v1/ai/messages/{messageId}/save-to-markdown)
 */
export async function saveAiMessageToMarkdown(
  messageId: string,
  input: SaveMessageToMarkdownInput,
  idempotencyKey = createIdempotencyKey(),
): Promise<SaveMessageToMarkdownResultDto> {
  return postJson<SaveMessageToMarkdownResultDto>(
    `${AI_BASE_PATH}/messages/${encodeURIComponent(messageId)}/save-to-markdown`,
    {
      title: input.title,
      folderId: input.folderId ?? null,
    },
    {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    },
  );
}

/**
 * 내 마크다운 문서 벡터 RAG 시맨틱 검색을 수행한다.
 * (POST /api/v1/ai/search)
 */
export async function searchAiDocuments(
  query: string,
): Promise<AiSearchResponseDto> {
  return postJson<AiSearchResponseDto>(`${AI_BASE_PATH}/search`, {
    query,
  });
}
