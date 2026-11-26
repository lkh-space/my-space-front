---
status: review
owner: Codex
last-updated: 2026-11-26
---

# 프런트엔드용 백엔드 v2 연동 명세

웹 화면이 사용하는 제품 API는 **동일 출처의 `/api/v1`** 아래에 있다. 노트 저장의 성공 기준은 서버가 돌려준 새 버전이고, AI 답변의 성공 기준은 스트림의 `done` 이벤트다. 화면은 각각 이 시점에 저장 완료와 답변 완료를 표시한다.

이 문서는 프런트 `c3537ee`, 백엔드 `0eb6bcd`, 기준 문서 `dfd8fae`를 대조한 연동 안내서다. 요청 필드의 타입·필수 여부·열거값과 상태별 응답의 원본은 OpenAPI 3.1.1 문서(`info.version = 2.0.0-review`)다. 아래 표의 스키마명은 원본의 `components.schemas`에서 찾을 수 있다. [OpenAPI 원본](../my-space-docs/backend/openapi.yaml) · [API 설계 규칙](../my-space-docs/backend/be-002-api-design-guide.md) · [오퍼레이션 색인](../my-space-docs/backend/be-003-api-spec.md)

## 1. 첫 요청과 공통 클라이언트

1. 앱 기동 시 `GET /api/v1/auth/me`를 호출한다. 응답은 예를 들어 `{"username":"demo","displayName":"체험 사용자","role":"GUEST"}`이다. `role`이 확인된 뒤에 해당 공간의 요청을 시작한다.
2. `OWNER`는 개인 공간을 조회·수정한다. `GUEST`는 로그인한 체험 계정이다. 허용된 서버 기능은 신원 확인, 샘플 조회, 공휴일 조회, PDF 임시 처리다. 체험용 노트·피드·일정 변경과 AI 응답은 브라우저 메모리에서 처리한다. 샘플은 `{space,sampleVersion,data}`의 `data`를 복제한다. SPA 이동 동안 유지하고 초기화·새로고침·탭 종료 때 폐기한다.
3. 모든 호출에 같은 출처의 상대 URL과 `credentials: 'same-origin'`을 사용한다. 쿠키와 `Origin`은 브라우저가 설정한다. 사용자·권한·내부 인증 헤더는 프록시와 서버가 관리한다. 로컬에서는 Vite가 `/api/v1/ai/*`를 AI 앱으로, 나머지 `/api/v1/*`를 API 앱으로 프록시한다. 양쪽 백엔드의 `WEB_ORIGIN`은 브라우저 주소의 스킴·호스트·포트와 일치해야 한다.
4. 개인 캐시 키에 `username`, `role`, 세션 세대를 포함한다. 로그아웃·401·계정/역할 전환 시 실행 중인 요청과 SSE를 취소하고 개인 캐시·샘플을 비운다. 이전 세대에서 늦게 도착한 응답도 폐기한다. 인증 API·개인 첨부·다운로드는 Service Worker 캐시에서 제외한다. [인증 계약](../my-space-docs/backend/be-004-authn-authz.md) · [방문자 ADR](../my-space-docs/architecture/adr/adr-0007-visitor-browser-state.md) · [프런트 상태 격리](../my-space-docs/frontend/fe-005-state-management.md)

| 응답 또는 형식 | 클라이언트 처리 |
|---|---|
| JSON 객체 | `response.ok` 확인 후 JSON 파싱. `201`은 생성 결과, `202`는 비동기 접수 결과다. `204`는 본문 없이 완료한다. |
| 페이지 목록 | `{items,meta:{currentPage,limit,totalCount,totalPages}}`. `page`는 1부터, `limit` 기본 20·최대 100. |
| 커서 목록 | `{items,meta:{nextCursor,hasMore}}`. 기본 30·최대 100. 처음은 커서 생략, 다음은 서버가 준 값을 그대로 전달한다. 마지막은 `nextCursor: null`. 필터가 바뀌면 첫 페이지부터 요청한다. |
| 고정 목록 | 폴더·태그·리비전·검색 결과는 `{items:[…]}`다. 폴더는 평면 목록이며 `parentId`로 트리를 만든다. |
| 날짜·금액 | 시각은 UTC ISO 8601, 달력 날짜는 `YYYY-MM-DD`, 업무 날짜 경계는 `Asia/Seoul`이다. 금액은 정수 원(KRW)이다. |
| multipart·파일 | 업로드는 `FormData`로 보내고 `Content-Type`의 boundary는 브라우저에 맡긴다. 다운로드는 오류 여부 확인 후 `blob()`으로 읽고, 파일명은 `Content-Disposition`에서 읽는다. |

