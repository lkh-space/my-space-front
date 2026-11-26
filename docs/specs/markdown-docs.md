---
status: implemented
owner: Keunhyeok Lim
last-updated: 2026-11-26
---

# 마크다운 문서 스튜디오 및 지식 저장소 사양서 (Markdown Docs Specification)

## 1. 개요 (Summary)

`공간 › 노트 (Markdown Docs Studio)`는 개발자가 개인 워크스페이스 환경에서 Markdown 문서를 작성하고, 실시간 렌더링(GFM, KaTeX 수식, Mermaid 다이어그램, 코드 하이라이트), 계층형 폴더·태그 분류, 전문 검색, 버전 이력(Revision) 비교 및 복원, `.md`/`.pdf` 내보내기, 이미지 에셋 첨부를 수행하는 지식 저장소 기능입니다.

UI 디자인 및 스타일링은 루트의 [`DESIGN.md`](../../DESIGN.md)(Clean Light Mode, 코발트 블루 액센트, `Geist`/`JetBrains Mono` 서체, 의미 색상 토큰)를 준수하며, 백엔드 v2 API 연동은 [`backend-v2-integration.md §3`](../../backend-v2-integration.md)을 따릅니다.

---

## 2. 목표 및 제외 대상 (Goals / Non-goals)

### 2.1. 목표 (Goals)
* **3대 핵심 화면 (`/spaces/notes/*`)**:
  * `/spaces/notes`: 3단 분할(Tri-Pane) 문서 라이브러리 (평면 폴더 목록을 `parentId`로 조립한 계층 트리 + 검색/목록 + 인스펙터)
  * `/spaces/notes/new`, `/spaces/notes/:id/edit`: 50:50 분할 마크다운 에디터 & 실시간 프리뷰
  * `/spaces/notes/:id`: 읽기 전용 포스트 뷰 + 우측 스티키 목차(TOC) + 리비전 이력 모달
  * 구 `/docs/*` 경로 접근 시 `/spaces/notes/*`로 리다이렉트 호환
* **마크다운 렌더링 엔진**: GFM, YAML Frontmatter, Mermaid 다이어그램, KaTeX 수식, `DOMPurify` XSS 새니타이징
* **멱등 쓰기 · 낙관적 동시성 제어**:
  * 생성(`POST /documents`), 수정(`PUT /documents/{id}`), 복원(`POST .../restore`)에 작업별 UUID `Idempotency-Key` 적용 (응답 유실 및 `ERR_REQUEST_IN_PROGRESS` 시 동일 초안·동일 키로 재시도, `ERR_IDEMPOTENCY_MISMATCH` 방어)
  * 상세의 `currentVersion`을 `expectedVersion`으로 보관하여 수정·복원·삭제 수행
  * `409 ERR_NOTE_VERSION_CONFLICT` 시 사용자의 편집 초안을 폐기하지 않고 최신 서버 본문과 비교·병합 후 새 버전·새 키로 재저장 지원
* **이미지 에셋 & 검색 & 내보내기**:
  * 에디터 이미지 업로드(`POST /api/v1/assets`, PNG·JPEG·WebP, 최대 10 MiB) 및 저장 시 본문 내 참조 `assetIds` 자동 추출 전송
  * 전문 검색(`GET /api/v1/notes/search?q=&limit=`) 및 `.md`/`pdf` 내보내기(`GET /api/v1/documents/{id}/export?format=md|pdf`)
* **방문자 체험(`GUEST`) 격리**: `GET /api/v1/samples/notes`로 초기 샘플 하이드레이션 후 인메모리 샌드박스(`GuestSandboxStore`)에서만 CRUD 수행

### 2.2. 제외 대상 (Non-goals)
* 실시간 다중 사용자 동시 편집(CRDT/WebRTC)
* 외부 공개 블로그 퍼블리싱 및 댓글 기능

---

## 3. 유스케이스 및 사용자 흐름 (Use Cases)

| 유스케이스 ID | 액터 | 목표 | 주요 인터랙션 흐름 |
| :--- | :--- | :--- | :--- |
| `UC-MD-01` | OWNER | 새 마크다운 문서 작성 및 저장 | 1. `/spaces/notes/new` 진입 → 2. 제목/폴더/태그/본문 작성 → 3. 저장(`Idempotency-Key` 포함 `POST /api/v1/documents`) → 4. `{documentId, version}` 수신 후 상세 뷰 이동 |
| `UC-MD-02` | OWNER | 폴더 트리·태그 필터 탐색 | 1. `GET /api/v1/folders` 평면 응답을 `parentId` 기준 트리로 구성 → 2. 폴더/태그 필터 선택 → 3. `GET /api/v1/documents?folderId=&tag=&page=&limit=` 조회 |
| `UC-MD-03` | OWNER | 노트 전문 검색 | 1. 검색어 입력(250ms 디바운스) → 2. `GET /api/v1/notes/search?q=...` 호출 → 3. `items[].{documentId, title, snippet, revision}` 클릭 시 상세 이동 |
| `UC-MD-04` | OWNER | 이미지 첨부 및 참조 유지 | 1. 드래그앤드롭/Paste 시 `POST /api/v1/assets` 업로드 → 2. 본문에 `/api/v1/assets/{id}` 삽입 → 3. 저장/수정 시 본문 내 모든 `/api/v1/assets/{id}`를 중복 없이 `assetIds`로 전송 |
| `UC-MD-05` | OWNER | 문서 수정 및 409 충돌 병합 | 1. `expectedVersion`과 함께 `PUT /api/v1/documents/{id}` 전송 → 2. `409 ERR_NOTE_VERSION_CONFLICT` 시 사용자 초안 보존 + 최신 서버 본문 비교 UI 표시 → 3. 병합 후 새 버전·새 키로 저장 |
| `UC-MD-06` | OWNER | 리비전 비교 및 복원 | 1. `GET /api/v1/documents/{id}/revisions` 조회 → 2. `GET .../revisions/compare?fromVersion=&toVersion=` 비교 → 3. `POST .../revisions/{version}/restore`(`expectedVersion`, `Idempotency-Key`) 실행 |
| `UC-MD-07` | OWNER | 파일 내보내기 | `GET /api/v1/documents/{id}/export?format=md` 또는 `format=pdf` Blob 다운로드 (저장 전 미리보기 PDF와 구분) |

