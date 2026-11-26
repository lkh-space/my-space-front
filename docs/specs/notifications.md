---
status: review
owner: Keunhyeok Lim
last-updated: 2026-11-26
---

# 알림함 및 Catch-up 감사 사양서 (Notifications Specification)

## 1. 개요 (Summary)

`알림함 (/notifications)`은 정기 결제·고정 만료·D-day 일정의 사전 알림과 서버 재시작 지연 보정(Catch-up) 알림을 모아보고, 읽음 처리·전체 읽음·대상 일정 화면 바로가기를 수행하는 화면입니다.

UI는 [`DESIGN.md`](../../DESIGN.md)(Clean Light Mode)를 준수하며, 백엔드 v2 API 계약은 [`backend-v2-integration.md §5`](../../backend-v2-integration.md)를 따릅니다.

---

## 2. 목표 및 제외 대상 (Goals / Non-goals)

### 목표 (Goals)
* **커서 기반 알림 조회 및 필터링**: `전체(all) | 안 읽음(unread)` 세그먼트 필터(`?filter=`) 및 커서 기반 `"알림 더 불러오기"`
* **개별·일괄 읽음 처리 및 헤더 배지 동기화**:
  * 단건 읽음 토글(`PATCH /api/v1/notifications/{id}/read`)
  * 전체 미읽음 일괄 읽음(`POST /api/v1/notifications/read-all` → `{ count }`)
  * `unreadIndicatorStore`를 통해 상단 헤더 알림 인디케이터와 `sessionGeneration` 단위로 즉시 동기화
* **Catch-up 감사 기록 분리 표시**:
  * `GET /api/v1/catchup/audit?page=1&limit=3`으로 최근 보정 실행 이력 조회
  * 감사 실행 상태가 `FAILED`인 경우 알림 목록 조회 실패와 구분된 경고 요약 패널로 표시하고, 감사 조회 실패가 알림함 본문 렌더링을 막지 않도록 격리
* **안전한 내부 경로 이동**: `targetRoute`가 `/`로 시작하고 `//`로 시작하지 않는 내부 경로(`isSafeInternalRoute`)인 경우에만 바로가기 제공 및 클릭 시 미읽음 자동 읽음 처리 후 라우팅
* **방문자 체험(`GUEST`) 격리**: `GET /api/v1/samples/management` 초기 하이드레이션 후 `GuestSandboxStore`에서 인메모리 읽음 토글·전체 읽음 처리

### 제외 대상 (Non-goals)
* 웹 푸시(FCM/VAPID) 또는 이메일·슬랙 외부 발송 설정 UI

---

## 3. 유스케이스 및 사용자 흐름 (Use Cases)

* **UC-01 (알림 목록 및 Catch-up 확인)**: `/notifications` 진입 → `GET /api/v1/notifications`와 `GET /api/v1/catchup/audit` 독립 호출 → D-day 배지(`D-9`, `D-Day`), Catch-up 배지, 상대 시각 표시.
* **UC-02 (개별 읽음 및 바로가기 이동)**: 알림 카드의 `바로가기` 클릭 → 미읽음이면 `PATCH /api/v1/notifications/{id}/read` (`{ isRead: true }`) 호출 후(실패해도 화면 이동 유지) `targetRoute`로 이동.
* **UC-03 (전체 읽음)**: 상단 `모두 읽음` 클릭 → `POST /api/v1/notifications/read-all` 호출 → `{ count }` 반영 및 `unread` 탭이면 목록 비우기.

---

## 4. 모듈 구조

```text
apps/web/src/
├── entities/notification/
│   ├── model/{types.ts, unreadIndicatorStore.ts}
│   └── api/notificationApi.ts          # listNotifications, markNotificationRead, markAllNotificationsRead
├── entities/schedule/api/scheduleApi.ts # getCatchupAuditLog (/api/v1/catchup/audit)
└── pages/notifications/NotificationsPage.tsx
```

---

## 5. API 연동 규격 (API Integration)

모든 경로는 동일 출처 `/api/v1/*`와 `credentials: 'same-origin'`을 사용합니다 (OWNER 전용).

* `GET /api/v1/notifications?cursor=&limit=&isRead=` → `200 { items, meta: { nextCursor, hasMore } }`
* `PATCH /api/v1/notifications/{id}/read` (`{ isRead }`) → `200 NotificationItem`
* `POST /api/v1/notifications/read-all` → `200 { count }`
* `GET /api/v1/catchup/audit?page=&limit=` → `200 { items: [{ id, taskKey, fromAt, toAt, status, processedCount }], meta }`

---

## 6. 에러 핸들링 (Error Handling)

* 알림 목록 초기 조회 실패 시 `StateView(kind="error")` 및 `다시 시도` 버튼 표시
* 추가 로드 / 개별 읽음 / 전체 읽음 실패 시 위험 토스트 안내
* 오픈 리다이렉트 방지를 위해 `isSafeInternalRoute(targetRoute)` 검증 통과 시에만 이동 허용