### 오류를 화면에 반영하는 방법

HTTP 오류의 형식은 `application/problem+json`이다. `status`, `code`, `detail`을 읽고, `invalidParams`가 있으면 각 `{name,reason}`을 해당 입력에 붙인다. 문의용 `traceId`는 있을 때 표시한다. 프록시에서 JSON 없이 401/403이 올 때에도 HTTP 상태로 처리한다. [오류 코드 전체 목록](../my-space-docs/backend/be-013-error-handling.md) · [공통 요청 헬퍼](apps/web/src/shared/api/client.ts)

| 상태·코드 | 화면에서 할 일 |
|---|---|
| 401 / 403 | 401은 개인 상태 정리 후 로그인 흐름으로 이동한다. `ERR_AUTH_FORBIDDEN`은 권한 안내, `ERR_AUTH_ORIGIN_REJECTED`는 출처 설정 오류로 표시한다. 두 403은 자동 로그인·재전송 대상에서 제외한다. |
| 404 | 삭제됐거나 접근할 수 없는 항목으로 안내하고 목록을 새로 조회한다. |
| 409 | 노트·일정의 버전 충돌은 사용자의 편집 내용을 보존하고 최신 상태와 비교한다. 중복 제목·폴더·출처·키워드는 해당 입력에 표시한다. 멱등 키 관련 충돌은 3절을 따른다. |
| 400 / 413 / 422 | 입력값, 파일 개수·용량, 범위 또는 암호를 수정한 뒤 재실행한다. 단순 재시도는 같은 오류를 반복한다. |
| 429 / 502 / 503 / 504 | 외부 공급자 오류, 처리 한도, 시간 초과로 구분한다. 입력을 유지하고 `Retry-After`가 있으면 대기한다. AI 생성이나 파일 전송의 재실행은 사용자가 결정한다. |

## 2. 홈·인증·공휴일

아래 모든 화면별 표에서 **경로 앞에 `/api/v1`을 붙인다.** 입력 열의 `?`는 선택 필드다. `query`는 URL 쿼리, `header`는 헤더, `form`은 multipart, `JSON`은 JSON 본문이다. 별도 표시가 없는 제품 API는 OWNER 전용이다.

| 메서드·경로 | 용도 | 입력 | 성공 응답 |
|---|---|---|---|
| `GET /auth/me` | 현재 인증 사용자 · GUEST 허용 | `—` | 200 · Identity |
| `GET /samples/{space}` | 읽기 전용 체험 샘플 · GUEST 허용 | `—` | 200 · SampleData |
| `GET /home/summary` | 소유자별 공간 요약 | `query sections?` | 200 · HomeSummary |
| `GET /holidays` | 한국 공휴일 캐시 · GUEST 허용 | `query year` | 200 · Holidays |

홈 `/`에서 `sections`를 생략하면 전체 카드를 받는다. 허용 키는 `upcomingSchedules`, `overdueSchedules`, `monthlyTotalKrw`, `unreadPriorityFeedCount`, `recentDocuments`, `unreadNotifications`다. HTTP 200에서도 카드마다 `{status:"SUCCESS",data}` 또는 `{status:"ERROR",error}`가 온다. 빈 배열·0은 정상 데이터다. 특정 카드만 재시도할 때는 예를 들어 `/api/v1/home/summary?sections=recentDocuments,monthlyTotalKrw`를 호출하고 두 카드만 교체한다.

샘플 `space` 값은 `home | notes | feeds | management | ai`다. 노트 샘플의 `data.folders`와 `data.tags`는 각각 `{items}`이고 `data.documents`는 배열이다. 공휴일은 `year`(1900~9999)를 보내면 `{year,countryCode,items:[{date,name}],fetchedAt,stale}`를 반환한다. `stale:true`이면 캐시 기준임을 표시하고, `503 ERR_HOLIDAY_UNAVAILABLE`이면 정확한 영업일 계산을 보류한다.

## 3. 노트·첨부·검색

