---
status: implemented
owner: Keunhyeok Lim
last-updated: 2026-11-26
---

# Authelia SSO 연동 및 OWNER/GUEST 세션 격리 사양서 (Specification)

## 1. 개요 (Summary)

본 명세서는 인프라 레벨의 **Authelia SSO + ForwardAuth** 인증 체계와 프론트엔드(`my-space-frontend`) 간의 사용자 신원 확인, `OWNER` / `GUEST` 역할 기반 데이터 격리, `sessionGeneration` 세대 토큰 및 HTTP 인증 이벤트(`401`/`403`) 처리 사양을 정의합니다.

시각 스타일은 [`DESIGN.md`](../../DESIGN.md)(Clean Light Mode)를 준수하며, 인증·격리 계약은 [`backend-v2-integration.md §1`](../../backend-v2-integration.md)을 따릅니다.

---

## 2. 목표 및 제외 대상 (Goals / Non-goals)

### 목표 (Goals)
* **단일 인증 시작점 (`GET /api/v1/auth/me`)**:
  * 앱 기동 시 `AuthProvider`가 `GET /api/v1/auth/me`(`credentials: 'same-origin'`)를 호출해 `role` (`'OWNER' | 'GUEST'`)을 확정한 뒤 공간 API 호출을 허용
* **역할별 엄격한 데이터 격리**:
  * `OWNER`: 개인 공간 API(`/api/v1/*`) 조회·수정 및 OWNER 전용 `/version` 조회
  * `GUEST`: 로그인한 체험 계정으로서 신원 확인(`/auth/me`), 샘플 조회(`/samples/{space}`), 공휴일 조회(`/holidays`), PDF 도구(`/tools/pdf/*`)만 서버 호출 허용. 노트·피드·일정·알림·AI 체험은 `GuestSandboxStore`(순수 인메모리)에서만 처리
* **세션 세대 격리 (`sessionGeneration`) 및 정리 (`registerSessionCleanup`)**:
  * 로그아웃, `401`, 계정/역할 변경 시 `sessionGeneration`을 증가시키고 등록된 cleanup 콜백을 모두 실행하여 진행 중인 `AbortController`/AI SSE 스트림과 개인 상태를 즉시 폐기하며 이전 세대의 늦은 응답을 차단
* **401 / 403 인증 이벤트 구분 (`authEvents.ts`)**:
  * `401`: 개인 상태 정리 후 로그인 포털 이동/만료 안내 (`invalidateSession('expired')`)
  * `403 ERR_AUTH_ORIGIN_REJECTED`: 출처(`Origin`/`WEB_ORIGIN`) 설정 오류 배너 노출 (자동 재로그인/재전송 제외)
  * `403 ERR_AUTH_FORBIDDEN` 및 일반 403: 권한 안내 처리 (자동 재로그인/재전송 제외)
* **브라우저 탭 간 세션 동기화**: `BroadcastChannel('my-space:auth-session')`를 통해 로그아웃 등 세션 변경 시 다른 탭과 동기화

### 제외 대상 (Non-goals)
* 프론트엔드 자체 로그인/회원가입 폼
* `localStorage`·`sessionStorage`·`IndexedDB`에 `OWNER` 개인 데이터 또는 `GUEST` 샌드박스 데이터 영속 저장

---

## 3. 유스케이스 및 사용자 흐름 (Use Cases)

* **UC-01 (앱 기동 및 신원 확정)**: `AuthProvider` 마운트 → `GET /api/v1/auth/me` 호출 → `OWNER` 또는 `GUEST` 확인 후 해당 모드의 컴포넌트 데이터 로드 시작.
* **UC-02 (로그아웃 및 세션 만료 정리)**: 로그아웃 버튼 클릭 또는 API `401` 수신 시 `disposeSessionState()`가 실행되어 `sessionGeneration`을 올리고 모든 `registerSessionCleanup` 콜백(진행 중인 SSE/요청 취소, 상태 비우기)을 호출한 뒤 중앙 로그아웃/로그인 포털 흐름으로 전환.
* **UC-03 (403 출처 거부 및 권한 오류)**: 프록시/백엔드가 `403 ERR_AUTH_ORIGIN_REJECTED`를 반환하면 `AuthFeedbackLayer`가 출처 설정 오류 안내 배지를 노출하고 자동 리다이렉트 루프를 유발하지 않음.
* **UC-04 (`GUEST` 체험 격리)**: `GUEST`가 `/guest` 안내 또는 각 공간에 진입하면 샘플(`/api/v1/samples/{space}`)을 복제해 메모리에서만 조작하며, 새로고침·초기화 시 샘플로 복귀.

---

## 4. 모듈 구조

```text
apps/web/src/
├── entities/auth/
│   ├── model/{types.ts, sessionScope.ts, AuthContext.tsx}
│   └── api/{authApi.ts, useCurrentUser.ts}
├── entities/sandbox/
│   ├── api/samplesApi.ts               # GET /api/v1/samples/{space}
│   └── model/{guestSandboxStore.ts, useGuestSandbox.ts}
├── shared/api/authEvents.ts            # 401 / 403(forbidden | origin_rejected) 전역 이벤트 버스
└── widgets/auth/AuthFeedbackLayer.tsx  # 세션 만료·출처 거부 배너 및 샌드박스 동기화
```

---

## 5. API 연동 규격 (`GET /api/v1/auth/me`)

* **요청**: `GET /api/v1/auth/me`, `credentials: 'same-origin'`
* **성공 응답 (200 OK)**:
  ```json
  {
    "username": "demo",
    "displayName": "체험 사용자",
    "role": "GUEST"
  }
  ```
* **오류 응답 (`401` / `403`)**:
  * JSON(`application/problem+json`) 또는 프록시의 비-JSON 401/403 응답 모두 HTTP 상태 코드 기준으로 안전하게 감지합니다.
  * `403`에서 `code === 'ERR_AUTH_ORIGIN_REJECTED'`이면 `'origin_rejected'` 이벤트로, 그 외 403은 `'forbidden'` 이벤트로 전파합니다.
