export type AiEngineState = 'IDLE' | 'LISTENING' | 'THINKING' | 'SPEAKING';

export type AiChatMode = 'CHAT' | 'VOICE' | 'RAG';

export type AiStreamStatus =
  | 'GENERATING'
  | 'STREAMING'
  | 'COMPLETED'
  | 'INTERRUPTED'
  | 'FAILED';

export type AiChatRole = 'USER' | 'ASSISTANT' | 'SYSTEM';

export interface ChatSessionDto {
  id: string;
  title: string;
  mode: AiChatMode;
  updatedAt: string;
}

export interface OffsetMetaDto {
  currentPage: number;
  limit: number;
  totalCount: number;
  totalPages: number;
}

export interface ChatSessionsResponseDto {
  items: ChatSessionDto[];
  meta: OffsetMetaDto;
}

export interface ChatMessageDto {
  id: string;
  requestId: string;
  role: AiChatRole;
  content: string;
  streamStatus: AiStreamStatus;
  createdAt: string;
}

export interface CursorMetaDto {
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ChatMessagesResponseDto {
  items: ChatMessageDto[];
  meta: CursorMetaDto;
}

export interface NeuralStreamSession {
  id: string;
  title: string;
  mode?: AiChatMode;
  createdAt?: string;
  updatedAt: string;
  status: 'LIVE' | 'ARCHIVED';
  previewText?: string;
}

export interface DocumentContext {
  id: string;
  filename: string;
  type?: string;
  documentId?: string;
  title?: string;
  snippet?: string;
  revision?: number;
  relevanceScore?: number;
}

export interface BenchmarkMetrics {
  workerName?: string;
  opfsStream?: string;
  remoteSse?: string;
  firstTokenMs?: number;
  totalTokens?: number;
  modelName?: string;
  ragLatencyMs?: number;
}

export interface SpokenTranscriptMessage {
  id: string;
  requestId?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  streamStatus?: AiStreamStatus;
  traceId?: string;
  latencyMs?: number;
  totalDurationMs?: number;
  audioUrl?: string;
  audioDuration?: string;
  currentTime?: string;
  isStreaming?: boolean;
  isCompleted?: boolean;
  contexts?: DocumentContext[];
  benchmarkDelta?: BenchmarkMetrics;
  benchmark?: BenchmarkMetrics;
}

export interface AudioSettings {
  isMicMuted: boolean;
  speechSpeed: number;
  selectedVoice: string;
  volumeDb: number;
  pitchHz: number;
  synthBufferMs: number;
}

export interface AiSseStartEvent {
  requestId: string;
  sessionId: string;
  messageId: string;
}

export interface AiSseTranscriptEvent {
  text: string;
}

export interface AiSseTokenEvent {
  token: string;
}

export interface AiSseAudioEvent {
  chunk: string;
  mimeType: string;
}

export interface AiSseDoneEvent {
  messageId: string;
  totalTokens?: number;
}

export interface AiSseInterruptEvent {
  requestId: string;
  reason?: string;
}

export interface AiSseErrorEvent {
  code: string;
  detail: string;
  requestId?: string;
  traceId?: string;
}

export interface StreamEventHandlers {
  onStart?: (event: AiSseStartEvent) => void;
  onTranscript?: (event: AiSseTranscriptEvent) => void;
  onToken?: (event: AiSseTokenEvent) => void;
  onAudio?: (event: AiSseAudioEvent) => void;
  onDone?: (event: AiSseDoneEvent) => void;
  onInterrupt?: (event: AiSseInterruptEvent) => void;
  onError?: (error: AiSseErrorEvent) => void;
  onUnexpectedEof?: () => void;
}

export interface TextChatStreamParams {
  requestId: string;
  sessionId: string | null;
  text: string;
  useRag?: boolean;
  signal?: AbortSignal;
  handlers: StreamEventHandlers;
}

export interface VoiceChatStreamParams {
  requestId: string;
  sessionId?: string | null;
  audioBlob: Blob;
  useRag?: boolean;
  signal?: AbortSignal;
  handlers: StreamEventHandlers;
}

export interface InterruptResultDto {
  requestId: string;
  status: 'COMPLETED' | 'INTERRUPTED' | 'FAILED';
}

export interface SaveMessageToMarkdownInput {
  title: string;
  folderId?: string | null;
}

export interface SaveMessageToMarkdownResultDto {
  documentId: string;
  version: number;
}

export interface AiSearchHitItem {
  documentId: string;
  title: string;
  snippet: string;
  revision: number;
}

export interface AiSearchResponseDto {
  items: AiSearchHitItem[];
}