| 메서드·경로 | 용도 | 입력 | 성공 응답 |
|---|---|---|---|
| `GET /folders` | 폴더 트리 구성용 전체 목록 | `—` | 200 · Folders |
| `POST /folders` | 폴더 생성 | `JSON FolderInput` | 201 · Folder |
| `PATCH /folders/{id}` | 폴더 이름·부모 변경 | `JSON FolderPatch` | 200 · Folder |
| `DELETE /folders/{id}` | 자식 폴더·문서를 루트로 이동 후 폴더 삭제 | `—` | 204 · 본문 없음 |
| `GET /tags` | 소유자 태그 목록 | `—` | 200 · Tags |
| `GET /documents` | 문서 목록 | `query page?, limit?, folderId?, tag?` | 200 · Documents |
| `POST /documents` | 노트 저장 | `header Idempotency-Key` / `JSON DocumentWrite` | 201 · SaveResult |
| `GET /documents/{id}` | 노트 본문 조회 | `—` | 200 · DocumentDetail |
| `PUT /documents/{id}` | 새 리비전으로 저장 | `header Idempotency-Key` / `JSON DocumentUpdate` | 200 · SaveResult |
| `DELETE /documents/{id}` | 노트 삭제 및 삭제 색인 이벤트 기록 | `query expectedVersion` | 204 · 본문 없음 |
| `GET /documents/{id}/revisions` | 리비전 목록 | `—` | 200 · Revisions |
| `GET /documents/{id}/revisions/compare` | 두 리비전 비교 원문 | `query fromVersion, toVersion` | 200 · RevisionComparison |
| `GET /documents/{id}/revisions/{version}` | 과거 리비전 본문 | `—` | 200 · RevisionDetail |
| `POST /documents/{id}/revisions/{version}/restore` | 선택 리비전으로 새 버전 생성 | `header Idempotency-Key` / `JSON VersionInput` | 200 · SaveResult |
| `POST /assets` | 노트 이미지 업로드 | `form AssetUpload` | 201 · Asset |
| `GET /assets/{id}` | 본인 노트 첨부 조회 | `—` | 200 · image/png, image/jpeg, image/webp |
| `GET /documents/{id}/export` | 노트 파일 내보내기 | `query format` | 200 · text/markdown, application/pdf |
| `GET /notes/search` | 소유자 노트 전문 검색 | `query q, limit?` | 200 · SearchHits |

**작성·수정.** 생성 시 루트 폴더는 `folderId:null`, 첨부·태그가 없으면 `assetIds:[]`, `tags:[]`를 명시한다. 쓰기의 `tags`는 이름 문자열 배열, 읽기의 `tags`는 `{id,name}` 배열이다. 편집을 시작할 때 상세의 `currentVersion`을 잡아 두고 수정·복원·삭제의 `expectedVersion`에 사용한다. 생성·수정·복원 성공 응답은 `{documentId,version}`이다. 이 값으로 상세와 목록을 갱신한다. 전문·벡터 검색은 비동기 색인이라 저장 직후 결과가 늦을 수 있다. [노트 쓰기 ADR](../my-space-docs/architecture/adr/adr-0008-note-write-consistency.md)

```ts
// OWNER가 새 노트를 저장할 때. 재시도 버튼도 이 key와 동일한 draft를 사용한다.
import { postJson } from './apps/web/src/shared/api/client';

const key = crypto.randomUUID();
const draft = { folderId: null, title: '회의 메모', body: '# 회의', tags: ['회의'], assetIds: [] };
const saved = await postJson<{ documentId: string; version: number }>(
  '/api/v1/documents', draft, { headers: { 'Idempotency-Key': key } },
);
```

- **재전송.** 생성·수정·복원·AI 답변의 노트 저장에는 작업마다 UUID `Idempotency-Key` 하나가 필요하다. 응답 유실이나 `ERR_REQUEST_IN_PROGRESS`이면 같은 본문·키로 재시도한다. 서버는 저장 완료 시점부터 24시간 동안 같은 요청에 기존 결과를 반환한다. 기한이 지나면 같은 키도 새 작업으로 처리될 수 있으므로 자동 재전송을 멈추고 문서 목록·리비전에서 저장 여부를 먼저 확인한다. `ERR_IDEMPOTENCY_MISMATCH`는 같은 키의 입력이 바뀌었다는 뜻이다. `ERR_NOTE_VERSION_CONFLICT`에서는 상세를 다시 읽고 사용자가 병합한 뒤 새 버전·새 키로 저장한다.
- **첨부.** `POST /assets`의 `file`에 이미지 한 개를 넣는다. 새 초안은 `documentId`를 생략하고 기존 문서는 해당 ID를 보낼 수 있다. 응답의 `url`을 마크다운에 넣고 그 리비전 본문이 참조하는 **모든** `assetId`를 중복 없이 보낸다. 읽기 계약에 명시된 MIME은 PNG·JPEG·WebP, 현재 업로드 한도는 파일당 10 MiB다. 상세 응답에는 `assetIds` 배열이 없으므로 재편집 시 기존 본문의 첨부 참조도 유지한다.
- **비교·복원·내보내기.** 비교는 `fromVersion`과 `toVersion`을 모두 보내 `from.body`와 `to.body`를 표시한다. 복원 경로의 버전은 복원 대상, 본문의 `expectedVersion`은 현재 버전이다. 복원하면 새 리비전이 생긴다. 내보내기는 `format=md` 또는 `format=pdf`를 지정한다. 저장 전 미리보기와 저장된 문서의 내보내기를 화면에서 구분한다.
- **검색.** 전문 검색은 `GET /notes/search?q=…`, AI 벡터 검색은 `POST /ai/search`다. 둘 다 `items[].{documentId,title,snippet,revision}`을 받아 클릭 시 `documentId`로 노트를 연다.