---

## 4. 화면 및 컴포넌트 구조

```text
apps/web/src/
├── entities/markdown/
│   ├── model/types.ts                  # Folder, Tag, DocumentDetail, SaveResult, Revision, SearchHit, Asset
│   └── api/markdownApi.ts              # /api/v1/* REST 클라이언트 + buildFolderTree + extractAssetIdsFromBody
├── features/markdown/
│   ├── editor/useAssetUpload.ts        # /api/v1/assets 이미지 업로드 (PNG/JPEG/WebP, 10 MiB)
│   ├── renderer/MarkdownPreview.tsx    # GFM + KaTeX + Mermaid + Frontmatter + DOMPurify
│   ├── revision/RevisionHistoryModal.tsx # 리비전 목록, fromVersion/toVersion 비교, Idempotency-Key 복원
│   └── folder/                         # 계층 폴더 트리 및 순환 참조 방지 모달
└── pages/markdown-docs/
    ├── MarkdownDocsPage.tsx
    ├── views/{DocumentLibraryView, MarkdownEditorView, MarkdownDetailView}.tsx
    └── components/{LibrarySidebar, DocumentCardItem, DocumentInspector, StickyToc}.tsx
```

---

## 5. 백엔드 v2 API 연동 규격

모든 경로 앞에 `/api/v1` 접두사를 사용합니다 (OWNER 전용, `credentials: 'same-origin'`).

* **폴더·태그**:
  * `GET /api/v1/folders` (`{ items }`, 평면 목록 → `buildFolderTree` 트리 변환)
  * `POST /api/v1/folders`, `PATCH /api/v1/folders/{id}`, `DELETE /api/v1/folders/{id}`
  * `GET /api/v1/tags` (`{ items }`)
* **문서 CRUD**:
  * `GET /api/v1/documents?page=&limit=&folderId=&tag=` (`{ items, meta }`)
  * `POST /api/v1/documents` (`Idempotency-Key` 헤더, `{ folderId, title, body, tags: string[], assetIds }`) → `201 { documentId, version }`
  * `GET /api/v1/documents/{id}` → `DocumentDetail` (`tags: { id, name }[]`, `currentVersion`)
  * `PUT /api/v1/documents/{id}` (`Idempotency-Key` 헤더, `{ expectedVersion, folderId, title, body, tags, assetIds }`) → `200 { documentId, version }`
  * `DELETE /api/v1/documents/{id}?expectedVersion=` → `204`
* **리비전·검색·내보내기·에셋**:
  * `GET /api/v1/documents/{id}/revisions`
  * `GET /api/v1/documents/{id}/revisions/compare?fromVersion=&toVersion=`
  * `GET /api/v1/documents/{id}/revisions/{version}`
  * `POST /api/v1/documents/{id}/revisions/{version}/restore` (`Idempotency-Key` 헤더, `{ expectedVersion }`) → `200 { documentId, version }`
  * `GET /api/v1/documents/{id}/export?format=md|pdf`
  * `GET /api/v1/notes/search?q=&limit=` (`{ items: [{ documentId, title, snippet, revision }] }`)
  * `POST /api/v1/assets` (`FormData`: `file`, 선택 `documentId`), `GET /api/v1/assets/{id}`

---

## 6. 에러 핸들링 및 보안

1. **XSS 방어**: `DOMPurify` 새니타이저 통과 후 렌더링.
2. **순환 참조 방지**: 폴더 수정 시 자기 자신과 하위 자손 폴더를 상위 폴더 선택에서 제외.
3. **충돌·멱등 오류 처리**:
   * `409 ERR_NOTE_VERSION_CONFLICT`: 편집 초안 유지 + 서버 최신본 비교/병합 뷰 제공.
   * `ERR_REQUEST_IN_PROGRESS`: 동일 `Idempotency-Key`와 동일 본문으로 재시도 가능 안내.
   * `ERR_IDEMPOTENCY_MISMATCH`: 이전 키와 본문이 달라졌음을 안내하고 새 키 발급 유도.
