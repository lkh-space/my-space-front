---
status: implemented
owner: Keunhyeok Lim
last-updated: 2026-11-26
---

# 시스템 버전 확인 및 서버 헬스체크 사양서 (System Version Check Specification)

## 1. 개요 (Summary)

`my-space` 개인 개발자 워크스페이스 상단 네비게이션 헤더에서 프론트엔드(`Web App`) 및 백엔드 서비스들의 현재 배포 버전, 커밋 SHA, 빌드 시각 및 연결 상태를 한눈에 파악하고 상세 검토할 수 있는 **버전 확인 칩(Button) 및 드롭다운 팝오버(Popover)**의 기능 사양을 정의합니다.

다중 백엔드 서비스(`Backend API Service`, `AI Service`)를 독립적으로 조회할 수 있도록 **서비스 레지스트리(`SERVICE_REGISTRY`)**를 적용합니다. 또한 v2 백엔드 `/version` 엔드포인트는 **OWNER 전용**이므로, 비로그인 및 `GUEST` 세션에서는 백엔드 `/version` 호출을 생략하고 프론트엔드 자체 `/version` 정보만 노출합니다.

시각적 스타일링은 프로젝트 루트의 [`DESIGN.md`](../../DESIGN.md)(Clean Light Mode, 의미 토큰, `JetBrains Mono` 서체 등)를 최우선 기준으로 준수합니다.

---

## 2. 목표 및 제외 대상 (Goals / Non-goals)

### 목표 (Goals)
* **헤더 인라인 버전 칩 (Header Version Badge)**:
  * 상단 헤더 우측 액션 클러스터에 배치
  * 모든 조회 대상 서비스 정상 시: 프론트엔드 버전(예: `v0.1.0`)과 정상 상태 점(`online`) 노출
  * OWNER 세션에서 조회 대상 서비스 장애 감지 시: 경고 점과 함께 `error` 상태 노출
* **서비스 레지스트리 기반 다중 서버 지원**:
  * 서비스 설정 배열(`DEFAULT_SERVICE_REGISTRY`)에 엔드포인트를 등록하면 `Promise.allSettled`로 병렬 조회해 팝오버 카드에 렌더링
  * `requiresOwner: true` 플래그를 통해 OWNER가 아닌 경우 백엔드 버전 API 호출을 생략해 불필요한 401/403 오류 방지
* **상세 버전 정보 드롭다운 팝오버 (Version Popover)**:
  * **Frontend (Web App)**: `version`, `gitBranch`, `gitCommit`(클릭 시 복사), `buildTime`, `env` 표시
  * **Backend Services**: 등록된 각 서비스 카드 (`Backend API Service`, `AI Service`)의 상태, `version`, `gitSha`(클릭 시 복사), `builtAt`, 오류 메시지 표시
  * **외부 클릭 / ESC 닫기** 및 수동 **새로고침(Refresh)** 지원

### 제외 대상 (Non-goals)
* 초단위 실시간 지속 핑 데몬 (마운트/세션 전환 시 조회 + 수동 새로고침 기반으로 경량화)
* 원격 서버 로그 스트리밍 또는 시스템 메트릭 모니터링

---

## 3. 유스케이스 및 사용자 흐름 (Use Cases)

| 유스케이스 ID | 액터 | 목표 | 주요 인터랙션 흐름 |
| :--- | :--- | :--- | :--- |
| `UC-VER-01` | 개발자(OWNER) | 헤더에서 전체 시스템 상태 요약 확인 | 1. 웹 앱 접속 → 2. 프론트엔드(`/version`) 및 백엔드(`/api/v1/version`, `/api/v1/ai/version`) 병렬 조회 → 3. 모두 정상이면 버전 칩, 장애 시 `error` 표시 |
| `UC-VER-02` | 개발자(OWNER) | 팝오버를 열어 서비스별 버전 상세 확인 | 1. 헤더 버전 칩 클릭 → 2. 프론트엔드와 `Backend API Service`·`AI Service`의 버전·커밋·빌드 시각 확인 |
| `UC-VER-03` | 개발자 | 커밋 해시 복사 | 1. 팝오버 내 `gitCommit`/`gitSha` 클릭 → 2. 클립보드 복사 및 '복사됨' 피드백 노출 |
| `UC-VER-04` | 방문자(GUEST) | 백엔드 인증 오류 없이 버전 확인 | 1. 게스트 진입 → 2. `requiresOwner: true` 서비스 조회 생략 → 3. 프론트엔드 버전만 정상 표시 |
| `UC-VER-05` | 개발자 | 수동 새로고침 실행 | 1. 팝오버 하단 '새로고침' 버튼 클릭 → 2. 모든 허용 서비스 상태 재조회 |