## 4. 피드·필터

| 메서드·경로 | 용도 | 입력 | 성공 응답 |
|---|---|---|---|
| `GET /feed-sources` | RSS 출처 목록 | `query page?, limit?` | 200 · FeedSources |
| `POST /feed-sources` | RSS 출처 등록 | `JSON FeedSourceInput` | 201 · FeedSource |
| `PATCH /feed-sources/{id}` | 출처 활성·중지 | `JSON FeedSourcePatch` | 200 · FeedSource |
| `DELETE /feed-sources/{id}` | 출처와 소속 글 삭제 | `—` | 204 · 본문 없음 |
| `POST /feed-sources/{id}/sync` | 출처 수집 작업 접수 | `—` | 202 · Job |
| `GET /feed-items` | 피드 글 목록 | `query cursor?, limit?, sourceId?, classification?, isStarred?, isRead?, tag?, snapshotAt?` | 200 · FeedItems |
| `GET /feed-items/{id}` | 피드 본문 및 추출 대체 결과 | `—` | 200 · FeedItem |
| `PATCH /feed-items/{id}/read` | 읽음 목표 값 설정 | `JSON ReadInput` | 200 · FeedItem |
| `PATCH /feed-items/{id}/star` | 북마크 목표 값 설정 | `JSON StarInput` | 200 · FeedItem |
| `GET /feed-filter-rules` | 키워드 규칙 목록 | `query page?, limit?` | 200 · FilterRules |
| `POST /feed-filter-rules` | 키워드 규칙 생성 | `JSON FilterRuleWrite` | 201 · FilterRule |
| `PUT /feed-filter-rules/{id}` | 키워드 규칙·가중치·활성 변경 | `JSON FilterRuleWrite` | 200 · FilterRule |
| `DELETE /feed-filter-rules/{id}` | 키워드 규칙 삭제 및 재평가 | `—` | 204 · 본문 없음 |
| `POST /feed-items/read-all` | 현재 필터의 피드 글 모두 읽음 | `JSON FeedReadAllInput` | 200 · FeedReadAllResult |

첫 목록 응답의 최상위 `snapshotAt`을 필터와 함께 보관한다. 다음 페이지 요청에는 **같은 필터, 같은 `snapshotAt`, 응답의 `meta.nextCursor`**를 사용한다. 필터 또는 목록을 새로 고칠 때 세 값을 다시 시작한다. `classification` 생략 시 `EXCLUDED`는 숨겨지고, 제외 목록은 `classification=EXCLUDED`로 조회한다. `matchedKeywords`는 배지용이다. 서버가 반환한 분류·점수·순서를 표시한다.

