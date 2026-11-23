import React from 'react';
import { NeuralStreamSession } from '../../../entities/ai';

interface NeuralStreamListProps {
  sessions: NeuralStreamSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
}

export const NeuralStreamList: React.FC<NeuralStreamListProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
}) => {
  return (
    <div className="neural-streams-widget" aria-label="AI 대화 이력 목록">
      <div className="neural-streams-header">
        <span className="streams-header-title">대화 이력</span>
        <button
          type="button"
          className="streams-add-btn"
          onClick={onNewSession}
          title="새 대화 시작"
          aria-label="새 대화 시작"
        >
          <span className="material-symbols-outlined text-[14px]">add</span>
        </button>
      </div>

      {sessions.length === 0 ? (
        <p className="streams-empty-hint">
          대화 이력이 없습니다. 새 대화를 시작해 보세요.
        </p>
      ) : (
        <div className="neural-streams-list" role="list">
          {sessions.map((session) => {
            const isActive = session.id === activeSessionId;
            const isLive = session.status === 'LIVE';

            return (
              <button
                key={session.id}
                type="button"
                role="listitem"
                aria-current={isActive ? 'true' : undefined}
                className={`neural-stream-item ${isActive ? 'stream-active' : ''}`}
                onClick={() => onSelectSession(session.id)}
              >
                <div className="stream-item-main">
                  <span
                    className={`stream-status-dot ${
                      isLive ? 'dot-live' : 'dot-idle'
                    }`}
                  />
                  <span className="stream-title" title={session.title}>
                    {session.title}
                  </span>
                </div>
                <span
                  className={`stream-tag ${
                    isLive ? 'tag-live' : 'tag-muted'
                  }`}
                >
                  {isLive ? '진행 중' : '대기'}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
