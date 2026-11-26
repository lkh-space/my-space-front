---
status: review
owner: Keunhyeok Lim
last-updated: 2026-11-26
---

# AI 워크스페이스 v2 사양서 (AI Workspace v2 Specification)

## 1. 개요 (Summary)

`공간 › AI 워크스페이스 (/spaces/ai)`는 텍스트 질의, Push-to-Talk(PTT) 음성 입력, 내 마크다운 노트 RAG 컨텍스트 결합, 실시간 음성 청크 출력 및 완료된 AI 답변의 마크다운 노트 저장을 지원하는 통합 AI 어시스턴트 화면입니다.

아키텍처 결정은 [ADR-0006](../adr/0006-http-sse-ai-streaming-and-session-contract.md)을 따르며, UI 스타일은 [`DESIGN.md`](../../DESIGN.md)(Clean Light Mode), 백엔드 계약은 [`backend-v2-integration.md §6`](../../backend-v2-integration.md)을 준수합니다.

---

## 2. 목표 및 제외 대상 (Goals / Non-goals)

### 목표 (Goals)
* **HTTP SSE 7종 이벤트 기반 텍스트·음성 스트리밍**:
  * 텍스트(`POST /api/v1/ai/chat/stream`), 음성(`POST /api/v1/ai/voice/stream`, `FormData`, 최대 20 MiB) 모두 `fetch` + `Accept: text/event-stream` + `credentials: 'same-origin'`으로 수신
  * `Content-Type: text/event-stream` 확인 후 UTF-8 청크 버퍼 파서로 `start`, `transcript`, `token`, `audio`, `done`, `interrupt`, `error` 처리
* **세션·메시지 단일 진실 공급원화**:
  * `POST /sessions` 및 로컬 가짜 세션 폴백 제거
  * 세션이 없으면 빈 초안 상태(`activeSessionId: ''`, `sessionId: null`)로 유지하고 첫 `start` 이벤트에서 서버가 생성한 `sessionId`를 수신해 `?session=` 쿼리와 동기화
  * 커서 기반 메시지 목록(`GET /api/v1/ai/sessions/{id}/messages?cursor=&limit=`) 및 `"이전 대화 더 불러오기"` 지원
* **중단 및 예기치 않은 종료/오류 복구**:
  * 진행 중인 `requestId`를 대상으로 `POST /api/v1/ai/chat/interrupt` 호출 (서버가 이미 `COMPLETED`를 반환한 경쟁 상태에서는 로컬 `COMPLETED` 유지)
  * `done`·`interrupt`·`error` 없이 EOF로 닫히거나 `error` 이벤트 수신 시 자동 재추론하지 않고 `GET /api/v1/ai/sessions/{id}/messages`(또는 `start` 미수신 시 세션 목록) 재조회로 서버 상태 복구
* **완료 답변 전용 마크다운 저장**:
  * `role === 'assistant'`이고 `streamStatus === 'COMPLETED'`인 응답 카드에만 `'노트로 저장'` 버튼 노출
  * 메시지별 `Idempotency-Key` 재사용과 함께 `POST /api/v1/ai/messages/{id}/save-to-markdown` 호출
* **방문자 체험(`GUEST`) 격리**: 네트워크 AI API 호출 없이 `GuestSandboxStore`의 모의 응답 및 브라우저 음성 합성(`speechSynthesis`) 사용, 노트 저장 시 인메모리 샌드박스에만 기록

### 제외 대상 (Non-goals)
* 레거시 WebSocket(`/api/v1/ai/voice/ws`) 연결
* 종료 이벤트 없는 EOF 시 클라이언트 자동 재질의/재추론

---

## 3. 유스케이스 및 사용자 흐름 (Use Cases)

