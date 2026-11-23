---
status: implemented
owner: "@bob (Keunhyeok Lim)"
last-updated: 2026-11-23
---

# 관리(일정·결제) 화면 및 인터랙션 사양서 (Schedule Manager Specification)

## 1. 개요 (Summary)
`공간 › 관리 (SCR-030)`는 일상과 개발 업무에서 반복되는 중요한 일정을 공통 날짜 모델 3유형(정기 결제, 고정 만료일, 단일 날짜 D-day)으로 일관되게 등록·관리하고, 월간 예상 지출 합계와 다가오는 D-day를 한눈에 모니터링하는 화면이다.

## 2. 목표 및 제외 대상 (Goals / Non-goals)
- **목표 (Goals)**:
  - 상단 3 KPI 카드(월 구독 합계, 가장 가까운 만료, 가까운 D-day) 및 4종 유형 탭(`전체 | 정기 결제 | 만료 | D-day·기념일`) 분할 뷰
  - 정기 결제 탭: 서비스명, 결제 주기(월/연), 결제 수단, 금액, 결제일 및 월 합산 금액 통계 카드
  - 고정 만료일 탭: 도메인, 자격증, 신분증, 계약 만료일 및 새 만료일 입력 갱신(`renewal`) 처리
  - 단일 날짜 탭: D-day 카운트다운(D-5, D+10) 및 매년 반복 기념일 관리
  - 일정 등록/편집 모달 다이얼로그 (`?modal=schedule-form`)
- **제외 대상 (Non-goals)**:
  - 은행/카드사 자동 금융 스크래핑 (개인정보 보호를 위해 직접 수기 관리 방식 채택)
  - 복잡한 다중 사용자 캘린더 공유

## 3. 유스케이스 및 사용자 흐름 (Use Cases)
- **UC-01 (유형별 일정 목록 조회)**: 사용자가 상단 탭(`전체 | 정기 결제 | 만료 | D-day·기념일`)을 전환하면 해당 유형의 일정 목록과 상단 3 KPI 카드 요약 지표가 즉각 갱신된다.
- **UC-02 (새 일정 등록)**: 우측 상단 '+ 새 항목 추가' 버튼을 누르면 모달이 열리며, 유형 선택에 따라 동적 입력 필드(결제 금액, 주기 등)가 노출되고 등록 완료 시 목록에 즉각 반영된다.
- **UC-03 (만료일 갱신)**: 도메인이나 SSL 인증서 등 고정 만료 항목에서 '갱신 완료(새 만료일 입력)' 액션을 실행하면 입력된 새 만료일로 업데이트된다.
- **UC-04 (D-day 확인)**: 목표일 기준 잔여 일수(D-day)가 색상 배지(만료 임박은 위험/주의 시맨틱 강조)로 표시된다.

## 4. 화면 및 컴포넌트 요구사항 (UI / Component Specs)
- **상단 3 KPI 요약 카드**:
  - 카드 1: **월 구독 합계** (연간 환산액 포함 월 정기 결제 예상 금액, 예: `57,900원 / 월`)
  - 카드 2: **가장 가까운 만료** (임박 도메인/인증서 및 즉시 갱신 링크)
  - 카드 3: **가까운 D-day** (목표 일정명, 일자 및 남은 일수)
- **탭 내비게이션**: `전체`, `정기 결제`, `만료`, `D-day·기념일` (Figma `SCR-030` 탭 컴포넌트 적용)
- **그룹별 카드 리스트**: 항목명, 카테고리 태그, 금액/날짜, D-day 상태 배지, 수정/삭제/갱신 액션 버튼

## 5. 클라이언트 상태 및 데이터 흐름 (State & Data Flow)
- **TanStack Query 키**: `['schedules', type]`, `['schedules', 'summary']`
- **캐시 무효화**: 일정 생성, 수정, 갱신, 삭제 시 해당 유형 목록 및 상단 요약 쿼리 즉시 무효화
- **방문자 샌드박스**: 데모 사용자의 경우 `GuestSandboxStore.schedules`에서 임시 등록 및 수정 처리

## 6. API 연동 규격 (API Integration)
백엔드 기준 계약([BE-003](../../../../my-space-docs/backend/be-003-api-spec.md))과 일치시킨다:
- `GET /api/v1/schedule-items?type=:type`: 정기 결제·고정 만료·D-day 일정 목록 조회 (`listScheduleItems`)
- `GET /api/v1/management/summary`: 활성 정기 결제 월 환산 합계 요약 조회 (`getManagementSummary`)
- `POST /api/v1/schedule-items`: 새 일정 생성 (`createScheduleItem`)
- `PATCH /api/v1/schedule-items/{id}`: 유형별 일정 필드 수정 (`updateScheduleItem`)
- `POST /api/v1/schedule-items/{id}/renewal`: 고정 만료의 새 만료일 입력 갱신 (`confirmRenewal`)
- `DELETE /api/v1/schedule-items/{id}`: 일정 및 대기 알림 삭제 (`deleteScheduleItem`)

## 7. 에러 핸들링 및 사용자 피드백 (Error Handling)
- 과거 날짜 입력 시 폼 유효성 안내 ("만료일은 오늘 이후 날짜여야 합니다.")
- 금액 필드에 음수 또는 비숫자 입력 차단
- 삭제 시 파괴적 행동 확인 모달 노출 후 처리

## 8. 오픈 질문 (Open Questions)
- 현재 없음