| 사용자 동작 | 요청과 후속 처리 |
|---|---|
| 수집·글 열기 | 수집 `202 {jobId,status}`는 접수다. 출처 목록의 `status`·`lastSuccessAt`와 글 목록을 다시 확인한다. 글 상세에서 `contentStatus=FAILED`이면 `summary`와 원문 `url`을 제공한다. 상세 조회로 새 본문이 캐시되어도 기존 분류·순위는 유지되며 다음 수집 성공 또는 규칙 변경 때 반영된다. |
| 읽음·별표 | PATCH 본문에 목표 값 `{"isRead":true}` 또는 `{"isStarred":false}`를 보낸다. 상세 열기에 따른 읽음 변경도 명시적으로 호출한다. |
| 현재 필터의 모두 읽음 | 첫 페이지가 돌려준 `snapshotAt`을 기준으로 필터의 `sourceId`, `classification`, `isStarred`, `tag` 중 사용한 값만 함께 POST한다. `cursor`, `limit`, `isRead`는 보내지 않는다. 응답은 `{updatedCount,snapshotAt}`이고 현재 화면에 로드되지 않은 일치 글도 포함한다. 목록과 홈의 미읽은 우선 글 수를 갱신한다. |
| 규칙 변경 | `keyword,ruleType,weight,isActive` 네 필드를 보낸다. `ruleType`은 `INCLUDE` 또는 `EXCLUDE`, `weight`는 `INCLUDE`일 때 1~10 사이의 정수이고 `EXCLUDE`일 때 0이다. 제외가 우선하며 정규화한 키워드 중복은 유형이 달라도 409다. 기존 글도 재분류되므로 첫 페이지부터 다시 조회한다. |

[피드 분류·캐시 규칙 BE-005](../my-space-docs/backend/be-005-domain-model-rules.md)

## 5. 일정·관리·알림

| 메서드·경로 | 용도 | 입력 | 성공 응답 |
|---|---|---|---|
| `GET /schedule-items` | 정기 결제·고정 만료·D-day 목록 | `query page?, limit?, scheduleType?` | 200 · Schedules |
| `POST /schedule-items` | 일정 생성 | `JSON ScheduleWrite` | 201 · Schedule |
| `PATCH /schedule-items/{id}` | 유형별 일정 필드 수정 | `JSON SchedulePatch` | 200 · Schedule |
| `DELETE /schedule-items/{id}` | 일정 및 대기 알림 삭제 | `query expectedVersion` | 204 · 본문 없음 |
| `POST /schedule-items/{id}/renewal` | 고정 만료의 새 만료일 입력 | `JSON RenewalInput` | 200 · Schedule |
| `GET /management/summary` | 활성 정기 결제 월 환산 합계 | `—` | 200 · ManagementSummary |
| `GET /notifications` | 인앱 알림 목록 | `query cursor?, limit?, isRead?` | 200 · Notifications |
| `PATCH /notifications/{id}/read` | 알림 읽음 값 설정 | `JSON ReadInput` | 200 · Notification |
| `POST /notifications/read-all` | 현재 알림 전체 읽음 | `—` | 200 · CountResult |
| `GET /catchup/audit` | 소유자 범위 Catch-up 감사 기록 | `query page?, limit?` | 200 · CatchupExecutions |

일정 목록의 각 항목은 `{id,definition,targetDate,daysDifference,status,version}`이다. 편집 폼은 `definition`을 사용하고 달력·배지는 서버의 `targetDate`, `daysDifference`, `status`를 표시한다. 생성 시 아래의 공통 필드와 유형에 해당하는 필드만 보낸다.

| `scheduleType` | 유형별 필수 필드 | 공통 필수 필드 |
|---|---|---|
| `RECURRING_PAYMENT` | `amountKrw`, `cycleUnit`(`WEEK`·`MONTH`·`YEAR`), `cycleInterval` | `title`, `category`, `baseDate`, `daysBefore`, `isActive` |
| `EXPIRATION` | 추가 필드 없음 | 위와 동일 |
| `SINGLE_DATE` | `annualRepeat`(boolean) | 위와 동일 |

- **변경·갱신.** PATCH는 `expectedVersion`과 변경 필드를 최소 하나 보낸다. 기존 유형은 고정이다. 고정 만료일은 `POST /schedule-items/{id}/renewal`에 `{"expectedVersion":3,"newDate":"2027-03-31"}`처럼 기존 만료일보다 뒤인 날짜를 보낸다. 삭제는 `expectedVersion`을 쿼리에 넣는다. `ERR_SCHEDULE_VERSION_CONFLICT`이면 목록에서 해당 ID를 다시 읽어 편집값과 비교한다. 일정 단건 GET은 계약에 없다.
- **합계·알림.** 활성 정기 결제의 월 환산액은 `management/summary.monthlyTotalKrw` 응답값을 쓴다. 변경 후 일정 목록·관리 합계·관련 홈 카드를 다시 읽는다. 알림 클릭은 해당 `id`를 읽음 처리하고 `targetRoute`를 앱 내부 경로로 해석한다. 알림 전체 읽음 응답은 `{count}`다. catch-up 감사 기록의 `FAILED`는 목록 조회 자체의 실패와 별도로 표시한다.