* **UC-01 (텍스트 질의 스트리밍)**: 후속 질문 입력 후 전송 → 질문별 UUID `requestId` 생성 → `POST /api/v1/ai/chat/stream` 호출 → `start` → `token` 누적(`THINKING` → `SPEAKING`) → `done` 시 `COMPLETED` 확정.
* **UC-02 (PTT 음성 질의)**: 스페이스바 또는 PTT 버튼 홀드로 `MediaRecorder`(`audio/webm`) 녹음 → 해제 시 `POST /api/v1/ai/voice/stream` 전송(신규 대화면 `sessionId` 생략) → `transcript`로 전사 표시 → `token`·`audio`(base64 순차 재생 큐) 수신 → `done`.
* **UC-03 (발화/생성 중단)**: `Space` 또는 `발화 중단` 클릭 시 로컬 오디오·녹음 정지 후 `POST /api/v1/ai/chat/interrupt` (`{ requestId }`) 호출. 서버 응답 상태(`INTERRUPTED` vs `COMPLETED`)를 최종 반영.
* **UC-04 (EOF 및 SSE 오류 복구)**: 종료 이벤트 없이 스트림이 끊기거나 `error` 이벤트를 받으면 안내 배너(있을 경우 `traceId` 포함)를 유지한 채 세션 메시지 목록을 재조회해 서버의 `streamStatus`를 복원.
* **UC-05 (완료 응답 노트로 저장)**: `COMPLETED` 카드에서 `'노트로 저장'` 클릭 → `POST /api/v1/ai/messages/{id}/save-to-markdown` (`Idempotency-Key`, `{ title, folderId: null }`) 실행.

---

## 4. 화면 및 모듈 구조

```text
apps/web/src/
├── entities/ai/
│   ├── model/types.ts                  # v2 ChatSessionDto, ChatMessageDto, 7종 SSE 이벤트 타입
│   ├── api/aiClient.ts                 # v2 HTTP/SSE 클라이언트 + Problem JSON + Content-Type 검증
│   ├── hooks/
│   │   ├── useNeuralSessions.ts        # GET /sessions, 초안 리셋, start 신규 세션 경합 보호
│   │   ├── useAiStream.ts              # SSE 소비, 오디오 큐, interrupt, EOF/error 복구, cleanup
│   │   └── useMediaRecorderPtt.ts      # audio/webm PTT 녹음
│   └── lib/{browserSpeech, browserSpeechRecognition}.ts
├── features/ai/
│   ├── neural-core/                    # JarvisHoloCore, VoiceVisualizer, TacticalAudioBar, PttInputBar
│   ├── neural-streams/                 # NeuralStreamList
│   └── transcript-panel/               # SpokenMessageCard(COMPLETED 전용 저장, 중단/실패 배지), FollowUpInputBar
└── pages/ai/AiWorkspacePage.tsx        # ?session= 동기화, 더 불러오기, save-to-markdown 멱등 키 연동
```

---

## 5. API 연동 규격 (`aiClient.ts`)

모든 경로는 동일 출처 `/api/v1/ai/*` 상대 경로와 `credentials: 'same-origin'`을 사용합니다 (OWNER 전용).

* `GET /api/v1/ai/sessions?page=&limit=` → `200 { items, meta: OffsetMeta }`
* `GET /api/v1/ai/sessions/{id}/messages?cursor=&limit=` → `200 { items, meta: CursorMeta }`
* `POST /api/v1/ai/chat/stream` (`{ requestId, sessionId, text, useRag }`) → `200 text/event-stream`
* `POST /api/v1/ai/voice/stream` (`FormData`: `requestId`, `sessionId?`, `audio`, `useRag`) → `200 text/event-stream`
* `POST /api/v1/ai/chat/interrupt` (`{ requestId }`) → `200 { requestId, status }`
* `POST /api/v1/ai/messages/{id}/save-to-markdown` (`Idempotency-Key` 헤더, `{ title, folderId }`) → `201 { documentId, version }`
* `POST /api/v1/ai/search` (`{ query }`) → `200 { items: [{ documentId, title, snippet, revision }] }`

---

## 6. 에러 핸들링 및 보안

* **파일 크기 사전 검증**: 음성 업로드 `> 20 MiB` 시 요청 전송 전 `ERR_AUDIO_TOO_LARGE`(`413`) 차단
* **인증 이벤트**: HTTP `401` / `403`(`ERR_AUTH_ORIGIN_REJECTED`, `ERR_AUTH_FORBIDDEN`) 수신 시 `emitHttpAuthEvent` 전파
* **세션 정리**: 로그아웃·계정/역할 전환 시 `registerSessionCleanup`을 통해 진행 중 SSE `AbortController` 취소, 오디오 정지, 상태 초기화 및 이후 도착 콜백 무시
