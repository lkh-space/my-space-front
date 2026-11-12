# Design System: my-space Developer Workspace (v2)
**Figma File:** `my-space-v2` (`01 · 디자인 시스템` / `02 · 제품 화면`)  
**Design Philosophy:** Craft.do의 단정하고 유려한 문서 중심 여백 + Smallpdf.com의 직관적이고 신뢰도 높은 유틸리티 인터랙션

---

## 1. Visual Theme & Atmosphere (시각적 테마 및 분위기)

* **철학 (Philosophy)**: **Calm, High-Trust, Content-First Technical Workspace**
  * 군더더기 없는 도구성과 부드럽고 편안한 시각적 안정감을 최우선으로 합니다.
  * 복잡하고 피로도가 높은 네온 그라디언트나 과도한 그림자를 지양하고, **따뜻하고 깨끗한 캔버스 서피스(`#F7F8FA`)** 위에 **새하얀 카드(`#FFFFFF`)**와 **신뢰감 있는 세련된 프라이머리 블루(`#2457D6`)**를 중심으로 정보를 명확히 구조화합니다.
* **보안 및 프라이버시 시그널 (Local-First Guarantee)**:
  * "파일이 외부 서버로 전송되지 않고 브라우저(WebAssembly / Web Worker)에서 100% 안전하게 처리된다"는 신뢰를 전달하기 위해, 모든 도구의 상단과 카드에 **로컬 격리 및 보안 안내 배지(Security Badge)**를 일관되게 배치합니다.
* **표면과 깊이감 (Elevation & Layering)**:
  * 캔버스 배경(`#F7F8FA`) 위에 1px의 미세한 보더(`#E5E7EB`)와 4단계의 은은한 뉴트럴 섀도우(Level 1~4)를 적용하여 시각적 위계와 부유감(Elevation)을 표현합니다.
* **디폴트 모드**: **Clean Warm Light Mode**
  * 문서 읽기 및 데이터 정밀 확인에 최적화된 밝고 선명한 라이트 모드를 기본 테마로 채택합니다.

---

## 2. Color Palette & Design Tokens (색상 팔레트 및 토큰)

모든 색상은 CSS 변수 토큰으로 관리되며, 컴포넌트 구현 시 인라인 Hex 대신 시맨틱 토큰 이름을 최우선으로 사용합니다.

### 2.1. 서피스 및 배경 (Surfaces & Backgrounds)
| 토큰명 | CSS 변수 | Hex 코드 | 설명 및 실제 적용 대상 |
|---|---|---|---|
| `surface-canvas` | `--color-surface-canvas` | `#F7F8FA` | 전체 애플리케이션 루트 바탕 캔버스 배경 |
| `surface-card` | `--color-surface-card` | `#FFFFFF` | 카드, 패널, 모달 본체, 드롭다운 팝오버 서피스 |
| `surface-subtle` | `--color-surface-subtle` | `#F1F5F9` | 사이드바 비활성 배경, 인풋 베이스, 코드 블록 배경 |
| `surface-hover` | `--color-surface-hover` | `#F8FAFC` | 리스트 행 호버, 테이블 행 호버 상태 |
| `surface-active` | `--color-surface-active` | `#EEF2FF` | 선택된 탭, 활성 파일 행, 포커스된 리스트 아이템 |

### 2.2. 프라이머리 브랜드 및 인터랙션 (Brand Primary)
| 토큰명 | CSS 변수 | Hex 코드 | 설명 및 실제 적용 대상 |
|---|---|---|---|
| `primary` | `--color-primary` | `#2457D6` | 브랜드 시그니처 블루, Primary CTA 버튼, 활성 탭 인디케이터 |
| `primary-hover` | `--color-primary-hover` | `#1D46B3` | Primary 버튼 마우스 호버 상태 |
| `primary-light` | `--color-primary-light` | `#EEF2FF` | 프라이머리 뱃지 배경, 선택된 카드 테두리 하이라이트 |
| `primary-text` | `--color-primary-text` | `#1E40AF` | 라이트 배경 위의 강조 텍스트, 하이퍼링크 |

### 2.3. 경계선 및 외곽선 (Borders & Outlines)
| 토큰명 | CSS 변수 | Hex 코드 | 설명 및 실제 적용 대상 |
|---|---|---|---|
| `border-subtle` | `--color-border-subtle` | `#E5E7EB` | 기본 카드 외곽선, 패널 구분선, 사이드바 우측 경계선 |
| `border-divider` | `--color-border-divider` | `#E2E8F0` | 테이블 행 구분선, 툴바 세로 구분 바 |
| `border-control` | `--color-border-control` | `#CBD5E1` | 인풋 기본 테두리, 드롭존 점선 보더(`2px dashed`) |
| `border-focus` | `--color-border-focus` | `#2457D6` | 인풋 포커스 링, 활성 카드 선택 보더 |

