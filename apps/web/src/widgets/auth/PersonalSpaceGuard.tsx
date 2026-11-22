import React from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUser } from '../../entities/auth';
import { Button, StateView } from '../../shared/ui';
import './auth-ui.css';

export interface PersonalSpaceGuardProps {
  children: React.ReactNode;
}

/**
 * 개인 공간 라우트(/notifications, /spaces/*, /docs/*, /ai/*) 전용 인증/세션 격리 가드 (FE-008, FE-005)
 * - 인증 확인 중에는 개인 화면을 렌더링하지 않는다.
 * - 미인증 시 방문자 모드로 자동 전환하지 않고 로그인 안내를 노출한다.
 * - 계정·역할·세션 세대가 바뀌면 React key를 변경해 하위 컴포넌트 상태를 완전히 초기화한다.
 */
export const PersonalSpaceGuard: React.FC<PersonalSpaceGuardProps> = ({
  children,
}) => {
  const { user, role, isLoading, sessionGeneration, redirectToLogin } =
    useCurrentUser();

  if (isLoading) {
    return (
      <div className="auth-guard-container">
        <div
          className="auth-guard-checking"
          role="status"
          aria-live="polite"
          aria-label="인증 상태 확인 중"
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            progress_activity
          </span>
          <span>인증 상태를 확인하는 중입니다...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="auth-guard-container">
        <div className="auth-guard-card">
          <StateView
            kind="error"
            icon="lock"
            title="로그인이 필요합니다"
            description="개인 공간은 인증된 세션에서만 접근할 수 있으며, 미인증 상태에서는 체험 모드로 자동 전환되지 않습니다."
            action={
              <Button variant="primary" onClick={redirectToLogin}>
                Authelia 로그인으로 이동
              </Button>
            }
            secondaryAction={
              <Link to="/tools" className="auth-guard-tools-link">
                로컬 도구 사용하기
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <React.Fragment
      key={`${user.username}:${role ?? 'OWNER'}:${sessionGeneration}`}
    >
      {children}
    </React.Fragment>
  );
};

export default PersonalSpaceGuard;
