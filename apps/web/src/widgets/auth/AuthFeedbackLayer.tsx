import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCurrentUser } from '../../entities/auth';
import { guestSandboxStore } from '../../entities/sandbox';
import { subscribeHttpAuthEvents } from '../../shared/api';
import { Button, ModalDialog, useOptionalToast } from '../../shared/ui';
import {
  resetInMemoryRecentTasks,
  setStoragePersistenceMode,
} from '../../shared/utils/storage';
import './auth-ui.css';

/**
 * 전역 401 세션 만료 모달, 403 인가 실패/Origin 차단 안내, 및
 * 방문자 인메모리 샌드박스 수명주기 동기화를 담당하는 계층 (FE-008, FE-005)
 */
export const AuthFeedbackLayer: React.FC = () => {
  const {
    isGuest,
    sessionExpired,
    originRejectedMessage,
    dismissOriginRejected,
    redirectToLogin,
    registerSessionCleanup,
  } = useCurrentUser();
  const toast = useOptionalToast();
  const navigate = useNavigate();
  const location = useLocation();

  // 현재 사용자 역할에 맞춰 방문자 인메모리 샌드박스 및 저장소 모드 동기화
  useEffect(() => {
    guestSandboxStore.setGuestMode(isGuest);
    setStoragePersistenceMode(isGuest ? 'memory' : 'local');
  }, [isGuest]);

  // 로그아웃·역할 변경·세션 만료 시 방문자 샌드박스 및 인메모리 작업 이력 즉시 초기화
  useEffect(() => {
    return registerSessionCleanup(() => {
      guestSandboxStore.resetToInitialSeed();
      resetInMemoryRecentTasks();
    });
  }, [registerSessionCleanup]);

  // 403 인가 실패 시 오류 토스트 출력 및 이전 화면 복귀
  useEffect(() => {
    return subscribeHttpAuthEvents((event) => {
      if (event.type !== 'forbidden') {
        return;
      }
      toast?.showToast({
        message: '접근 권한이 없는 기능입니다. 이전 화면으로 이동합니다.',
        variant: 'danger',
      });
      if (location.pathname !== '/') {
        navigate(-1);
      }
    });
  }, [toast, navigate, location.pathname]);

  return (
    <>
      <ModalDialog
        isOpen={sessionExpired}
        onClose={() => undefined}
        title="세션이 만료되었습니다"
        closeOnBackdropClick={false}
        closeOnEscape={false}
        size="sm"
        footer={
          <Button variant="primary" onClick={redirectToLogin}>
            다시 로그인하기
          </Button>
        }
      >
        <p className="auth-modal-notice-text">
          세션이 만료되었습니다. 다시 로그인해 주세요.
        </p>
        <p className="auth-modal-subtext">
          보안을 위해 브라우저 메모리의 임시 상태와 캐시를 초기화했습니다.
        </p>
      </ModalDialog>

      <ModalDialog
        isOpen={Boolean(originRejectedMessage)}
        onClose={dismissOriginRejected}
        title="요청 출처가 차단되었습니다"
        size="sm"
        footer={
          <Button variant="primary" onClick={dismissOriginRejected}>
            확인
          </Button>
        }
      >
        <p className="auth-modal-notice-text">{originRejectedMessage}</p>
        <p className="auth-modal-subtext">
          자동 재시도나 체험 모드 전환 없이 차단되었습니다. 공식 접속 주소에서
          페이지를 새로고침해 주세요.
        </p>
      </ModalDialog>
    </>
  );
};

export default AuthFeedbackLayer;
