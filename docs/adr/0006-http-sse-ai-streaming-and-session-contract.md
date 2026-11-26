---
status: proposed
date: 2026-11-26
decision-makers: [Keunhyeok Lim, AI Assistant]
---

# 0006. HTTP SSE 기반 AI 스트리밍 및 세션/메시지 v2 API 계약 전환

## 컨텍스트 및 문제 정의 (Context and Problem Statement)

기존 [ADR-0005](0005-websocket-realtime-voice-assistant.md)에서는 양방향 실시간 음성 비서를 위해 WebSocket(`/api/v1/ai/voice/ws`) 기반 스트리밍 전환을 제안하였다. 그러나 실제 백엔드 v2 서비스 및 OpenAPI 계약이 확정되면서 다음과 같은 사실과 요구사항이 명확해졌다.

1. 백엔드 AI 서비스는 WebSocket 엔드포인트를 제공하지 않고, 단일 **HTTP `text/event-stream` (SSE)** 엔드포인트(`POST /api/v1/ai/chat/stream`, `POST /api/v1/ai/voice/stream`)로 통합되었다.
2. 클라이언트가 `requestId`(UUID)와 `sessionId | null`을 직접 전송하고, 서버가 세션 생성 및 `start` → (`transcript` / `token` / `audio`) → (`done` | `interrupt` | `error`) 7종 이벤트 계약으로 응답한다.
3. 세션 생성 전용 `POST /api/v1/ai/sessions` 및 로컬 가짜 세션 폴백을 제거하고, `GET /api/v1/ai/sessions` 및 커서 기반 `GET /api/v1/ai/sessions/{sessionId}/messages`를 단일 진실 공급원으로 사용해야 한다.
4. 중단 요청(`POST /api/v1/ai/chat/interrupt`)은 세션 ID가 아닌 진행 중인 `{ requestId }` 기준으로 처리되며, 마크다운 노트 저장(`POST /api/v1/ai/messages/{messageId}/save-to-markdown`)은 `COMPLETED` 상태의 어시스턴트 메시지에 대해서만 `Idempotency-Key`와 함께 허용된다.
5. 스트림이 종료 이벤트(`done` / `interrupt` / `error`) 없이 EOF로 끊길 때 자동 재추론하거나 정상 완료로 간주하면 중복 과금·중복 메시지 및 상태 오염이 발생하므로, 세션/메시지 재조회를 통한 상태 복구 규칙이 필요하다.

## 고려한 대안 (Considered Options)

* **대안 A**: HTTP SSE(`fetch` + `ReadableStream`) + REST API 계약으로 전면 전환하고 레거시 WebSocket 클라이언트 제거
* **대안 B**: WebSocket 클라이언트와 폴백 코드를 보존하면서 내부적으로 HTTP SSE와 어댑터 패턴으로 병행 유지

## 결정 (Decision Outcome)

선택한 대안: **대안 A (`HTTP SSE + REST v2` 단일 계약으로 전환 및 WebSocket 레거시 제거)**

### 구체적 결정 사항

1. **레거시 WebSocket 모듈 제거**: `aiWebSocket.ts` 및 `aiWebSocket.spec.ts`를 삭제하고 [ADR-0005](0005-websocket-realtime-voice-assistant.md)의 상태를 `superseded by ADR-0006`으로 전환한다.
2. **HTTP SSE 7종 이벤트 계약 준수**:
   * 텍스트 질의(`POST /api/v1/ai/chat/stream`)와 음성 질의(`POST /api/v1/ai/voice/stream`, multipart `FormData`, 최대 20 MiB)는 공통 SSE 파서를 통해 `start`, `transcript`, `token`, `audio`, `done`, `interrupt`, `error` 7종 이벤트만 처리한다.
   * SSE가 종료 이벤트(`done` | `interrupt` | `error`) 없이 예기치 않게 종료(EOF)되면 `onDone`으로 간주하거나 자동 재시도하지 않고, `onUnexpectedEof`를 통해 세션 메시지 목록(`GET /api/v1/ai/sessions/{sessionId}/messages`) 또는 세션 목록(`GET /api/v1/ai/sessions`)을 재조회하여 서버 상태를 복구한다.
3. **세션 및 메시지 단일 진실 공급원화**:
   * 초기 세션이 없거나 오류가 발생한 경우 임의의 가짜 로컬 세션(`session-*`)을 생성하지 않는다. OWNER 사용자는 `sessions: []`, `activeSessionId: ''` 초안(새 대화) 상태로 유지하며, 첫 `start` 이벤트에서 서버가 부여한 `sessionId`를 수신한다.
   * 메시지 목록은 커서 기반(`cursor`, `limit`) 페이지네이션으로 이전 대화를 점진적으로 불러온다.
4. **중단 및 노트 저장 계약 정합화**:
   * 중단은 활성 `requestId`를 대상으로 `POST /api/v1/ai/chat/interrupt`를 호출하며, 서버가 이미 `COMPLETED`를 반환한 경쟁 상태에서는 로컬 상태를 강제로 `INTERRUPTED`로 덮어쓰지 않는다.
   * `save-to-markdown`은 `streamStatus === 'COMPLETED'`인 어시스턴트 메시지에만 노출·허용하며, 재시도 시 동일 `Idempotency-Key`를 유지하여 멱등성을 보장한다.
5. **로컬 PTT 캡처 유지**: 브라우저 마이크 녹음(`MediaRecorder`, `audio/webm`)과 보조 Web Speech API 인식은 `useMediaRecorderPtt`에서 그대로 유지하여 HTTP multipart 음성 업로드의 입력 소스로 사용한다.

### 결과 (Consequences)

* **긍정적 효과**:
  * 백엔드 OpenAPI/SSE 계약과 1:1로 일치하여 미구현 WebSocket 경로 연결 시도 및 가짜 세션 ID로 인한 404/상태 불일치 오류가 제거된다.
  * 예기치 않은 스트림 단절 시 재추론 없이 서버의 `streamStatus`를 복구하므로 멱등성과 정합성이 향상된다.
  * SSE 단일 파이프라인으로 텍스트/음성 스트리밍, 인증 이벤트(`401`/`403`), Problem JSON 에러(`traceId` 포함)를 일관되게 처리할 수 있다.
* **트레이드오프**:
  * 서버 push 기반 실시간 양방향 오디오 스트리밍은 포기하고 턴(PTT/질의) 단위 HTTP 요청 + 서버 청크 SSE 응답 모델에 맞춘다. 향후 진짜 full-duplex WebSocket/WebRTC가 백엔드에 도입되면 새 ADR로 확장해야 한다.