---

## 4. 화면 및 컴포넌트 요구사항 (UI / Component Specs)

```text
apps/web/src/
├── entities/version/
│   ├── model/types.ts            # ServiceEndpointConfig, ServiceVersionInfo, SystemVersionState
│   └── api/
│       ├── registry.ts           # DEFAULT_SERVICE_REGISTRY (Backend API, AI Service)
│       └── useSystemVersion.ts   # 다중 서비스 병렬 조회 및 필드 정규화 훅
└── widgets/header/ui/
    ├── Header.tsx                # 버전 칩 마운트
    ├── VersionBadge.tsx          # 헤더 인라인 칩
    ├── VersionPopover.tsx        # 상세 버전 팝오버
    └── header.css                # Vanilla CSS 스타일링 (DESIGN.md 준수)
```

### 서비스 레지스트리 구조 (`registry.ts`)
```typescript
export interface ServiceEndpointConfig {
  id: string;
  name: string;
  endpoint: string;
  isCritical?: boolean;
  requiresOwner?: boolean;
}

export const DEFAULT_SERVICE_REGISTRY: ServiceEndpointConfig[] = [
  {
    id: 'backend-api',
    name: 'Backend API Service',
    endpoint: '/api/v1/version',
    isCritical: true,
    requiresOwner: true,
  },
  {
    id: 'backend-ai',
    name: 'AI Service',
    endpoint: '/api/v1/ai/version',
    isCritical: false,
    requiresOwner: true,
  },
];
```

---

## 5. API 연동 규격 (API Integration)

모든 요청은 `credentials: 'same-origin'`을 사용하며, 로컬 개발 프록시(`vite.config.mts`)에서 `/api/v1/version` → `backendUrl/version`, `/api/v1/ai/version` → `aiBackendUrl/version`으로 리라이트됩니다.

### 5.1. 프론트엔드 자체 버전 (`GET /version`)
```json
{
  "name": "my-space-frontend",
  "version": "0.1.0",
  "gitBranch": "main",
  "gitCommit": "586e4d3",
  "buildTime": "2026-10-04T08:02:37Z",
  "env": "production"
}
```

### 5.2. 백엔드 서비스 버전 (OWNER 전용)
* **Backend API Service (`GET /api/v1/version` → `/version`)**
* **AI Service (`GET /api/v1/ai/version` → `/version`)**

```json
{
  "version": "2.0.0",
  "gitSha": "0eb6bcd",
  "builtAt": "2026-11-26T08:00:00Z"
}
```
* 훅(`useSystemVersion`)은 백엔드 v2 필드(`gitSha`, `builtAt`)와 프론트엔드/레거시 필드(`gitCommit`, `buildTime`)를 모두 수용해 UI 모델로 정규화합니다.
* 배포 리버스 프록시 환경에서도 `/api/v1/version`, `/api/v1/ai/version`이 각 서비스의 `/version`으로 별칭 라우팅되는지 확인합니다 ([backend-v2-integration.md §8](../../backend-v2-integration.md)).

---

## 6. 에러 핸들링 및 복구성 (Fault Tolerance)

1. **독립 실패 격리**: 한 서비스가 실패하거나 타임아웃(3초 `AbortController`)되더라도 프론트엔드 및 다른 서비스 정보는 정상 표시됩니다.
2. **401/403 및 `GUEST` 보호**: `requiresOwner: true` 서비스는 OWNER 확인 전에는 호출하지 않으며, 실패 시 서비스 카드 단위 `error` 상태와 재시도 액션을 제공합니다.