### 2.4. 타이포그래피 색상 (Text Colors)
| 토큰명 | CSS 변수 | Hex 코드 | 설명 및 실제 적용 대상 |
|---|---|---|---|
| `text-primary` | `--color-text-primary` | `#111827` | 제목(H1~H4), 주요 폼 라벨, 활성 탭 텍스트, 카드 타이틀 |
| `text-secondary` | `--color-text-secondary` | `#4B5563` | 본문 본문 설명, 서브라벨, 안내문구 |
| `text-muted` | `--color-text-muted` | `#9CA3AF` | 타임스탬프, 파일 크기 메타데이터, 플레이스홀더, 비활성 아이콘 |
| `text-inverse` | `--color-text-inverse` | `#FFFFFF` | Primary 버튼 텍스트, 툴팁 내부 글자 |

### 2.5. 상태 및 시맨틱 피드백 (Status & Accents)
| 역할 | 토큰명 | Hex 코드 | 배경 Hex | 실제 적용 대상 |
|---|---|---|---|---|
| **성공 (Success)** | `--color-success` | `#16A34A` | `#DCFCE7` | 로컬 처리 보장, Wasm 완료, 구문 검증 통과 뱃지 |
| **주의 (Warning)** | `--color-warning` | `#D97706` | `#FEF3C7` | D-day 임박(D-1~D-7), 갱신 주의, 주의 배너 |
| **위험 (Danger)** | `--color-danger` | `#DC2626` | `#FEE2E2` | 파일 삭제(`🗑`), D-day 당일/만료, PDF 포맷 아이콘 |
| **정보 (Info)** | `--color-info` | `#2563EB` | `#DBEAFE` | 안내 툴팁, 헬퍼 배너, 버전 정보 |

---

## 3. Typography & Spacing Scale (타이포그래피 및 간격)

### 3.1. 글꼴 체계 (Font Families)
* **기본 한글/영문 UI 서체**: **`Pretendard` / `Geist`**
  * `font-family: 'Pretendard', 'Geist', -apple-system, BlinkMacSystemFont, system-ui, sans-serif;`
* **모노스페이스 서체**: **`JetBrains Mono`**
  * 크론 표현식(`*/15 * * * *`), JWT 토큰, DBML/SQL 코드, 타임스탬프 수치, 단축키 뱃지

### 3.2. 타입 스케일 (Type Scale)
| 스타일 명칭 | Font Size | Line Height | Weight | 주요 용도 |
|---|---|---|---|---|
| `display-lg` | 28px | 36px | 700 (Bold) | 메인 헤더 타이틀, 핵심 KPI 지표 |
| `headline-lg` | 22px | 30px | 600 (Semibold) | 개별 도구 및 공간 메인 타이틀 (PDF 파일 병합 등) |
| `headline-md` | 18px | 26px | 600 (Semibold) | 섹션 타이틀, 카드 헤딩, 모달 타이틀 |
| `headline-sm` | 15px | 22px | 600 (Semibold) | 서브섹션 제목, 파일명 타이틀 |
| `body-lg` | 15px | 22px | 400 (Regular) | 마크다운 본문, 리드 문단 |
| `body-md` | 14px | 20px | 400 (Regular) | 기본 UI 본문, 폼 필드 입력값 |
| `body-sm` | 12px | 18px | 400 (Regular) | 헬퍼 텍스트, 카드 부가 설명 |
| `code-md` | 14px | 20px | 500 (Medium) | 크론 표현식 박스, 코드 블록 본문 |
| `code-sm` | 12px | 16px | 500 (Medium) | 타임스탬프, 바이트 용량, 토큰 클러스터 |
| `label-sm` | 11px | 14px | 600 (Semibold) | 상태 뱃지, 태그 캡슐, 모바일 바텀바 텍스트 |

### 3.3. 모서리 곡률 (Border Radius)
* `rounded-sm` (**`8px`**): 버튼, 인풋 필드, 태그 칩, 드롭다운 메뉴 아이템
* `rounded-md` (**`12px`**): 기본 콘텐츠 카드, 에디터 서피스, 폼 섹션 박스
* `rounded-lg` (**`16px`**): 대형 작업 패널, 플로팅 모달, 드롭존 컨테이너
* `rounded-full` (**`9999px`**): 필(Pill) 뱃지, 홈 인디케이터 바, 원형 아이콘 버튼

