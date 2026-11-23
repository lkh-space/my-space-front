---
status: implemented
owner: "@bob (Keunhyeok Lim)"
last-updated: 2026-11-23
---

# 피드 리더 화면 및 인터랙션 사양서 (Feed Reader Specification)

## 1. 개요 (Summary)
`공간 › 피드 리더 (SCR-020)`는 기술 블로그 및 웹사이트의 RSS 피드를 등록하고, 최신 아티클을 수집하여 읽기 친화적인 본문(Readability)으로 열람하며, 관심 키워드 및 제외 규칙으로 노이즈를 필터링하는 피드 애그리게이터 화면이다.

## 2. 목표 및 제외 대상 (Goals / Non-goals)
- **목표 (Goals)**:
  - Figma `SCR-020` 확정 레이아웃 기준: 상단 소스·키워드 필터 바 + 좌측 아티클 목록 / 우측 Readability 본문 리더 2열 구조
  - '모두 읽음(Mark All Read)' 일괄 처리 액션
  - 단일 `키워드 필터 설정` 팝업(`?modal=keyword-filter`, 관심 가중치·제외 규칙·키워드 삭제 + 취소/`✕` 닫기) 및 `구독 출처 관리/RSS 추가` 모달(`?modal=feed-sources`, 삭제 확인 포함) 연동
  - 원문 새 탭 열기 및 오프라인 읽기 상태 캐싱
- **제외 대상 (Non-goals)**:
  - 소셜 미디어(Twitter, LinkedIn) 연동 (RSS/Atom 규격에 집중)
  - 상용 유료 구독 과금 기능

## 3. 유스케이스 및 사용자 흐름 (Use Cases)
- **UC-01 (피드 조회 및 본문 열람)**: 사용자가 상단 소스·키워드 필터 바에서 출처 또는 키워드를 선택하면 좌측 아티클 목록이 필터링되고, 카드를 클릭하면 우측 Readability 리더에 본문이 렌더링된다.
- **UC-02 (모두 읽음 일괄 처리)**: 상단 '모두 읽음' 버튼을 누르면 현재 선택된 채널(또는 전체 피드)의 모든 미열람 아티클이 읽음 상태로 즉시 변경된다.
- **UC-03 (관심 키워드 가중치 및 필터)**: `키워드 필터 설정` 팝업(`?modal=keyword-filter`)에서 관심 키워드와 가중치(`+1`~`+10`)를 등록·조정하면 일치하는 글이 우선 배치되고 강조 표시된다.
- **UC-04 (제외 키워드 숨김 및 삭제)**: 동일 `키워드 필터 설정` 팝업의 제외 키워드 영역에서 '채용', '광고' 등을 등록하면 목록에서 해당 글이 자동 숨김 처리되며, 기존 키워드는 같은 팝업 내에서 즉시 삭제할 수 있다. (상단 `✕`/하단 `취소` 또는 `저장하고 닫기`로 닫음)
- **UC-05 (구독 출처 관리 및 삭제 확인)**: `구독 및 키워드 관리` 또는 `RSS 피드 추가` 액션에서 출처 관리 모달(`?modal=feed-sources`)을 열어 새 RSS를 등록하거나 출처 삭제 시 확인을 거쳐 채널 및 수집 글을 제거한다.

## 4. 화면 및 컴포넌트 요구사항 (UI / Component Specs)
- **레이아웃**: 공통 2단 셸 우측 본문 영역에 **상단 소스·키워드 필터 바 + 좌측 아티클 목록 / 우측 Readability 본문 리더 2열 구조**를 배치한다. 모바일(375px)에서는 목록/본문 리더 1열 전환 및 바텀 시트 모달을 사용한다. (`SCR-020` 시안의 `요약 포인트` 박스는 `PRD-001` "AI 요약 미사용" 원칙에 따라 제거하거나 원문 리드 발췌로 한정한다.)
- **UI 상태 매트릭스**:
  - `Loading`: 피드 카드 형태의 스켈레톤 UI 6개 표시
  - `Empty`: "구독 중인 피드가 없습니다. 첫 RSS 피드를 추가해 보세요." + 피드 추가 버튼
  - `Filter Empty`: "선택한 키워드와 일치하는 글이 없습니다. 필터를 재설정해 보세요."
  - `Error`: 카드 내 "피드를 불러오지 못했습니다. [다시 시도]" 버튼

## 5. 클라이언트 상태 및 데이터 흐름 (State & Data Flow)
- **TanStack Query 키**: `['feeds', 'sources']`, `['feeds', 'items', { sourceId, filter, tag }]`, `['feeds', 'filter-rules']`
- **로컬 모달 상태**: URL 쿼리 파라미터(`?modal=keyword-filter`, `?modal=feed-sources`)로 바인딩하여 브라우저 뒤로 가기 시 자연스럽게 닫히도록 구성.
- **방문자 샌드박스 연동**: `isGuest = true`일 때는 `GuestSandboxStore`의 모의 피드 시드를 수정하며 백엔드로 요청을 보내지 않음.

## 6. API 연동 규격 (API Integration)
백엔드 기준 계약([BE-003](../../../../my-space-docs/backend/be-003-api-spec.md))과 일치시킨다:
- `GET /api/v1/feed-sources`: 등록된 RSS 피드 출처 목록 조회 (`listFeedSources`)
- `POST /api/v1/feed-sources`: 새 RSS 피드 URL 등록 (`createFeedSource`)
- `PATCH /api/v1/feed-sources/{id}`: 출처 활성/중지 토글 (`updateFeedSource`)
- `DELETE /api/v1/feed-sources/{id}`: 출처 및 소속 글 삭제 (`deleteFeedSource`)
- `POST /api/v1/feed-sources/{id}/sync`: 출처 수동 수집 작업 접수 (`syncFeedSource`)
- `GET /api/v1/feed-items`: 피드 글 목록 조회 (`listFeedItems`)
- `GET /api/v1/feed-items/{id}`: 피드 본문 및 Readability 추출 대체 결과 조회 (`getFeedItem`)
- `PATCH /api/v1/feed-items/{id}/read`: 읽음 목표 값 설정 (`markFeedItemRead`)
- `PATCH /api/v1/feed-items/{id}/star`: 북마크 목표 값 설정 (`toggleFeedItemStar`)
- `GET /api/v1/feed-filter-rules`, `POST /api/v1/feed-filter-rules`, `PUT /api/v1/feed-filter-rules/{id}`, `DELETE /api/v1/feed-filter-rules/{id}`: 관심/제외 키워드 규칙 CRUD

## 7. 에러 핸들링 및 사용자 피드백 (Error Handling)
- 유효하지 않은 RSS URL 입력 시 인라인 에러 ("유효한 RSS/Atom 피드 주소를 입력해 주세요.")
- 본문 추출 실패 시 RSS 원본 요약문 제공 및 `[원문 웹사이트 열기]` 버튼 강조
- 일괄 읽음 처리 실패 시 에러 토스트 출력 및 기존 읽음 상태 롤백(낙관적 업데이트 복원)

## 8. 오픈 질문 (Open Questions)
- 현재 `BE-003`에는 단건 읽음(`PATCH /api/v1/feed-items/{id}/read`)만 정의되어 있으므로, 상단 '모두 읽음 처리'를 위한 일괄 API(`markAllFeedItemsRead`)를 백엔드 계약에 추가할지 여부 확인 필요.
