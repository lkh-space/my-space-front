---
status: deprecated
owner: AI Assistant & Keunhyeok Lim
last-updated: 2026-11-23
---

# 기능 명세서: AI 워크스페이스 (JARVIS Neural Core 음성 비서)

> [!NOTE]
> 본 문서는 구 v1(J.A.R.V.I.S. 다크 테마·WebSocket 스트리밍) 기준 사양서입니다. 현재 프론트엔드 UI는 v2 Clean Light Mode 한국어 레이아웃으로 전환되었으며, 향후 백엔드 v2 착수 시 `/api/v1/ai/chat/stream` 기반 HTTP SSE 계약([FE-001](file:///Users/limkeunhyeok/workspace/my-space-docs/frontend/fe-001-tech-stack.md), [DSN-004](file:///Users/limkeunhyeok/workspace/my-space-docs/design/dsn-004-wireframes-screen-spec.md))과 함께 연동 전환할 예정입니다.

## 1. 개요 (Summary)
본 명세서는 `my-space` 프론트엔드 환경에 도입되는 **SF 미래형 실시간 음성 비서 AI 워크스페이스(JARVIS Neural Core)**의 UI 구조, 음성 인터랙션 흐름, 클라이언트 상태 관리 및 백엔드 스트리밍 연동 규격을 정의합니다.

기존의 단순 텍스트 챗봇(ChatGPT 스타일) 인터페이스를 탈피하여, 사용자와 AI 간의 음성 상호작용(Push-to-Talk, TTS 오디오 재생, 실시간 주파수 비주얼라이저)과 기술 텔레메트리(Benchmark Delta, 로컬/원격 지연율, 시냅스 코어 애니메이션)를 결합한 차세대 AI 인터페이스를 제공합니다.

---

## 2. 목표 및 제외 대상 (Goals / Non-goals)

### 2.1. 목표 (Goals)
1. **Stitch 디자인 100% 반영**:
   * 중앙 7컬럼: 다층 회전 궤도 링 및 SVG 시냅스 코어(J.A.R.V.I.S. Core), 실시간 이퀄라이저 사운드바, 전술 오디오 제어 바(Mute Mic, Interrupt Speech, 음성 선택), 하단 PTT 바.
   * 우측 5컬럼: 정갈한 패널 헤더, 미니 오디오 플레이어 캡슐(Waveform Pill), 발화 텍스트, Benchmark Delta 텔레메트리 카드, 참조 문서 링크 칩, 액션 툴바, 후속 질문 전용 인풋 바.
   * 좌측 사이드바: `NEURAL STREAMS` 세션 상태 태그(`LIVE`, `idle`, `saved`) 및 로컬 런타임 텔레메트리 인디케이터.
2. **반응형 음성 인터랙션 지원**:
   * 스페이스바 길게 누르기(`Push-to-Talk, PTT`) 기반 발화 시작 및 해제.
   * 단축키 지원 (`Alt+M`: 마이크 음소거 토글, `Space`: 즉시 발화 중단 / Interrupt Speech, `Shift+Enter`: 후속 텍스트 줄바꿈).
   * Web Audio API / 오디오 비주얼라이저 시뮬레이션 및 실제 재생 제어.
3. **Vanilla CSS 기반 초경량 고성능 애니메이션**:
   * 외부 프레임워크(Tailwind CSS) 없이, 순수 CSS 키프레임(`spin-slow`, `spin-rev`, `pulse-glow`, `sound-bar wave-bounce`)으로 부드러운 60fps 그래픽 제공.
4. **WebSocket 기반 실시간 양방향 음성/텍스트 스트리밍**:
   * 브라우저 표준 WebSocket을 통해 발화 중 실시간 오디오 청크를 전송하고, 중간 전사(Interim STT), 최종 전사, AI 토큰 스트림 및 인터럽트를 전이중(Full-duplex) 채널로 처리 ([ADR-0005](../adr/0005-websocket-realtime-voice-assistant.md) 참조).

### 2.2. 제외 대상 (Non-goals)
1. 브라우저 내 실제 On-Device 거대 언어 모델(LLM) 구동(WASM 파라미터 로딩 등)은 이번 범위에서 제외하며, 백엔드 API와의 통신을 통해 처리합니다.
2. 복잡한 다중 사용자 실시간 음성 회의(WebRTC Mesh/SFU)는 지원하지 않으며, 단일 사용자 대 음성 비서 1:1 세션에 집중합니다.

---

## 3. 유스케이스 및 사용자 흐름 (Use Cases)

### UC-01: 음성 Push-To-Talk(PTT) 질의
* **흐름**:
  1. 사용자가 메인 스테이지 하단의 `PTT: Hold Space` 버튼을 클릭하거나 스페이스바를 누르고 유지합니다.
  2. 시스템 상태가 `LISTENING`으로 전환되며, 코어 글로우와 웨이브폼이 마이크 입력 감지 모드로 동작합니다.
  3. 사용자가 키를 떼면 시스템 상태가 `THINKING`으로 전환되고 백엔드로 음성 쿼리가 전달됩니다.
  4. 응답 도착 시 `SPEAKING` 상태로 전환되며 우측 패널에 트랜스크립트가 출력되고 음성 플레이어 캡슐이 재생됩니다.

### UC-02: 텍스트 후속 질문(Follow-up Query)
* **흐름**:
  1. 음성 발화 청취 중 또는 답변 완료 후, 사용자가 우측 패널 하단의 `Reply or ask follow-up...` 인풋에 텍스트를 입력합니다.
  2. `Enter` 키 또는 전송 화살표 버튼(`arrow_upward`)을 클릭합니다.
  3. 백엔드 스트리밍 엔드포인트로 질문이 전송되고, 실시간 토큰이 트랜스크립트에 누적 출력됩니다.

### UC-03: 전술 오디오 제어 (Mute & Interrupt)
* **흐름**:
  1. AI가 음성 및 텍스트를 출력하는 도중 사용자가 `Interrupt Speech`(단축키 `Space`)를 누르면, 즉시 TTS 재생이 중단되고 스트림이 정지됩니다.
  2. `Mute Mic`(`Alt+M`) 클릭 시 마이크 수음이 차단되고 붉은색 음소거 아이콘으로 상태가 토글됩니다.

### UC-04: 마크다운 문서 연동 및 복사
* **흐름**:
  1. AI의 답변 카드 하단에서 `Save to Markdown` 버튼을 누르면 해당 답변 및 벤치마크 내용이 `my-space` 마크다운 문서 스튜디오의 새 문서로 즉시 생성/저장됩니다.
  2. `Copy` 버튼 클릭 시 서식이 클립보드에 복사됩니다.

---

## 4. 화면 및 컴포넌트 요구사항 (UI / Component Specs)

```
apps/web/src/
├── entities/ai/
│   ├── model/types.ts                  # 세션, 메시지, 텔레메트리, 오디오 상태 인터페이스
│   ├── api/aiClient.ts                 # REST/SSE 스트리밍 API 통신 함수
│   ├── lib/browserSpeech.ts            # 브라우저 표준 Web Speech API(speechSynthesis) 합성 헬퍼
│   └── hooks/
│       ├── useAiStream.ts              # 실시간 스트리밍 및 상태 제어 커스텀 훅
│       ├── useMediaRecorderPtt.ts      # MediaRecorder 기반 Push-to-Talk 음성 녹음 훅
│       └── useNeuralSessions.ts        # 세션 목록 조회 및 생성/전환 관리 훅
├── features/ai/
│   ├── neural-core/                    # 중앙 7컬럼: JARVIS 홀로그래픽 코어 & 비주얼라이저
│   │   ├── JarvisHoloCore.tsx
│   │   ├── VoiceVisualizer.tsx
│   │   ├── TacticalAudioBar.tsx
│   │   └── PttInputBar.tsx
│   ├── transcript-panel/               # 우측 5컬럼: 트랜스크립트, 플레이어, 벤치마크, 인풋
│   │   ├── AudioPlayerPill.tsx
│   │   ├── SpokenMessageCard.tsx
│   │   ├── BenchmarkDeltaCard.tsx
│   │   └── FollowUpInputBar.tsx
│   └── neural-streams/                 # 좌측 사이드바: 신경망 세션 스트림 리스트
│       └── NeuralStreamList.tsx
└── pages/ai/
    ├── AiWorkspacePage.tsx             # 최상위 레이아웃 조립 페이지
    └── ai-workspace-page.css           # 100% Vanilla CSS 스타일 & 홀로그래픽 애니메이션
```

### 4.1. 주요 컴포넌트 세부 명세

1. **`JarvisHoloCore` (홀로그래픽 신경망 코어)**:
   * **CSS 애니메이션**:
     * 외곽 링 회전: `.holo-spin` (28초 시계방향)
     * 보조 링 역회전: `.holo-spin-rev` (22초 반시계방향, 점선 테두리)
     * 내부 주파수 링: `.holo-spin-fast` (14초)
     * 중심 발광 구체: `.holo-pulse` (3.5초 주기 은은한 펄스 글로우)
   * **SVG 시냅스 노드**:
     * 중심 핵(Core) + 궤도 타원 2개(`orbital-group-primary`, `orbital-group-secondary`) + 9개의 연결 노드(Constellation Synaptic Nodes).
     * 궤도 타원은 SVG viewBox 중심(`transform-box: view-box; transform-origin: 100px 100px`)을 기준으로 45°/-45° 교차 회전(`svg-spin-cw`, `svg-spin-ccw`)하여 정중앙에 고정.
     * 상태에 따라 시냅스 라인 발광 (JARVIS: Stark Blue/Amber/Mint).
   * **중앙 HUD 오버레이**:
     * `CORE: ACTIVE` (소형 라벨), `J.A.R.V.I.S.` (헤드라인 모노), `98.4% SYNAPSE` (서브 메트릭).

2. **`VoiceVisualizer` & `TacticalAudioBar` (오디오 & 전술 제어)**:
   * 상태 배지: `SPEAKING (TTS STREAMING)` 또는 `LISTENING`, `STANDBY`.
   * 사운드바: 10개 수직 바의 가변 높이 바운스 애니메이션 (`wave-bounce`).
   * 계측 수치: `VOL: -14.2 dBFS` • `PITCH: 118 Hz` • `SYNTH BUFFER: 384 ms`.
   * 제어 버튼:
     * `Mute Mic` (`Alt+M` kbd 태그 포함)
     * `Interrupt Speech` (`Space` kbd 태그 포함)
     * 보이스 셀렉터: `JARVIS British AI ▾`
     * 배속: `1.0x`

3. **`SpokenMessageCard` & `BenchmarkDeltaCard` (우측 패널)**:
   * 헤더: `J.A.R.V.I.S.` + 모델 배지(`Opus`) + 온라인 펄스 램프 + 툴 액션(`add`, `delete_sweep`, `more_horiz`).
   * **실시간 스트리밍 프로그레스바 (`stream-progress-strip`)**:
     * API 호출 및 답변 생성 중(`isProcessing = true`) 시 트랜스크립트 헤더 직하단에 사이버틱 네온 프로그레스바 및 실시간 연산 타이머(`0.1s` 단위) 노출.
   * **답변 생성 대기 스켈레톤 (`thinking-placeholder-card`)**:
     * 첫 토큰 수신 전 어시스턴트 메시지 버블에 `J.A.R.V.I.S.가 답변을 생성하고 있습니다...` 안내 텍스트와 쉬머 프로그레스 라인 표시.
   * **응답 지연 시간(레이턴시) 뱃지 (`message-latency-pill`)**:
     * API 호출부터 첫 토큰 수신까지의 소요 시간(TTFT, `latencyMs`) 및 총 생성 소요 시간을 볼트(`bolt`) 뱃지(`⚡ 850ms` / `⚡ 1.24s`)로 표시.
   * 오디오 알약 캡슐(`AudioPlayerPill`): 재생/일시정지 토글, 미니 6바 웨이브폼, 재생 타임코드 (`0:14 / 0:38`).
   * 발화 본문: 키워드 강조가 들어간 유려한 타이포그래피.
   * `BenchmarkDeltaCard`:
     * 다크 콘솔 스타일 카드, 상단에 `BENCHMARK DELTA` 및 에이전트 라벨(`local-storage-worker`).
     * 로컬 OPFS 스트림 vs 원격 SSE 지연율 및 락 발생 횟수 표시.
   * 참조 문서 태그: `mongodb-streaming.md`, `architecture-notes.md` 클릭 가능한 칩.
   * 툴바: 복사, 마크다운 문서로 저장, 추천/비추천, 재시도.

4. **`FollowUpInputBar` (후속 텍스트 인풋)**:
   * 플레이스홀더: `Reply or ask follow-up...`
   * 파일 첨부 아이콘 + 전송 화살표 버튼(`arrow_upward`).
   * 힌트 문구: `Shift + Return for newline` (좌) / `GPT-4o / WASM` (우).

---

## 5. 클라이언트 상태 및 데이터 흐름 (State & Data Flow)

### 5.1. 핵심 클라이언트 상태 (State Matrix)
* **`aiEngineState`**: `'IDLE' | 'LISTENING' | 'THINKING' | 'SPEAKING'`
* **`activePersona`**: `'JARVIS'` (단일 페르소나 고정)
* **`audioSettings`**:
  * `isMicMuted`: boolean
  * `speechSpeed`: 1.0 | 1.25 | 1.5
  * `selectedVoice`: string (예: `'JARVIS British AI'`)
* **`activeStreamSession`**:
  * `id`: string
  * `title`: string
  * `status`: `'LIVE' | 'idle' | 'saved'`
  * `messages`: `SpokenTranscriptMessage[]`
  * `benchmarkDelta`: `BenchmarkMetrics | null`

### 5.2. 상태 전이 다이어그램 (Mermaid)

```mermaid
stateDiagram-v2
    [*] --> IDLE: 워크스페이스 마운트
    IDLE --> LISTENING: PTT Spacebar 누름 / 마이크 활성화
    LISTENING --> THINKING: PTT 해제 / 쿼리 발송
    IDLE --> THINKING: 우측 텍스트 인풋 전송
    THINKING --> SPEAKING: SSE 토큰 수신 시작 & TTS 재생
    SPEAKING --> IDLE: 재생 및 스트림 종료
    SPEAKING --> IDLE: Interrupt Speech (스페이스바)
```

---

## 6. API 연동 규격 (API Integration)

* **백엔드 통신 아키텍처**:
  * AI 백엔드(`apps/ai`, 기본 포트 `3001`)는 Vite 개발 프록시(`/api/v1/ai` -> `http://localhost:3001`)를 통해 동일 출처(Same-Origin)로 연동됩니다.
  * 개발 환경에서는 `dev-admin`으로 인증이 자동 바이패스되며, 프로덕션 환경에서는 Traefik/Authelia Forward Auth 헤더(`Remote-User` 등)를 지원합니다.

### 6.1. 세션 라이프사이클 API
* **세션 목록 조회**: `GET /api/v1/ai/sessions` (`NeuralStreamSession[]`)
* **신규 세션 생성**: `POST /api/v1/ai/sessions` (`{ title?: string }` → `NeuralStreamSession`)

### 6.2. J.A.R.V.I.S. 실시간 음성/텍스트 WebSocket 전이중 스트리밍
* **아키텍처 결정**: [ADR-0005: 웹소켓(WebSocket) 기반 실시간 양방향 음성 비서(STT/TTS) 스트리밍 전환](../adr/0005-websocket-realtime-voice-assistant.md) 준수
* **엔드포인트**: `/api/v1/ai/voice/ws` (Vite 개발 프록시: `ws://localhost:3001/api/v1/ai/voice/ws`)
* **클라이언트 ➡️ 서버 메시지 규격**:
  1. `session_init` (JSON): 세션 시작 및 음성 설정
  2. 오디오 청크 (Binary / ArrayBuffer): 마이크 입력 중 100ms~250ms 주기 전송
  3. `audio_end` (JSON): 발화 종료(스페이스바 뗌) 알림
  4. `text_query` (JSON): 우측 패널 텍스트 질문
  5. `interrupt` (JSON): AI 발화 즉시 중단 (Barge-in)
* **서버 ➡️ 클라이언트 메시지 규격**:
  1. `session_ready` (JSON): 세션 연결 준비 완료
  2. `interim_transcription` (JSON): 실시간 중간 STT 전사 텍스트 (`{"text": "..."}`)
  3. `final_transcription` (JSON): 확정된 사용자 발화 텍스트 (`{"text": "..."}`)
  4. `token` (JSON): 실시간 어시스턴트 답변 토큰 (`{"delta": "..."}`)
  5. `benchmark` (JSON): 텔레메트리 지표 (`{"workerName": "...", "opfsStream": "...", "remoteSse": "..."}`)
  6. `context_ref` (JSON): RAG 인용 문서 목록 (`{"contexts": [...]}`)
  7. `audio_chunk` (Binary or JSON): TTS 오디오 스트림 청크
  8. `done` (JSON): 스트림 정상 종료 (`{"finished": true, "tokensUsed": 120}`)
  9. `error` (JSON): 처리 오류 통지 (`{"error": "..."}`)

### 6.3. 발화 즉시 중단 (Speech Interrupt / Barge-in)
* **동작**: 클라이언트에서 웹소켓 채널로 `{"type": "interrupt"}` 메시지를 송신하는 즉시 서버의 LLM 토큰 생성 및 TTS 합성을 중단하고, 클라이언트의 브라우저 오디오 재생도 즉시 정지합니다.
* **HTTP 폴백**: 웹소켓 단절 시 `POST /api/v1/ai/chat/interrupt` HTTP 엔드포인트를 안전 폴백으로 유지합니다.

### 6.4. 합성 오디오 서빙 및 마크다운 시맨틱 검색
* **오디오 파일 서빙**: `GET /api/v1/ai/audio/:id` (`audio/wav`)
* **Qdrant 문서 시맨틱 검색**: `POST /api/v1/ai/search` (`{ query, limit, folderId?, tags? }`)

---

## 7. 에러 핸들링 및 접근성 (Error Handling & a11y)

1. **마이크 권한 거부 및 폴백**:
   * 브라우저 마이크 권한이 차단되었거나 지원되지 않는 환경인 경우, PTT 버튼에 안내 상태를 표시하고 텍스트 입력 모드로 안전하게 자동 전환합니다.
2. **스트리밍 단절 복구**:
   * 네트워크 유실 시 `Retry` 버튼을 통한 마지막 발화 재전송을 지원하며, 오프라인 환경에서도 UI 렌더링이 깨지지 않도록 방어 로직을 유지합니다.
3. **접근성(a11y)**:
   * 모든 인터랙티브 컨트롤에 명확한 `aria-label` 및 키보드 포커스 ring 부여.
   * `prefers-reduced-motion` 미디어 쿼리를 지원하여 필요시 궤도 회전 애니메이션 감속 처리.

---

## 8. 의사결정 사항 (Decisions on Open Questions)
1. **브라우저 음성 녹음 (MediaRecorder) 정식 결합**:
   * 백엔드 `POST /api/v1/ai/voice/stream`의 `audio` 파라미터 규격에 맞춰 브라우저 `MediaRecorder` API로 사용자 음성을 WebM Blob 형태로 캡처하여 전달합니다.
2. **오디오 자동 재생 및 정지 라이프사이클**:
   * 백엔드 TTS 오디오 파일 연동과 함께, 브라우저 표준 Web Speech API(`speechSynthesis`)를 프론트엔드 네이티브 음성 합성 엔진으로 결합합니다.
   * 백엔드의 더미 오디오 응답 또는 오디오 미지원 환경에서도 100% 무료로 자연스러운 한국어/영어 네이티브 음성 답변을 스트리밍 직후 즉시 발화하며, 사용자 배속(`speechSpeed`), 음성 선택(`selectedVoice`) 및 발화 경과 시간(`currentTime`)을 실시간 추적합니다.
   * 사용자의 `Interrupt Speech` 트리거 시 오디오 인스턴스, Web Speech 합성 및 SSE 연결을 즉시 안전하게 정리합니다.
3. **단일 JARVIS 페르소나 채택**:
   * 복잡도를 최소화하기 위해 오직 완성도 높은 J.A.R.V.I.S. Core 단일 인터페이스로 집중 구현합니다.