### 3.4. 입체감 및 그림자 (Elevation Shadows)
* **Level 1 (Subtle)**: `0 1px 2px 0 rgba(0, 0, 0, 0.05)` (일반 카드, 리스트 행)
* **Level 2 (Raised)**: `0 4px 6px -1px rgba(0, 0, 0, 0.08), 0 2px 4px -2px rgba(0, 0, 0, 0.04)` (카드 호버, 플로팅 툴바)
* **Level 3 (Popup / Dropdown)**: `0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.05)` (드롭다운 메뉴, 팝오버)
* **Level 4 (Modal Overlay)**: `0 20px 25px -5px rgba(0, 0, 0, 0.12), 0 8px 10px -6px rgba(0, 0, 0, 0.06)` (다이얼로그 모달)

---

## 4. Layout & Navigation Hierarchy (레이아웃 및 내비게이션 체계)

2계층 구조(**5대 공간 + 4대 도구 카테고리 18개 서브 유틸리티**)를 기반으로 설계되었습니다.

### 4.1. 데스크톱 2단 셸 구조
```text
┌──────────────┬────────────────────────────────────────────────────────┐
│ SideNavBar   │ Top Utility Header (Breadcrumb, Version, Local Badge)  │
│ (240px 고정) ├────────────────────────────────────────────────────────┤
│ • my-space   │ Main Content Workspace                                 │
│   + 빠른추가 │ (max-w-[1280px], Surface: #F7F8FA, Inner: #FFFFFF)     │
│ [공간]       │                                                        │
│ • 홈         │                                                        │
│ • 노트       │                                                        │
│ • 피드       │                                                        │
│ • 관리       │                                                        │
│ • AI         │                                                        │
│ [도구]       │                                                        │
│ • 문서 도구  │                                                        │
│ • 이미지도구 │                                                        │
│ • 개발 도구  │                                                        │
│ • 계산기     │                                                        │
└──────────────┴────────────────────────────────────────────────────────┘
```

* **좌측 고정 사이드바 (`SideNavBar`, 240px)**:
  * 배경: `#FFFFFF`, 우측 1px 경계선 `#E5E7EB`.
  * 상단 브랜드 로고(`my-space v2`) 및 `+ 빠른 추가` 액션 버튼.
  * `공간(Spaces)` 섹션과 `도구(Tools)` 섹션을 시각적으로 그룹화.
* **상단 유틸리티 헤더 (`TopNavBar`, 56px)**:
  * 브레드크럼(예: `도구 > 문서 도구 > PDF 병합`), 보안 상태 칩(`● 검토 초안 (Review Draft)` / `● 로컬 저장됨 14:32`), 사용자 프로필.
* **메인 작업 공간 (`MainWorkspace`)**:
  * 배경: `#F7F8FA`, 본문 패널 너비 `1280px` 기준 중앙 정렬, 상하좌우 패딩 24px/32px.

---

## 5. Screen & Component Detailed Specifications (화면별 확정 규격)

Figma `02 · 제품 화면`의 4대 프로토타입 플로우(Flow 1~4) 및 승인 규격을 충실히 반영합니다.

### 5.1. 노트 스튜디오 (`SCR-010`, Flow 1)
* **3단 레이아웃**: 폴더/태그 트리(좌측 220px) ➔ 문서 목록(중앙 280px) ➔ 마크다운 에디터 및 렌더러(우측 가변).
* **3대 뷰 모드 세그먼트 토글**:
  * 에디터 상단 툴바 우측에 `[편집만 | 나란히 보기 | 미리보기]` 버튼 그룹 배치.
  * **편집만 (Edit Only)**: 입력 폼을 전폭으로 확장하여 글쓰기 몰입 환경 제공.
  * **나란히 보기 (Split View)**: 좌측 에디터 50% : 우측 렌더링 미리보기 50% 동기화 스크롤 뷰.
  * **미리보기 (Preview Only)**: 렌더링된 마크다운 문서 최종 뷰(타이틀, 태그, 본문, 체크리스트, 코드 블록).

### 5.2. 피드 리더 (`SCR-020`, Flow 2)
* **2단 레이아웃**: 좌측 피드 리스트(360px) ➔ 우측 아티클 원문 뷰어(가변).
* **상단 툴바 액션 버튼**:
  * `[⚙️ 구독 및 키워드 관리]`: RSS 소스 및 필터링 관리 모달 호출.
  * `[✓ 모두 읽음 처리]`: 클릭 시 현재 뷰의 읽지 않은 모든 글을 즉시 읽음 처리(텍스트 Dimmed 전환).
* **4대 관리 모달 다이얼로그 규격**:
  * `키워드 필터`: 헤더 우측 드롭다운 팝오버(관심 키워드 칩 및 제외 키워드 토글).
  * `키워드 설정`: 모달 다이얼로그(관심 키워드 `#NestJS`, `#React` 가중치 및 순위 조절).
  * `제외 규칙`: 모달 다이얼로그(광고/채용 차단 규칙 `-채용`, `-광고` 등).
  * `삭제 확인`: 컨펌 팝업(`[취소]`, `[삭제]` 위험 버튼).

