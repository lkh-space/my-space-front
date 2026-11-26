---
status: implemented
owner: Keunhyeok Lim
last-updated: 2026-11-26
---

# PDF 유틸리티 화면 및 인터랙션 사양서 (PDF Tools Specification)

## 1. 개요 (Summary)

사용자가 PDF 파일을 **병합(Merge)**, **범위 분할(Split Range)**, **낱장 분할(Split All)** 및 **암호 해제(Unlock)**할 수 있는 PDF 도구 화면과 처리 경계 규격을 정의합니다.

실행 위치 계약(ADR-0009 및 [backend-v2-integration.md §7](../../backend-v2-integration.md))에 따라 **지원되는 비암호화 입력 총합 20 MiB 이하**는 브라우저 로컬 엔진에서 격리 실행하고, 암호화 파일 포함 · 20 MiB 초과 · 로컬 미지원 작업은 처리 위치를 명시한 뒤 사용자 실행 시 서버(`/api/v1/tools/pdf/*`)로 전송합니다. 시각 디자인은 [`DESIGN.md`](../../DESIGN.md)(Clean Light Mode)를 준수합니다.

---

## 2. 목표 및 제외 대상 (Goals / Non-goals)

### 목표 (Goals)
* **로컬/서버 실행 경계 자동 판별 (`pdfExecutionPolicy.ts`)**:
  * 비암호화 총합 `<= 20 MiB`이고 로컬 엔진이 지원하는 병합·범위 분할: 브라우저 로컬 실행
  * 암호화 파일 포함, 총합 `> 20 MiB`, 로컬 미지원(낱장 분할, 암호 해제 등): UI에 서버 위임 배지/안내 표시 후 사용자 실행 시 서버 호출
  * 입력 한도: 단일 파일 `<= 50 MiB`, 총합 `<= 100 MiB`, 병합 시 최대 `20`개 파일
* **서버 PDF 사전 검사 (`POST /api/v1/tools/pdf/inspect`)**:
  * `GUEST` 및 `OWNER` 모두 허용; `{ items: [{ index, name, pageCount, encrypted }] }` 응답 매핑 (`pageCount`는 `null` 허용)
* **4가지 핵심 PDF 작업 모드 (`/tools/documents/pdf/{merge,split,unlock}`)**:
  1. **병합 (`merge`)**: 2~20개 PDF 결합 → `application/pdf`
  2. **범위 분할 (`split-range`)**: 단수 `range` 문자열(예: `1-3, 5`) 추출 → `application/pdf`
  3. **낱장 분할 (`split-all`)**: 단일 PDF 전체 페이지 ZIP 분할 → `application/zip`
  4. **암호 해제 (`unlock`)**: 보호된 PDF 복호화 → `application/pdf`
* **보안**: 업로드 파일 및 비밀번호는 로컬 스토리지·개인 캐시·로그·최근 작업 상세에 저장하지 않습니다.

### 제외 대상 (Non-goals)
* 브라우저 내장 대용량 PDF 페이지 썸네일/편집 뷰어
* OCR, 워터마크 삽입 등 백엔드 미지원 기능

---

## 3. 유스케이스 및 사용자 흐름 (Use Cases)

| 유스케이스 ID | 액터 | 목표 | 주요 인터랙션 흐름 |
| :--- | :--- | :--- | :--- |
| `UC-F-P01` | OWNER / GUEST | 파일 선택 및 사전 검사 | 1. PDF 드롭/선택 → 2. MIME·용량(50/100 MiB) 검증 → 3. `POST /api/v1/tools/pdf/inspect` 호출 → 4. `items[index]`의 `pageCount`, `encrypted` 표시 |
| `UC-F-P02` | OWNER / GUEST | PDF 병합 (`<= 20 MiB` 로컬 / 초과·암호 서버) | 1. 2~20개 PDF 추가 → 2. 로컬/서버 실행 위치 안내 확인 → 3. 실행 시 로컬 생성 또는 `POST /api/v1/tools/pdf/merge` 다운로드 |
| `UC-F-P03` | OWNER / GUEST | 범위 분할 | 1. 단일 PDF 및 `range` 입력 → 2. 로컬 실행 또는 `POST /api/v1/tools/pdf/split` 호출 (`files`, `passwords`, `range`) |
| `UC-F-P04` | OWNER / GUEST | 낱장 분할 (ZIP) | 1. 단일 PDF 업로드 → 2. `POST /api/v1/tools/pdf/split/all` 호출 → `.zip` 다운로드 |
| `UC-F-P05` | OWNER / GUEST | PDF 암호 해제 | 1. 암호화 PDF + 비밀번호 입력 → 2. `POST /api/v1/tools/pdf/unlock` 호출 → 복호화된 PDF 다운로드 |

