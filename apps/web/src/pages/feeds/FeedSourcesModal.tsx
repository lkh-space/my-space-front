import React, { useEffect, useState } from 'react';
import {
  formatFeedTimestamp,
  validateFeedUrl,
  type FeedSource,
  type FeedSourceStatus,
} from '../../entities/feed';
import {
  Button,
  InlineCallout,
  ModalDialog,
  StatusBadge,
  TextInput,
  type StatusBadgeVariant,
} from '../../shared/ui';

export interface FeedSourcesModalProps {
  isOpen: boolean;
  sources: FeedSource[];
  isGuest: boolean;
  isBusy: boolean;
  onClose: () => void;
  onCreateSource: (url: string) => Promise<void>;
  onToggleSourceActive: (source: FeedSource) => Promise<void>;
  onSyncSource: (source: FeedSource) => Promise<void>;
  onDeleteSource: (source: FeedSource) => Promise<void>;
}

function getSourceStatusBadge(status: FeedSourceStatus): {
  label: string;
  variant: StatusBadgeVariant;
  icon: string;
} {
  switch (status) {
    case 'ACTIVE':
      return { label: '활성', variant: 'success', icon: 'check_circle' };
    case 'SYNCING':
      return { label: '수집 중', variant: 'info', icon: 'sync' };
    case 'ERROR':
      return { label: '오류', variant: 'danger', icon: 'error' };
    case 'PAUSED':
      return { label: '일시중지', variant: 'neutral', icon: 'pause_circle' };
  }
}

export const FeedSourcesModal: React.FC<FeedSourcesModalProps> = ({
  isOpen,
  sources,
  isGuest,
  isBusy,
  onClose,
  onCreateSource,
  onToggleSourceActive,
  onSyncSource,
  onDeleteSource,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] =
    useState<FeedSource | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setUrlInput('');
    setFormError(null);
    setPendingId(null);
    setConfirmDeleteTarget(null);
  }, [isOpen]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = urlInput.trim();
    const validationError = validateFeedUrl(trimmed);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setFormError(null);
    try {
      await onCreateSource(trimmed);
      setUrlInput('');
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'RSS/Atom 피드 출처를 등록하지 못했습니다.',
      );
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title="구독 출처 관리"
      description="기술 블로그의 RSS 2.0 / Atom 피드 URL을 등록하고 수집 상태 및 일시중지를 관리합니다."
      footer={
        <Button variant="secondary" size="md" onClick={onClose}>
          닫기
        </Button>
      }
    >
      <div className="feeds-modal-stack">
        <form
          className="feeds-modal-form"
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
        >
          <TextInput
            label="새 RSS / Atom 피드 URL"
            type="url"
            placeholder="https://example.com/rss.xml"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            errorMessage={formError ?? undefined}
          />
          <div className="feeds-modal-item-actions">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={isBusy}
              isLoading={isBusy && pendingId === null}
            >
              피드 출처 등록
            </Button>
          </div>
        </form>

        {confirmDeleteTarget && (
          <InlineCallout
            variant="danger"
            title={`'${confirmDeleteTarget.title}' 출처를 삭제하시겠습니까?`}
            action={
              <div className="feeds-modal-item-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfirmDeleteTarget(null)}
                >
                  취소
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={isBusy}
                  onClick={async () => {
                    const target = confirmDeleteTarget;
                    setPendingId(target.id);
                    try {
                      await onDeleteSource(target);
                      setConfirmDeleteTarget(null);
                    } finally {
                      setPendingId(null);
                    }
                  }}
                >
                  출처·소속 글 삭제
                </Button>
              </div>
            }
          >
            출처를 삭제하면 해당 출처에서 수집된 피드 글도 함께 삭제됩니다.
          </InlineCallout>
        )}

        {sources.length === 0 ? (
          <InlineCallout variant="info" title="구독 중인 출처 없음">
            구독할 RSS 또는 Atom 피드 URL을 위 입력란에 추가해 보세요.
          </InlineCallout>
        ) : (
          <ul className="feeds-modal-list" aria-label="등록된 RSS 출처 목록">
            {sources.map((source) => {
              const badge = getSourceStatusBadge(source.status);
              const isPaused = source.status === 'PAUSED';
              const isRowBusy = isBusy && pendingId === source.id;

              return (
                <li key={source.id} className="feeds-modal-list-item">
                  <div className="feeds-modal-item-info">
                    <div className="feed-item-badge-group">
                      <StatusBadge variant={badge.variant} icon={badge.icon}>
                        {badge.label}
                      </StatusBadge>
                    </div>
                    <strong className="feeds-modal-item-title">
                      {source.title}
                    </strong>
                    <span className="feeds-modal-item-meta">{source.url}</span>
                    <span className="feeds-modal-item-meta">
                      최근 수집: {formatFeedTimestamp(source.lastSuccessAt)}
                    </span>
                  </div>

                  <div className="feeds-modal-item-actions">
                    {!isGuest && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isBusy || isPaused}
                        isLoading={isRowBusy}
                        onClick={async () => {
                          setPendingId(source.id);
                          try {
                            await onSyncSource(source);
                          } finally {
                            setPendingId(null);
                          }
                        }}
                      >
                        지금 수집
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      onClick={async () => {
                        setPendingId(source.id);
                        try {
                          await onToggleSourceActive(source);
                        } finally {
                          setPendingId(null);
                        }
                      }}
                    >
                      {isPaused ? '재개' : '일시중지'}
                    </Button>
                    <Button
                      variant="dangerGhost"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteTarget(source)}
                    >
                      삭제
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ModalDialog>
  );
};

export default FeedSourcesModal;