### 5.3. 개발자 도구: Cron 해석 및 생성기 (`SCR-058/059`, Flow 3)
* **상단 양방향 세그먼트 탭**: `[● 표현식 해석] | [주기로 크론 생성]`
* **생성된 크론 표현식 박스**:
  * 배경: `#F1F5F9`, 보더 `#CBD5E1`, 모노스페이스 볼드 폰트 (`*/15 * * * *`), 우측 `[복사]` 버튼.
  * 5개 필드 분해 칩: `1. 분(*/15)`, `2. 시(*)`, `3. 일(*)`, `4. 월(*)`, `5. 요일(*)`.
* **한국어 자연어 해석 카드**:
  * “매일 15분마다 실행됩니다.”, 일일 총 96회 실행, 표준 POSIX 호환 안내.
* **다음 5회 실행 예정 일시 미리보기**: KST 기준 즉시 계산된 시뮬레이션 목록 5건 출력.
* **역생성 빌더 4대 주기 카드 (Flow 3 상태별 화면)**:
  1. `매 15분마다`: n분 주기 선택 폼.
  2. `매시간/매분`: 정각 및 분 단위 지정 폼.
  3. `매월 특정일`: 매월 1일/말일/지정 일자 선택기.
  4. `사용자 정의 고급`: 5필드 직접 조작 모드.

### 5.4. 문서 도구: PDF 병합 및 관리 (`SCR-051`, Flow 4)
* **파일 드롭존 (`Dropzone Area`)**:
  * 테두리: `2px dashed #CBD5E1`, 모서리 `16px`, 배경 `#FFFFFF`.
  * 호버 시 보더 `#2457D6`, 배경 `#EEF2FF` 전환.
  * "최대 50MB · 여러 파일 다중 선택 가능" 안내.
* **업로드된 파일 목록 행 (`File List Row`)**:
  * 좌측 6점 드래그 핸들 아이콘(`:::`, `cursor: grab`).
  * 순번(1, 2, ...), 빨간색 PDF 포맷 뱃지, 파일명, 페이지 수/용량 표시.
  * 우측 순서 변경 버튼(`↑`, `↓`) 및 삭제 버튼(`🗑`, Danger Red 호버).
  * 상단 안내 배너: "ⓘ ⠇ 드래그 핸들: 마우스 오버 시 cursor: grab · ↑ / ↓ 버튼으로도 순서를 바꿀 수 있습니다."
* **병합 완료 결과 패널 (`Merge Result Panel`)**:
  * 성공 배지, 병합된 총 페이지 수 및 압축된 용량 요약 표시.
  * `[다운로드]` Primary 버튼 및 `[새 병합 시작]` 버튼.

### 5.5. 모바일 대시보드 규격 (`375px 모바일 뷰`)
* **화면 너비**: `375px (최대 가로 420px 중앙 정렬)`.
* **카드 레이아웃**:
  * 상단 알림 및 새 노트 작성 CTA.
  * 빠른 도구 실행 2x2 그리드 (`PDF 병합`, `이미지 압축`, `Cron 해석`, `단가 비교`).
  * 다가오는 일정 및 갱신 D-day 뱃지(`D-5`, `D-14`, `D-30`).
* **모바일 하단 탭바 & Safe Area**:
  * **전체 높이**: `90px` (`탭바 본체 56px` + `Safe Area Bottom 34px`).
  * **CSS 여백 공식**: `padding-bottom: calc(56px + env(safe-area-inset-bottom, 34px));`
  * **홈 인디케이터 바**: 가로 `134px`, 높이 `5px`, 모서리 `rounded-full` (`9999px`), 색상 `#111827` (또는 `#9CA3AF`).

---

## 6. Development Rules & Prohibitions (구현 원칙 및 금지 사항)

1. **임의 외부 UI 라이브러리 추가 금지**:
   * Tailwind CSS, shadcn/ui 등은 설치되어 있지 않으며, 순수 Vanilla CSS와 정의된 디자인 토큰(`--color-*`)만으로 컴포넌트를 작성합니다.
2. **로컬 퍼스트 보안 약속 준수**:
   * 파일 업로드 컴포넌트는 백엔드 전송 API를 호출하지 않고, WebAssembly(Rust/C++) 또는 브라우저 로컬 엔진 인메모리에서 처리합니다. (단, 암호화 PDF 분할/해제 등 백엔드 명세에 명시된 기능 제외)
3. **토큰 불일치 방지**:
   * 하드코딩된 임의의 Hex 컬러코드 사용을 금지하며, 반드시 상기 명시된 디자인 토큰 변수를 사용합니다.