## 6. AI 채팅·음성·RAG

| 메서드·경로 | 용도 | 입력 | 성공 응답 |
|---|---|---|---|
| `POST /ai/chat/stream` | 텍스트 질문 SSE | `JSON TextChatInput` | 200 · text/event-stream |
| `POST /ai/voice/stream` | PTT 음성 질문 SSE | `form VoiceInput` | 200 · text/event-stream |
| `POST /ai/chat/interrupt` | 본인 추론 중단 | `JSON InterruptInput` | 200 · InterruptResult |
| `POST /ai/search` | 소유자 문서 벡터 검색 | `JSON RagInput` | 200 · VectorHits |
| `GET /ai/sessions` | 대화 세션 목록 | `query page?, limit?` | 200 · ChatSessions |
| `GET /ai/sessions/{id}/messages` | 대화 메시지 목록 | `query cursor?, limit?` | 200 · ChatMessages |
| `POST /ai/messages/{id}/save-to-markdown` | 완료된 본인 AI 응답을 노트로 저장 | `header Idempotency-Key` / `JSON SaveMessageInput` | 201 · SaveResult |

새 텍스트 대화는 `POST /api/v1/ai/chat/stream`에 `{"requestId":"9b3145da-ac8e-4e31-9c97-f74558f59c41","sessionId":null,"text":"회의 노트를 찾아줘","useRag":true}` 형태로 보낸다. `requestId`는 **질문마다 새로 생성한 UUID**다. 첫 `start`에서 서버가 만든 `sessionId`를 저장하고 후속 질문에는 그 값을 보낸다. 음성은 `/ai/voice/stream`으로 `FormData`를 보내며 `audio` 한 파일, `requestId`, `useRag` 문자열 `"true"` 또는 `"false"`가 필요하다. 새 음성 대화의 `sessionId`는 생략하고 후속 대화에만 UUID를 넣는다. 현재 음성 파일 한도는 20 MiB, MIME은 `audio/*`다.

두 요청 모두 POST이므로 `fetch`로 보내고 `Accept: text/event-stream`을 지정한다. HTTP 실패는 Problem으로 처리한다. HTTP 200이면서 `Content-Type`이 `text/event-stream`일 때만 `response.body`를 읽는다. UTF-8 디코더와 남은 버퍼를 청크 사이에 유지하고, 빈 줄로 **완성된 프레임**을 분리한 뒤 `event:` 이름과 `data:`의 JSON을 읽는다. 한 청크에 여러 프레임이 오거나 한글·JSON이 두 청크에 걸칠 수 있다.

| 이벤트 | `data` 필드 | 화면 처리 |
|---|---|---|
| `start` | `requestId, sessionId, messageId` | 질문·세션·생성 중인 답변의 식별자를 연결한다. |
| `transcript` | `text` | 음성 질문의 전사 결과를 표시한다. |
| `token` | `token` | 문자열 전체를 순서대로 덧붙인다. 여러 토큰이 묶여 올 수 있다. |
| `audio` | `chunk, mimeType` | base64 청크를 순서대로 디코딩해 음성 출력에 전달한다. |
| `done` | `messageId, totalTokens` | 완료 상태로 전환한다. 사용량을 알 수 없으면 `totalTokens`가 null일 수 있다. |
| `interrupt` | `requestId, reason` | 받은 텍스트를 유지하고 중단으로 표시한다. |
| `error` | `code, detail, requestId, traceId` | 오류를 표시하고 해당 답변의 서버 상태를 다시 읽는다. `requestId`는 질문을 식별하고 `traceId`는 서버 로그 추적에 사용한다. |

정상적인 연결은 `done`, `interrupt`, `error` 중 하나로 끝난다. 종료 이벤트 전에 EOF가 오면 메시지 목록을 다시 조회해 `streamStatus`로 복구한다. 새 세션에서 `start`까지 받지 못했다면 세션 목록부터 갱신한다. 자동 재연결로 같은 추론을 다시 시작하지 않는다. 사용자 중단 버튼은 `POST /ai/chat/interrupt`에 `{requestId}`를 보내며 완료와 경합할 때는 서버의 최종 상태를 채택한다. 노트 저장은 `role=ASSISTANT`이고 `streamStatus=COMPLETED`인 **답변의 messageId**에 `{title,folderId}`와 별도 `Idempotency-Key`를 보낸다. [SSE 규약](../my-space-docs/backend/be-002-api-design-guide.md) · [백엔드 스트림 구현](../my-space-backend/apps/ai/src/chat/conversation-streams.service.ts)

