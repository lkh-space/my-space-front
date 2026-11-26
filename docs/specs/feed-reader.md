---
status: implemented
owner: "@bob (Keunhyeok Lim)"
last-updated: 2026-11-26
---

# 피드 리더 화면 및 인터랙션 사양서 (Feed Reader Specification)

## 1. 개요 (Summary)

`공간 › 피드 리더 (/spaces/feeds)`는 기술 블로그 및 웹사이트의 RSS/Atom 피드를 등록하고, 최신 아티클을 수집해 읽기 친화적인 본문으로 열람하며, 관심 키워드 가중치 및 제외 규칙으로 노이즈를 필터링하는 피드 애그리게이터 화면입니다.

UI는 [`DESIGN.md`](../../DESIGN.md)(Clean Light Mode)를 준수하며, 백엔드 v2 API 규격은 [`backend-v2-integration.md §4`](../../backend-v2-integration.md)를 따릅니다.

---

## 2. 목표 및 제외 대상 (Goals / Non-goals)

### 목표 (Goals)
* 상단 출처·읽음·분류 필터 바 + 좌측 아티클 목록 / 우측 본문 리더 2열 구조 (모바일 목록/리더 전환 지원)
* 커서 기반 페이지네이션 및 **동일 `snapshotAt` 기준 '모두 읽음(`POST /api/v1/feed-items/read-all`)'** 지원
* 단일 `키워드 필터 설정` 팝업(`?modal=keyword-filter`) 및 `구독 출처 관리` 모달(`?modal=feed-sources`)
* 본문 추출 실패(`contentStatus: 'FAILED'`) 시 요약문 및 안전 검사된 원문 새 탭 링크 제공

### 제외 대상 (Non-goals)
* 소셜 미디어(Twitter, LinkedIn) 직접 크롤링
* 상용 유료 구독 관리 및 AI 요약 생성

---

## 3. 유스케이스 및 사용자 흐름 (Use Cases)

* **UC-01 (피드 목록·본문 조회)**: 필터·출처 조건으로 목록을 조회한 뒤 첫 응답의 `snapshotAt`과 `meta.nextCursor`를 유지하며 추가 페이지를 로드합니다. 글 선택 시 `GET /api/v1/feed-items/{id}`로 상세 본문을 읽고 미읽음이면 `PATCH /api/v1/feed-items/{id}/read`를 명시 호출합니다.
* **UC-02 (모두 읽음 일괄 처리)**: 첫 목록 응답의 `snapshotAt`과 현재 활성 필터(`sourceId`, `classification`, `isStarred`, `tag` 중 사용 값만)를 `POST /api/v1/feed-items/read-all`로 전송합니다(`cursor`, `limit`, `isRead` 제외). 필터 전환/새로고침 시 이전 `snapshotAt`과 커서를 초기화하여 필터 변경 직전 스냅샷 혼선을 방지합니다.
* **UC-03 (관심·제외 키워드 규칙 관리)**: `INCLUDE`(가중치 `1~10`) 또는 `EXCLUDE`(가중치 `0`) 규칙을 등록·수정·삭제하면 서버 재분류 결과에 맞춰 첫 페이지(`snapshotAt` 갱신)부터 다시 조회합니다.
* **UC-04 (구독 출처 관리 및 수동 수집)**: RSS 출처 등록, 활성/중지 토글, 삭제 및 수동 수집 요청(`202 { jobId, status }`) 후 출처 목록과 글 목록을 재조회합니다.

---

## 4. 화면 및 UI 상태 매트릭스

* **Loading**: 좌측 목록 및 우측 리더 영역 스켈레톤 UI 표시
* **Empty**: 필터 조건에 맞는 글이 없을 때 필터 초기화 및 구독 출처 관리 버튼 제공
* **Error**: 목록 조회 실패 시 `StateView(kind="error")` 및 다시 시도 버튼 표시, 변경 작업 실패 시 토스트 오류 안내
* **GUEST 모드**: `GET /api/v1/samples/feeds` 초기 1회 하이드레이션 후 `GuestSandboxStore`에서 인메모리 분류·읽음·별표·규칙 처리 (개인 피드 API 호출 없음)

---

## 5. 클라이언트 상태 및 데이터 흐름 (State & Data Flow)

* **비동기 및 세대 격리**: 외부 캐싱 라이브러리 없이 React 로컬 상태 + `AbortController` + `sessionGeneration` 가드로 구현되어 계정/역할 전환 및 로그아웃 시 이전 세대의 늦은 응답을 폐기합니다.
* **커서 및 스냅샷 관리**: 필터 변경·재조회 시 `snapshotAt`, `nextCursor`, `hasMore`를 즉시 초기화하고, 첫 응답의 `snapshotAt`이 확정되기 전에는 일괄 읽음(`모두 읽음`)을 비활성화합니다. `classification` 생략 시 서버는 `EXCLUDED`를 숨기며, 숨김 글 조회는 `classification=EXCLUDED`를 사용합니다.
* **URL 쿼리 동기화**: `?feedId=`, `?filter=all|unread|starred`, `?view=default|priority|excluded`, `?tag=`, `?modal=keyword-filter|feed-sources`를 URL 쿼리와 동기화합니다.

---

## 6. API 연동 규격 (API Integration)

모든 경로 앞에 `/api/v1`을 사용합니다 (OWNER 전용, `credentials: 'same-origin'`).

* **구독 출처**:
  * `GET /api/v1/feed-sources?page=&limit=` (`{ items, meta }`)
  * `POST /api/v1/feed-sources` (`{ url }`) → `201 FeedSource`
  * `PATCH /api/v1/feed-sources/{id}` (`{ isActive }`) → `200 FeedSource`
  * `DELETE /api/v1/feed-sources/{id}` → `204`
  * `POST /api/v1/feed-sources/{id}/sync` → `202 { jobId, status }`
* **피드 글**:
  * `GET /api/v1/feed-items?cursor=&limit=&sourceId=&classification=&isStarred=&isRead=&tag=&snapshotAt=` (`{ items, meta: { nextCursor, hasMore }, snapshotAt }`)
  * `GET /api/v1/feed-items/{id}` → `200 FeedItem`
  * `PATCH /api/v1/feed-items/{id}/read` (`{ isRead }`) → `200 FeedItem`
  * `PATCH /api/v1/feed-items/{id}/star` (`{ isStarred }`) → `200 FeedItem`
  * `POST /api/v1/feed-items/read-all` (`{ snapshotAt, sourceId?, classification?, isStarred?, tag? }`) → `200 { updatedCount, snapshotAt }`
* **키워드 규칙**:
  * `GET /api/v1/feed-filter-rules?page=&limit=` (`{ items, meta }`)
  * `POST /api/v1/feed-filter-rules`, `PUT /api/v1/feed-filter-rules/{id}` (`{ keyword, ruleType, weight, isActive }`)
  * `DELETE /api/v1/feed-filter-rules/{id}` → `204`

---

## 7. 에러 핸들링 및 사용자 피드백 (Error Handling)

* 유효하지 않은 RSS URL 또는 중복 출처/키워드(`409`) 발생 시 모달 인라인 에러 표시
* `contentStatus === 'FAILED'` 또는 본문 미존재 시 원문 추출 제한 안내 콜아웃과 요약문·외부 안전 링크(`http:`/`https:` 검증) 제공
* 읽음/별표/일괄 읽음/목록 추가 로드 실패 시 오류 토스트 노출

---

## 8. 오픈 질문 (Open Questions)

* 없음 (`read-all` 및 `snapshotAt` v2 계약 확정 및 구현 완료).
