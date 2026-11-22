import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../shared/i18n';
import { AuthProvider, CurrentUser } from '../entities/auth';
import { ToastProvider } from '../shared/ui';
import { ShellLayout } from '../widgets/layout';

const DashboardPage = lazy(() => import('../pages/dashboard/DashboardPage'));
const PdfToolsPage = lazy(() => import('../pages/pdf-tools/PdfToolsPage'));
const DbmlToolsPage = lazy(() => import('../pages/dbml-tools/DbmlToolsPage'));
const MarkdownDocsPage = lazy(
  () => import('../pages/markdown-docs/MarkdownDocsPage'),
);
const AiWorkspacePage = lazy(() => import('../pages/ai/AiWorkspacePage'));
const PlaceholderPage = lazy(
  () => import('../pages/placeholder/PlaceholderPage'),
);
const GuestLandingPage = lazy(
  () => import('../pages/guest/GuestLandingPage'),
);
const NotFoundPage = lazy(() => import('../pages/not-found/NotFoundPage'));

export interface AppProps {
  initialUser?: CurrentUser | null;
}

const PageLoadingFallback: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '240px',
        height: '100%',
        color: 'var(--color-text-secondary)',
        gap: '8px',
        fontSize: '14px',
      }}
      role="status"
      aria-label={t('common.loadingPageAria')}
    >
      <span
        className="material-symbols-outlined"
        style={{
          animation: 'spin 1s linear infinite',
          fontSize: '20px',
        }}
        aria-hidden="true"
      >
        progress_activity
      </span>
      <span>{t('common.loadingPageText')}</span>
    </div>
  );
};

function withSuspense(node: React.ReactNode): React.ReactElement {
  return <Suspense fallback={<PageLoadingFallback />}>{node}</Suspense>;
}

const TrailingSlashRedirect: React.FC<{ children: React.ReactElement }> = ({
  children,
}) => {
  const location = useLocation();
  if (location.pathname.length > 1 && location.pathname.endsWith('/')) {
    const normalizedPath = location.pathname.replace(/\/+$/, '') || '/';
    return (
      <Navigate
        to={{
          pathname: normalizedPath,
          search: location.search,
          hash: location.hash,
        }}
        replace
      />
    );
  }
  return children;
};

