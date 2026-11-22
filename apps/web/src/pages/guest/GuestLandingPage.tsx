import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../../shared/i18n';
import './guest-landing.css';

function getSafeRedirectTarget(rawRedirect: string | null): string {
  if (!rawRedirect) {
    return '/';
  }
  const trimmed = rawRedirect.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return '/';
}

export const GuestLandingPage: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const redirectTarget = getSafeRedirectTarget(searchParams.get('redirect'));

  return (
    <div className="guest-landing-shell">
      <main className="guest-landing-card" aria-labelledby="guest-landing-title">
        <div className="guest-landing-badge">
          <span className="material-symbols-outlined" aria-hidden="true">
            visibility
          </span>
          <span>SCR-090 · 체험 모드 안내</span>
        </div>

        <h1 id="guest-landing-title" className="guest-landing-title">
          {t('guest.landingTitle')}
        </h1>

        <p className="guest-landing-subtitle">{t('guest.landingSubtitle')}</p>

        <ul className="guest-landing-rules">
          <li className="guest-rule-item">
            <span className="material-symbols-outlined rule-icon" aria-hidden="true">
              memory
            </span>
            <div>
              <strong>인메모리 샌드박스 동작</strong>
              <p>
                노트·피드·일정에서 변경한 내용은 브라우저 메모리에만 임시
                반영되며 새로고침하면 샘플 데이터로 복원됩니다.
              </p>
            </div>
          </li>
          <li className="guest-rule-item">
            <span className="material-symbols-outlined rule-icon" aria-hidden="true">
              shield_lock
            </span>
            <div>
              <strong>15종 로컬 브라우저 도구 무제한 사용</strong>
              <p>
                PDF 병합·분할, 이미지 변환, 정규식·JWT·계산기 등 로컬 도구는
                외부 서버 전송 없이 브라우저 내부에서 즉시 동작합니다.
              </p>
            </div>
          </li>
          <li className="guest-rule-item">
            <span className="material-symbols-outlined rule-icon" aria-hidden="true">
              block
            </span>
            <div>
              <strong>개인 저장소 및 실서버 AI 호출 분리</strong>
              <p>
                주 사용자의 개인 DB 쓰기와 실제 AI 모델 호출은 서버 인가 단계에서
                차단되며, 상단 안내 배지에서 언제든 샘플을 초기화할 수 있습니다.
              </p>
            </div>
          </li>
        </ul>

        <div className="guest-landing-actions">
          <Link to={redirectTarget} className="guest-landing-primary-btn">
            <span>{t('guest.startBtn')}</span>
            <span className="material-symbols-outlined" aria-hidden="true">
              arrow_forward
            </span>
          </Link>
          <Link to="/tools" className="guest-landing-secondary-btn">
            <span>{t('guest.openToolsBtn')}</span>
          </Link>
        </div>
      </main>
    </div>
  );
};

export default GuestLandingPage;