## 7. PDF·로컬 도구

| 메서드·경로 | 용도 | 입력 | 성공 응답 |
|---|---|---|---|
| `POST /tools/pdf/inspect` | 서버 PDF 메타데이터 검사 · GUEST 허용 | `form PdfInput` | 200 · PdfInspection |
| `POST /tools/pdf/merge` | PDF 병합 · GUEST 허용 | `form PdfInput` | 200 · application/pdf |
| `POST /tools/pdf/split` | 범위 추출 PDF · GUEST 허용 | `form PdfRangeInput` | 200 · application/pdf |
| `POST /tools/pdf/split/all` | PDF 낱장 ZIP · GUEST 허용 | `form SinglePdfInput` | 200 · application/zip |
| `POST /tools/pdf/unlock` | PDF 암호 해제 · GUEST 허용 | `form SinglePdfInput` | 200 · application/pdf |

비암호화 입력 총합이 **20 MiB 이하**이고 로컬 엔진이 지원하는 병합·분할은 브라우저에서 처리한다. 암호화 파일 포함, 20 MiB 초과 또는 로컬 엔진 미지원이면 처리 위치를 표시하고 사용자 실행 시 작업 전체를 서버로 보낸다. 파일당 최대 50 MiB, 합계 100 MiB, 최대 20개다. 손상 파일·잘못된 범위·한도 초과는 입력 단계에서 안내한다. DBML 변환, 개발·계산 도구, 이미지 처리에는 제품 API 호출이 없다. 공휴일이 필요한 계산은 2절의 조회를 사용한다. [도구 실행 ADR](../my-space-docs/architecture/adr/adr-0009-local-tool-execution-contract.md)

모든 PDF 작업은 **파일 한 개도 필드명이 `files`**다. 여러 파일은 같은 이름으로 반복 append한다. `passwords`를 보내면 입력 순서·개수가 일치해야 하고 암호 없는 자리에는 빈 문자열을 넣는다. 현재 서버는 배열을 JSON 문자열로 보낸 경우도 처리한다. 범위 필드명은 단수 `range`다. 예를 들어 암호화된 단일 파일의 범위 추출 요청은 다음과 같다.

```ts
import { downloadBlob } from './apps/web/src/shared/api/client';

async function downloadPages(file: File, password: string, signal: AbortSignal) {
  const form = new FormData();
  form.append('files', file);
  form.append('passwords', JSON.stringify([password]));
  form.append('range', '1-3,5');
  return downloadBlob('/api/v1/tools/pdf/split', form, 'split.pdf', { signal });
}
```

`inspect`는 `{items:[{index,name,pageCount,encrypted}]}`를 반환하고, `pageCount`는 null일 수 있다. 병합·범위 추출·암호 해제는 PDF, 낱장 분할은 ZIP이다. `ERR_PDF_PASSWORD_REQUIRED`는 암호 입력, `ERR_PDF_WRONG_PASSWORD`는 해당 암호 수정, `ERR_PDF_INVALID_RANGE`는 범위 수정으로 연결한다. 파일·비밀번호는 개인 캐시나 로그에 기록하지 않는다.

## 8. 기존 프런트에서 바꿀 지점

