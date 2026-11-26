---
status: implemented
owner: "@bob (Keunhyeok Lim)"
last-updated: 2026-11-26
---

# 관리(일정·결제) 화면 및 인터랙션 사양서 (Schedule Manager Specification)

## 1. 개요 (Summary)

`공간 › 일정·구독 관리 (/spaces/schedules)`는 정기 결제(`RECURRING_PAYMENT`), 고정 만료일(`EXPIRATION`), 단일 날짜·D-day(`SINGLE_DATE`) 3가지 일정 유형을 통합 등록·수정·갱신·삭제하고, 활성 정기 결제의 월 환산 예상 지출 합계를 모니터링하는 기능입니다.

UI는 [`DESIGN.md`](../../DESIGN.md)(Clean Light Mode)를 준수하며, 백엔드 v2 규격은 [`backend-v2-integration.md §5`](../../backend-v2-integration.md)를 따릅니다.

---

## 2. 목표 및 제외 대상 (Goals / Non-goals)

### 목표 (Goals)
* **유형별 탭 분할 및 요약 카드**:
  * 탭: `정기 결제 구독(subscription) | 고정 만료(expiry) | 기념일·D-day(dday)` (`?tab=`, `?year=`, `?modal=schedule-form&type=`)
  * 활성 정기 결제의 월 환산 지출 합계(`GET /api/v1/management/summary`의 `monthlyTotalKrw`) 독립 카드 및 독립 재시도 지원
* **3유형 일정 생성/수정 폼 (`ScheduleFormModal`)**:
  * `RECURRING_PAYMENT`: `amountKrw`, `cycleUnit`(`WEEK`·`MONTH`·`YEAR`), `cycleInterval` + 공통 필드(`title`, `category`, `baseDate`, `daysBefore`, `isActive`)
  * `EXPIRATION`: 공통 필드 (수정 모드에서는 `baseDate` 잠금, 갱신 모달을 통해서만 연장)
  * `SINGLE_DATE`: `annualRepeat` + 공통 필드 (평년 2월 29일 → 2월 28일 미리보기 보정 안내)
* **고정 만료일 갱신 (`ScheduleRenewalModal`)**: 기존 만료일 이후 날짜로만 연장 확정(`POST /api/v1/schedule-items/{id}/renewal`)
* **낙관적 버전 관리 및 409 충돌 복구**: 수정·갱신·삭제 시 `expectedVersion`을 전송하며, `409 ERR_SCHEDULE_VERSION_CONFLICT` 시 모달을 닫지 않고 목록을 재조회해 사용자 편집값과 서버 최신 상태를 비교·재제출 지원

### 제외 대상 (Non-goals)
* 은행/카드사 자동 금융 스크래핑 및 다중 사용자 공유 캘린더

---

## 3. 유스케이스 및 사용자 흐름 (Use Cases)

* **UC-01 (유형별 목록·합계 조회)**: 탭 전환 또는 페이지 이동 시 `GET /api/v1/schedule-items?page=&limit=&scheduleType=`을 조회하고, `GET /api/v1/management/summary`로 월 환산 합계를 병렬 조회합니다.
* **UC-02 (일정 등록·수정)**: 등록/수정 모달에서 유형별 필수 필드를 검증하고 `POST`/`PATCH` 실행 후 필요 시 `management/summary`를 재조회합니다.
* **UC-03 (409 버전 충돌 비교 및 재저장)**: 수정 또는 만료 갱신 중 `409 ERR_SCHEDULE_VERSION_CONFLICT` 발생 시(단건 GET 미존재로 목록 재조회 수행) 사용자가 작성 중인 입력값을 모달에 그대로 보존한 채 서버 최신 항목(`version`, `title`, `baseDate`, `amountKrw`)을 비교 표시하고, **"내 편집값으로 최신 버전(vN)에 재저장"** 또는 **"서버 최신값 불러오기"**를 제공합니다.
* **UC-04 (고정 만료 갱신 및 삭제)**: 만료 갱신은 `expectedVersion`과 기존 만료일보다 뒤인 `newDate`를 전송하며, 삭제는 확인 모달 후 `?expectedVersion=` 쿼리를 포함해 삭제합니다.

---

## 4. 클라이언트 상태 및 데이터 흐름 (State & Data Flow)

* **비동기 및 세대 격리**: React 로컬 상태 + `AbortController` + `sessionGeneration` 가드로 계정/역할 전환 및 로그아웃 시 이전 요청·응답을 무효화합니다.
* **서버 파생 필드 존중**: 목록 응답 `{ id, definition, targetDate, daysDifference, status, version }`에서 편집 폼 입력은 `definition`을 사용하고, 목록 카드·상태 배지는 서버가 계산한 `targetDate`, `daysDifference`, `status`를 표시합니다.
* **GUEST 모드**: `GET /api/v1/samples/management` 초기 1회 하이드레이션 후 `GuestSandboxStore`에서 CRUD·월 합계 계산·만료 갱신을 인메모리 처리합니다.

---

## 5. API 연동 규격 (API Integration)

모든 경로 앞에 `/api/v1`을 사용합니다 (OWNER 전용, `credentials: 'same-origin'`).

* `GET /api/v1/schedule-items?page=&limit=&scheduleType=` → `200 { items, meta }`
* `POST /api/v1/schedule-items` (`ScheduleWrite`) → `201 ScheduleItem`
* `PATCH /api/v1/schedule-items/{id}` (`{ expectedVersion, ...changedFields }`, `scheduleType` 불변) → `200 ScheduleItem`
* `DELETE /api/v1/schedule-items/{id}?expectedVersion=` → `204`
* `POST /api/v1/schedule-items/{id}/renewal` (`{ expectedVersion, newDate }`) → `200 ScheduleItem`
* `GET /api/v1/management/summary` → `200 { monthlyTotalKrw }`
* (알림함 연동 감사) `GET /api/v1/catchup/audit?page=&limit=` → `200 { items, meta }` ([notifications.md](./notifications.md) 참조)

---

## 6. 에러 핸들링 및 사용자 피드백 (Error Handling)

* **409 버전 충돌 (`ERR_SCHEDULE_VERSION_CONFLICT`)**:
  * 모달 유지 + 사용자 입력값 보존 + 목록 자동 재조회로 최신 서버 상태 비교 표시
  * 카드의 일시중지/활성화 토글 충돌 시 경고 토스트와 함께 목록 재조회
  * 삭제 충돌 시 모달 닫고 경고 토스트 + 목록 재조회
* **입력 유효성 검증**: 빈 제목/카테고리, 음수 금액, 만료일보다 이전/같은 갱신 날짜 입력 시 인라인 필드 오류 표시 후 전송 차단
* **요약 카드 장애 격리**: `management/summary` 실패 시 목록과 별개로 요약 카드에만 독립 재시도 UI 표시