export function App({ initialUser }: AppProps = {}) {
  return (
    <AuthProvider initialUser={initialUser}>
      <ToastProvider>
        <TrailingSlashRedirect>
        <Routes>
          {/* SCR-090: 외부 방문자 체험 안내 단독 셸 */}
          <Route
            path="/guest"
            element={withSuspense(<GuestLandingPage />)}
          />

          {/* MainAppShell (사이드바 240px + 상단바 68px + 모바일 하단 탭 90px) */}
          <Route path="/" element={<ShellLayout />}>
            {/* SCR-001: 홈 대시보드 */}
            <Route index element={withSuspense(<DashboardPage />)} />

            {/* SCR-002: 알림함 */}
            <Route
              path="notifications"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-002"
                  title="알림함"
                  description="임박한 일정·구독 갱신 알림과 관심 키워드 피드 소식을 모아봅니다."
                  icon="notifications"
                />,
              )}
            />

            {/* 공간 영역 (/spaces/*) */}
            <Route
              path="spaces/notes/*"
              element={withSuspense(<MarkdownDocsPage />)}
            />
            <Route
              path="spaces/feeds/*"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-020"
                  title="피드 리더"
                  description="관심 RSS 아티클을 읽고 키워드 필터 및 소스 구독을 관리합니다."
                  icon="rss_feed"
                />,
              )}
            />
            <Route
              path="spaces/schedules/*"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-030"
                  title="일정·구독 관리"
                  description="정기 결제 구독, 만료 일정 및 기념일 D-day를 한눈에 추적하고 갱신합니다."
                  icon="folder"
                />,
              )}
            />
            <Route
              path="spaces/ai/*"
              element={withSuspense(<AiWorkspacePage />)}
            />

            {/* 도구 영역 (/tools, /tools/*) */}
            <Route
              path="tools"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-050"
                  title="도구 탐색 카탈로그"
                  description="문서, 이미지, 개발, 계산기 4개 분야의 15종 클라이언트·로컬 도구를 탐색합니다."
                  icon="build"
                />,
              )}
            />
            <Route
              path="tools/documents/pdf"
              element={<Navigate to="/tools/documents/pdf/merge" replace />}
            />
            <Route
              path="tools/documents/pdf/merge"
              element={withSuspense(<PdfToolsPage initialMode="merge" />)}
            />
            <Route
              path="tools/documents/pdf/split"
              element={withSuspense(<PdfToolsPage initialMode="split-range" />)}
            />
            <Route
              path="tools/documents/pdf/unlock"
              element={withSuspense(<PdfToolsPage initialMode="unlock" />)}
            />
            <Route
              path="tools/documents/markdown"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-052"
                  title="마크다운 변환"
                  description="일회성 .md 파일이나 텍스트를 PDF 및 HTML 문서로 변환합니다."
                  icon="article"
                />,
              )}
            />

            {/* 이미지 도구 (SCR-053 ~ SCR-056) */}
            <Route
              path="tools/images/compress"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-053"
                  title="이미지 압축"
                  description="손실·무손실 압축 설정으로 다중 이미지를 브라우저 내부에서 경량화합니다."
                  icon="compress"
                />,
              )}
            />
            <Route
              path="tools/images/resize"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-054"
                  title="이미지 크기 조절"
                  description="종횡비 잠금과 픽셀 단위로 이미지 해상도를 손쉽게 조절합니다."
                  icon="photo_size_select_large"
                />,
              )}
            />
            <Route
              path="tools/images/convert"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-055"
                  title="이미지 포맷 변환"
                  description="JPEG, PNG, WebP, AVIF 포맷 간 로컬 브라우저 변환을 수행합니다."
                  icon="transform"
                />,
              )}
            />
            <Route
              path="tools/images/exif"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-056"
                  title="EXIF 조회·제거"
                  description="GPS 위치 및 촬영 카메라 메타데이터를 확인하고 개인정보를 일괄 제거합니다."
                  icon="privacy_tip"
                />,
              )}
            />

            {/* 개발 도구 (SCR-057 ~ SCR-061) */}
            <Route
              path="tools/development/schema"
              element={withSuspense(<DbmlToolsPage />)}
            />
            <Route
              path="tools/development/cron"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-058"
                  title="Cron 해석·생성"
                  description="5필드 Cron 표현식을 한국어 자연어로 해석하고 다음 5회 실행 시각을 확인합니다."
                  icon="schedule"
                />,
              )}
            />
            <Route
              path="tools/development/regex"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-059"
                  title="정규식 테스터"
                  description="정규표현식 패턴·플래그·캡처 그룹 매치 결과를 실시간으로 검증합니다."
                  icon="regular_expression"
                />,
              )}
            />
            <Route
              path="tools/development/jwt"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-060"
                  title="JWT 디코더·검증"
                  description="JSON Web Token의 Header/Payload와 만료 클레임을 서버 전송 없이 로컬 분석합니다."
                  icon="key"
                />,
              )}
            />
            <Route
              path="tools/development/timestamp"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-061"
                  title="타임스탬프 변환"
                  description="Epoch 초·밀리초와 ISO 8601 / KST 일시를 양방향으로 즉시 변환합니다."
                  icon="update"
                />,
              )}
            />

            {/* 계산기 도구 (SCR-062 ~ SCR-066) */}
            <Route
              path="tools/calculator/dutchpay"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-062"
                  title="더치페이 계산기"
                  description="참여자와 차수별 결제 내역으로 최소 송금 횟수 상계 정산 플랜을 계산합니다."
                  icon="payments"
                />,
              )}
            />
            <Route
              path="tools/calculator/salary"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-063"
                  title="급여·실수령액 계산기"
                  description="2026년 4대 보험 및 소득세 기준을 반영해 예상 월 실수령액을 산출합니다."
                  icon="account_balance_wallet"
                />,
              )}
            />
            <Route
              path="tools/calculator/loan"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-064"
                  title="대출·예적금 계산기"
                  description="원리금균등·원금균등 상환과 예적금 이자를 회차별 스케줄 표로 계산합니다."
                  icon="savings"
                />,
              )}
            />
            <Route
              path="tools/calculator/unit-price"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-065"
                  title="단가 비교 계산기"
                  description="100g, 100ml, 개당 단가를 환산해 여러 상품의 실질 최저가를 비교합니다."
                  icon="compare"
                />,
              )}
            />
            <Route
              path="tools/calculator/date"
              element={withSuspense(
                <PlaceholderPage
                  screenId="SCR-066"
                  title="날짜·D-day 계산기"
                  description="두 날짜 간 일수, D-day 및 주말·공휴일을 제외한 영업일 수를 계산합니다."
                  icon="calendar_today"
                />,
              )}
            />

            {/* v1 레거시 경로 호환 별칭 */}
            <Route
              path="pdf-tools"
              element={withSuspense(<PdfToolsPage />)}
            />
            <Route
              path="dbml-tools"
              element={withSuspense(<DbmlToolsPage />)}
            />
            <Route
              path="docs/*"
              element={withSuspense(<MarkdownDocsPage />)}
            />
            <Route path="ai/*" element={withSuspense(<AiWorkspacePage />)} />

            {/* 404 Not Found */}
            <Route path="*" element={withSuspense(<NotFoundPage />)} />
          </Route>
          </Routes>
        </TrailingSlashRedirect>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