| 위치 | 현재 코드에서 확인한 차이와 연동 작업 |
|---|---|
| [노트 클라이언트](apps/web/src/entities/markdown/api/markdownApi.ts) | `/api/v1/markdown/*` 접두사, 배열 폴더, 상세 객체로 간주하는 저장 응답을 3절로 교체한다. 비교의 `targetVersion` 하나를 `fromVersion,toVersion`으로 바꾸고, 경로형 내보내기·`assets/upload`·검색 페이지 파라미터도 함께 교체한다. |
| [AI HTTP 클라이언트](apps/web/src/entities/ai/api/aiClient.ts) · [음성 훅](apps/web/src/entities/ai/hooks/useAiStream.ts) | 기존 세션 생성 POST, 배열로 읽는 세션 목록, WebSocket 음성 경로, 텍스트의 음성 URL 전송을 6절의 두 POST 스트림과 목록 봉투로 교체한다. EOF를 성공으로 보는 처리와 `audio_complete` 이벤트 의존도 제거한다. OWNER 연결 실패를 가짜 세션 생성으로 가리지 않는다. |
| [PDF 클라이언트](apps/web/src/entities/pdf/api/pdfApi.ts) · [공통 응답 타입](apps/web/src/shared/api/types.ts) | `/api/v1/pdf/*`를 `/api/v1/tools/pdf/*`로 교체하고, 단일 `file/password`, `split/range`, `ranges`를 7절 필드에 맞춘다. 검사 결과는 `items[index]`에서 읽는다. |
| [피드](apps/web/src/entities/feed/api/feedApi.ts) · [일정](apps/web/src/entities/schedule/api/scheduleApi.ts) · [알림](apps/web/src/entities/notification/api/notificationApi.ts) · [홈](apps/web/src/entities/home/api/homeApi.ts) | 기존 v2 호출을 기준으로 실제 응답을 연결한다. 피드 다음 페이지·모두 읽음의 동일 시점, 일정 충돌 후 재조회, 홈 카드별 재시도를 확인한다. |
| [버전 레지스트리](apps/web/src/entities/version/api/registry.ts) · [개발 프록시](apps/web/vite.config.mts) | 프런트는 자체 빌드 정보에도 `/version`을 쓰고, 백엔드는 서비스별 `/version`을 정의한다. 현재 레지스트리의 `/api/v1/version`, `/api/v1/ai/version`은 백엔드 OpenAPI 경로가 아니다. 배포 프록시에서 각 앱의 `/version`으로 연결되는지 확인한 뒤 별칭을 사용한다. |

백엔드 운영 경로는 `GET /health`(최소 생존 상태), `GET /version`(OWNER, `{version,gitSha,builtAt}`), `GET /docs`(개발 환경 OWNER 전용, 운영 404)이다. `POST /internal/v1/documents`는 AI 서비스가 노트를 저장할 때 쓰는 서버 간 경로다. 브라우저의 저장 버튼은 6절의 공개 메시지 저장 경로만 호출한다.

## 9. 연동 인수 조건

| 시나리오 | 관찰할 결과 |
|---|---|
| OWNER → 로그아웃 → GUEST | 이전 계정의 목록·늦게 도착한 응답이 사라진다. 게스트 편집·AI 체험 중에는 개인 쓰기·AI 요청이 발생하지 않고, 새로고침하면 샘플로 돌아온다. |
| 노트 저장 후 응답 유실 / 두 탭의 동시 편집 | 같은 키·본문 재시도에서 동일한 문서 ID와 버전을 받는다. 뒤늦은 편집은 409와 비교 화면으로 이어지며 사용자의 초안이 유지된다. 기존 첨부도 재저장 후 열린다. |
| 피드 두 페이지 사이에 신규 수집 / 홈 카드 하나 오류 | 기존 `snapshotAt`의 모두 읽음은 새 수집분에 영향을 주지 않는다. 카드 재시도 중에도 정상 카드는 계속 보인다. |
| 고정 만료일 갱신 / 공휴일 공급자 장애 | 현재 버전과 더 늦은 날짜로만 갱신된다. 공휴일 캐시가 오래됐으면 표시하고, 503이면 정확한 영업일 결과를 확정하지 않는다. |
| AI 정상 완료 / 중단 / 프록시 연결 단절 | 답변 상태가 각각 완료·중단·서버 재조회로 구분된다. SSE 오류에 추적 필드가 빠져도 안내가 보이고, 완료된 답변만 노트로 저장할 수 있다. |
| PDF 처리 경계 | 지원되는 비암호화 20 MiB 입력은 로컬, 이를 넘는 유효 입력은 사용자가 실행한 뒤 서버로 간다. 암호 오류를 고쳐 다시 요청할 수 있고 낱장 분할 결과는 ZIP으로 열린다. |
| 동일 출처 라우팅 | 스테이징에서 일반 API와 AI SSE가 각각 올바른 앱으로 가고 세션 쿠키가 전달된다. 브라우저에서 프런트·API·AI의 버전 응답을 구분할 수 있다. |

검증용 실제 백엔드 요청 예시는 [HTTP 계약 테스트](../my-space-backend/test/api/v2-http.e2e-spec.ts), [노트 생명주기 테스트](../my-space-backend/test/api/v2-note-lifecycle.e2e-spec.ts), [피드·일정 테스트](../my-space-backend/test/api/feed-catchup.e2e-spec.ts), [AI 대화 테스트](../my-space-backend/test/ai/chat.e2e-spec.ts)에 있다. 스테이징 주소와 프록시 별칭은 해당 배포 환경에서 확인한다.
