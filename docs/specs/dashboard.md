---
status: implemented
owner: Keunhyeok Lim
last-updated: 2026-11-26
---

# 대시보드 및 워크스페이스 셸 사양서 (Dashboard & Workspace Shell Specification)

## 1. 개요 (Summary)

`my-space`의 진입 화면인 **홈 대시보드 (`/`)**와 전체 애플리케이션의 고정 프레임인 **공통 워크스페이스 셸 (`ShellLayout`: `SideNavBar` + `Header` + `BottomNavBar`)**의 구조, 네비게이션 라우팅 및 홈 요약 카드 연동 규격을 정의합니다.

시각적 스타일링은 [`DESIGN.md`](../../DESIGN.md)(Clean Light Mode, `#F7F8FA` 캔버스 + `#FFFFFF` 카드 서피스 + `#2457D6` 코발트 액센트)를 준수하며, 홈 요약 API 규격은 [`backend-v2-integration.md §2`](../../backend-v2-integration.md)를 따릅니다.

---

## 2. 목표 및 제외 대상 (Goals / Non-goals)

### 목표 (Goals)
* **공통 셸 및 v2 라우트 구조 (`ShellLayout`)**:
  * 좌측 사이드바, 상단 헤더(브레드크럼, KR/EN 언어 전환, 시스템 버전 배지, 사용자 프로필/로그아웃, 알림 아이콘), 모바일 바텀 네비게이션
  * 현행 라우트: `/`(홈), `/spaces/notes/*`(노트), `/spaces/feeds/*`(피드), `/spaces/schedules/*`(일정·구독), `/spaces/ai/*`(AI), `/notifications`(알림함), `/tools/*`(도구 허브 및 15종 로컬/PDF 도구), `/guest`(체험 안내)
  * 구 `/pdf-tools`, `/dbml-tools`, `/docs/*`, `/ai/*` 경로는 현행 경로로 리다이렉트 호환 유지
* **홈 개인 공간 브리핑 (`HomeSummarySection` · `GET /api/v1/home/summary`)**:
  * 6개 요약 섹션(`upcomingSchedules`, `overdueSchedules`, `monthlyTotalKrw`, `unreadPriorityFeedCount`, `recentDocuments`, `unreadNotifications`) 표시
  * 카드별 `{ status: 'SUCCESS', data }` / `{ status: 'ERROR', error }` 독립 격리 및 실패한 카드만 `/api/v1/home/summary?sections=...`로 **부분 재시도**(기존 정상 카드 보존)
  * 빈 배열(`[]`)과 `0`은 정상 빈 상태로 렌더링
* **빠른 도구 실행 2×2 및 오프라인/장애 탄력성**:
  * 백엔드 장애나 비로그인 상태에서도 PDF 병합, 이미지 압축, Cron 생성기, 급여 계산기 및 전체 로컬 유틸리티 15종은 정상 진입·동작 유지
* **방문자 체험(`GUEST`) 격리**:
  * `/api/v1/home/summary`를 호출하지 않고 `GET /api/v1/samples/home`으로 1회 하이드레이션한 뒤 `GuestSandboxStore` 상태 기반 브리핑 계산

### 제외 대상 (Non-goals)
* 원격 서버 실시간 프로세스/메트릭 스트리밍 데몬

---

## 3. 유스케이스 및 사용자 흐름 (Use Cases)

| 유스케이스 ID | 액터 | 목표 | 주요 인터랙션 흐름 |
| :--- | :--- | :--- | :--- |
| `UC-F-D01` | OWNER | 홈 브리핑 전체 조회 | 1. `/` 진입 → 2. `GET /api/v1/home/summary` 호출 → 3. 최근 노트, 미열람 관심 피드 수, 미읽음 알림, 월 환산 구독 합계, 임박/만료 일정 표시 |
| `UC-F-D02` | OWNER | 개별 오류 카드 부분 재시도 | 1. 특정 섹션만 `status: 'ERROR'` 수신 → 2. 정상 카드는 유지되고 해당 카드에만 '다시 시도' 노출 → 3. 클릭 시 `?sections=<key>` 호출 후 해당 카드만 교체 |
| `UC-F-D03` | GUEST | 샌드박스 홈 브리핑 확인 | 1. `/` 진입 → 2. `/api/v1/samples/home` 하이드레이션(실패 시 시드 유지) → 3. `GuestSandboxStore` 기반 카드 표시 |
| `UC-F-D04` | 전체 | 빠른 도구 실행 | 백엔드 연결 여부와 무관하게 빠른 도구 2×2 및 `/tools/*` 유틸리티 진입 |

---

## 4. API 연동 규격 (API Integration)

* `GET /api/v1/home/summary` (OWNER 전용, `credentials: 'same-origin'`)
  * 선택 쿼리 `sections`: 콤마 구분 섹션 키(`upcomingSchedules`, `overdueSchedules`, `monthlyTotalKrw`, `unreadPriorityFeedCount`, `recentDocuments`, `unreadNotifications`)
  * `normalizeHomeSummaryResponse`는 응답에 실제로 포함된 섹션만 반환해 부분 재시도 병합 시 미요청 섹션이 `undefined`로 덮어씌워지는 것을 방지합니다.
  * `unreadNotifications.status === 'SUCCESS'` 시 헤더 알림 미읽음 인디케이터(`setOwnerHasUnreadNotifications`)를 세대(`sessionGeneration`)와 함께 동기화합니다.
* `GET /api/v1/samples/home` (GUEST 허용, 404/실패 시 번들 시드 유지)

---

## 5. 에러 핸들링 및 피드백 (Error Handling)

* 전체 `/home/summary` 요청 실패 또는 네트워크 장애 시 상단 경고 콜아웃 + '전체 다시 시도' 버튼을 표시하고 빠른 도구 그리드는 활성 유지
* 개별 섹션 오류 시 `SectionErrorInline`과 섹션별 '다시 시도' 제공
* 잘못된 경로(`*`) 진입 시 `NotFoundPage` 렌더링
