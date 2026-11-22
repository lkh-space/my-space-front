import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../shared/i18n';
import { AuthProvider, CurrentUser } from '../entities/auth';
import { ToastProvider } from '../shared/ui';
import { AuthFeedbackLayer, PersonalSpaceGuard } from '../widgets/auth';
import { ShellLayout } from '../widgets/layout';

const DashboardPage = lazy(() => import('../pages/dashboard/DashboardPage'));
const PdfToolsPage = lazy(() => import('../pages/pdf-tools/PdfToolsPage'));
const DbmlToolsPage = lazy(() => import('../pages/dbml-tools/DbmlToolsPage'));
const MarkdownDocsPage = lazy(
  () => import('../pages/markdown-docs/MarkdownDocsPage'),
);
const AiWorkspacePage = lazy(() => import('../pages/ai/AiWorkspacePage'));
const ToolsHubPage = lazy(() => import('../pages/tools/ToolsHubPage'));
const CronToolPage = lazy(() => import('../pages/tools/dev/CronToolPage'));
const RegexToolPage = lazy(() => import('../pages/tools/dev/RegexToolPage'));
const JwtToolPage = lazy(() => import('../pages/tools/dev/JwtToolPage'));
const TimestampToolPage = lazy(
  () => import('../pages/tools/dev/TimestampToolPage'),
);
const DutchpayToolPage = lazy(
  () => import('../pages/tools/calc/DutchpayToolPage'),
);
const SalaryToolPage = lazy(
  () => import('../pages/tools/calc/SalaryToolPage'),
);
const LoanToolPage = lazy(() => import('../pages/tools/calc/LoanToolPage'));
const UnitPriceToolPage = lazy(
  () => import('../pages/tools/calc/UnitPriceToolPage'),
);
const DateBusinessToolPage = lazy(
  () => import('../pages/tools/calc/DateBusinessToolPage'),
);
const MarkdownConvertToolPage = lazy(
  () => import('../pages/tools/documents/MarkdownConvertToolPage'),
);
const ImageExifToolPage = lazy(
  () => import('../pages/tools/images/ImageExifToolPage'),
);
const ImageCompressToolPage = lazy(
  () => import('../pages/tools/images/ImageCompressToolPage'),
);
const ImageResizeToolPage = lazy(
  () => import('../pages/tools/images/ImageResizeToolPage'),
);
const ImageConvertToolPage = lazy(
  () => import('../pages/tools/images/ImageConvertToolPage'),
);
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

function withPersonalGuard(node: React.ReactNode): React.ReactElement {
  return <PersonalSpaceGuard>{withSuspense(node)}</PersonalSpaceGuard>;
}

const TrailingSlashRedirect: React.FC<{ children: React.ReactNode }> = ({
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
          <AuthFeedbackLayer />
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
              element={withPersonalGuard(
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
              element={withPersonalGuard(<MarkdownDocsPage />)}
            />
            <Route
              path="spaces/feeds/*"
              element={withPersonalGuard(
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
              element={withPersonalGuard(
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
              element={withPersonalGuard(<AiWorkspacePage />)}
            />

            {/* 도구 영역 (/tools, /tools/*) */}
            <Route
              path="tools"
              element={withSuspense(<ToolsHubPage />)}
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
              element={withSuspense(<MarkdownConvertToolPage />)}
            />

            {/* 이미지 도구 (SCR-053 ~ SCR-056) */}
            <Route
              path="tools/images/compress"
              element={withSuspense(<ImageCompressToolPage />)}
            />
            <Route
              path="tools/images/resize"
              element={withSuspense(<ImageResizeToolPage />)}
            />
            <Route
              path="tools/images/convert"
              element={withSuspense(<ImageConvertToolPage />)}
            />
            <Route
              path="tools/images/exif"
              element={withSuspense(<ImageExifToolPage />)}
            />

            {/* 개발 도구 (SCR-057 ~ SCR-061) */}
            <Route
              path="tools/development/schema"
              element={withSuspense(<DbmlToolsPage />)}
            />
            <Route
              path="tools/development/cron"
              element={withSuspense(<CronToolPage />)}
            />
            <Route
              path="tools/development/regex"
              element={withSuspense(<RegexToolPage />)}
            />
            <Route
              path="tools/development/jwt"
              element={withSuspense(<JwtToolPage />)}
            />
            <Route
              path="tools/development/timestamp"
              element={withSuspense(<TimestampToolPage />)}
            />

            {/* 계산기 도구 (SCR-062 ~ SCR-066) */}
            <Route
              path="tools/calculator/dutchpay"
              element={withSuspense(<DutchpayToolPage />)}
            />
            <Route
              path="tools/calculator/salary"
              element={withSuspense(<SalaryToolPage />)}
            />
            <Route
              path="tools/calculator/loan"
              element={withSuspense(<LoanToolPage />)}
            />
            <Route
              path="tools/calculator/unit-price"
              element={withSuspense(<UnitPriceToolPage />)}
            />
            <Route
              path="tools/calculator/date"
              element={withSuspense(<DateBusinessToolPage />)}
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
              element={withPersonalGuard(<MarkdownDocsPage />)}
            />
            <Route
              path="ai/*"
              element={withPersonalGuard(<AiWorkspacePage />)}
            />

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