---

## 4. 화면 및 모듈 구조

```text
apps/web/src/
├── entities/pdf/api/pdfApi.ts          # /api/v1/tools/pdf/* 클라이언트 (files, passwords, range)
├── shared/api/types.ts                 # InspectPdfItem, InspectPdfResponse ({ items })
└── pages/pdf-tools/
    ├── PdfToolsPage.tsx                # 4모드 통합 UI 및 ERR_PDF_* 에러 매핑
    ├── pdfExecutionPolicy.ts           # 20 MiB 로컬 경계, 50/100 MiB 한도 판별
    └── components/                     # PdfDropzone, PdfFileList, PdfOperationConfig 등
```

---

## 5. 백엔드 v2 API 연동 규격 (`pdfApi.ts`)

모든 요청은 상대 경로(`/api/v1/tools/pdf/*`), `credentials: 'same-origin'`, `FormData`로 전송하며 `GUEST`·`OWNER` 모두 허용됩니다.

| 기능 | HTTP 메서드 및 경로 | `FormData` 필드 | 성공 응답 |
|---|---|---|---|
| **사전 검사** | `POST /api/v1/tools/pdf/inspect` | `files` (1개 이상), 선택 `passwords`(정렬 JSON 배열) | `200 application/json` (`{ items }`) |
| **PDF 병합** | `POST /api/v1/tools/pdf/merge` | `files` (2~20개 반복 append), 선택 `passwords` | `200 application/pdf` |
| **범위 분할** | `POST /api/v1/tools/pdf/split` | `files` (1개도 필드명 `files`), 선택 `passwords`, `range` | `200 application/pdf` |
| **낱장 분할** | `POST /api/v1/tools/pdf/split/all` | `files` (1개), 선택 `passwords` | `200 application/zip` |
| **암호 해제** | `POST /api/v1/tools/pdf/unlock` | `files` (1개), 선택 `passwords` | `200 application/pdf` |

* **`passwords` 규격**: 입력 파일 순서·개수와 길이를 맞춘 배열을 `JSON.stringify`로 전달하며, 암호가 없는 파일 위치에는 빈 문자열(`""`)을 채웁니다(암호가 하나도 없으면 필드 생략 가능).

---

## 6. 에러 핸들링 (`ERR_PDF_*`)

| 백엔드 v2 에러 코드 | 의미 | UI 피드백 및 후속 동작 |
|---|---|---|
| `ERR_PDF_PASSWORD_REQUIRED` | 암호화된 파일에 비밀번호 미입력 | 비밀번호 입력 유도 및 오류 안내 표시 |
| `ERR_PDF_WRONG_PASSWORD` | 제공된 비밀번호 불일치 | 해당 파일/잠금 해제 비밀번호 수정 안내 |
| `ERR_PDF_INVALID_RANGE` | 페이지 범위 문법 오류 또는 페이지 초과 | `range` 입력 수정 안내 |
| `ERR_PDF_LIMIT_EXCEEDED` | 파일 수·크기 한도 초과 | 업로드 파일/용량 조정 안내 |
| `ERR_PDF_INVALID_FILE` | 손상되거나 유효하지 않은 PDF | 다른 PDF 선택 안내 |
| `ERR_PDF_UNSUPPORTED` | 지원하지 않는 PDF 구조/암호 방식 | 지원 제한 안내 |
| `ERR_PDF_TIMEOUT` | 서버 처리 시간 초과 | 분할·재시도 또는 파일 확인 안내 |
