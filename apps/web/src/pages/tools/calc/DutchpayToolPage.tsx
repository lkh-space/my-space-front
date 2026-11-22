import React, { useMemo, useState } from 'react';
import {
  calculateDutchpay,
  formatDutchpaySummaryText,
  type DutchpayParticipant,
  type DutchpayRound,
} from '../../../features/calculators';
import {
  Button,
  FilterChip,
  InlineCallout,
  StateView,
  StatusBadge,
  TextInput,
  useToast,
} from '../../../shared/ui';
import './calc-tools.css';

const INITIAL_PARTICIPANTS: DutchpayParticipant[] = [
  { id: 'p-1', name: '김민수' },
  { id: 'p-2', name: '이지은' },
  { id: 'p-3', name: '박준호' },
  { id: 'p-4', name: '최유진' },
];

const INITIAL_ROUNDS: DutchpayRound[] = [
  {
    id: 'r-1',
    title: '1차 식사',
    payerId: 'p-1',
    amount: 112_000,
    participantIds: ['p-1', 'p-2', 'p-3', 'p-4'],
  },
  {
    id: 'r-2',
    title: '2차 카페',
    payerId: 'p-2',
    amount: 24_500,
    participantIds: ['p-1', 'p-2', 'p-4'],
  },
];

export const DutchpayToolPage: React.FC = () => {
  const { showToast } = useToast();
  const [participants, setParticipants] =
    useState<DutchpayParticipant[]>(INITIAL_PARTICIPANTS);
  const [rounds, setRounds] = useState<DutchpayRound[]>(INITIAL_ROUNDS);
  const [newParticipantName, setNewParticipantName] = useState('');
  const [nextIdSeq, setNextIdSeq] = useState(5);

  const result = useMemo(
    () => calculateDutchpay(participants, rounds),
    [participants, rounds],
  );

  const handleAddParticipant = () => {
    const trimmed = newParticipantName.trim();
    const name = trimmed || `참여자 ${participants.length + 1}`;
    const newId = `p-${nextIdSeq}`;
    setNextIdSeq((prev) => prev + 1);
    setParticipants((prev) => [...prev, { id: newId, name }]);
    setRounds((prev) =>
      prev.map((round) => ({
        ...round,
        participantIds: [...round.participantIds, newId],
      })),
    );
    setNewParticipantName('');
  };

  const handleRenameParticipant = (id: string, name: string) => {
    setParticipants((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name } : p)),
    );
  };

  const handleRemoveParticipant = (id: string) => {
    const remaining = participants.filter((p) => p.id !== id);
    const fallbackPayerId = remaining[0]?.id ?? '';
    setParticipants(remaining);
    setRounds((prev) =>
      prev.map((round) => ({
        ...round,
        payerId: round.payerId === id ? fallbackPayerId : round.payerId,
        participantIds: round.participantIds.filter((pid) => pid !== id),
      })),
    );
  };

  const handleAddRound = () => {
    const roundSeq = rounds.length + 1;
    const defaultPayerId = participants[0]?.id ?? '';
    const newRound: DutchpayRound = {
      id: `r-${Date.now()}-${roundSeq}`,
      title: `${roundSeq}차 결제`,
      payerId: defaultPayerId,
      amount: 0,
      participantIds: participants.map((p) => p.id),
    };
    setRounds((prev) => [...prev, newRound]);
  };

  const handleRemoveRound = (roundId: string) => {
    setRounds((prev) => prev.filter((r) => r.id !== roundId));
  };

  const handleUpdateRound = (
    roundId: string,
    patch: Partial<DutchpayRound>,
  ) => {
    setRounds((prev) =>
      prev.map((round) =>
        round.id === roundId ? { ...round, ...patch } : round,
      ),
    );
  };

  const handleToggleRoundParticipant = (roundId: string, participantId: string) => {
    setRounds((prev) =>
      prev.map((round) => {
        if (round.id !== roundId) return round;
        const exists = round.participantIds.includes(participantId);
        return {
          ...round,
          participantIds: exists
            ? round.participantIds.filter((id) => id !== participantId)
            : [...round.participantIds, participantId],
        };
      }),
    );
  };

  const handleSelectAllRoundParticipants = (roundId: string) => {
    setRounds((prev) =>
      prev.map((round) =>
        round.id === roundId
          ? { ...round, participantIds: participants.map((p) => p.id) }
          : round,
      ),
    );
  };

  const handleReset = () => {
    setParticipants(INITIAL_PARTICIPANTS);
    setRounds(INITIAL_ROUNDS);
    setNewParticipantName('');
    showToast({ message: '기본 예시 데이터로 초기화했습니다.', variant: 'info' });
  };

  const handleClearRounds = () => {
    setRounds([]);
  };

  const handleCopySummary = async () => {
    if (!result.valid) return;
    const summaryText = formatDutchpaySummaryText(result);
    try {
      await navigator.clipboard?.writeText(summaryText);
      showToast({
        message: '정산 요약 텍스트를 클립보드에 복사했습니다.',
        variant: 'success',
      });
    } catch {
      showToast({
        message: '클립보드 복사에 실패했습니다.',
        variant: 'danger',
      });
    }
  };

  return (
    <div className="calc-tool-page">
      <header className="calc-tool-header">
        <div className="calc-tool-heading">
          <div className="calc-tool-title-row">
            <h1 className="calc-tool-title">더치페이 계산기</h1>
            <StatusBadge variant="success">
              100% 브라우저 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="calc-tool-subtitle">
            차수별 결제자와 실제 분담 참여자를 기록하면 최소 송금 횟수 상계 정산 플랜을 즉시 계산합니다.
          </p>
        </div>

        <div className="calc-tool-header-actions">
          <Button variant="secondary" size="sm" onClick={handleReset}>
            예시 불러오기
          </Button>
          <Button variant="ghost" size="sm" onClick={handleClearRounds}>
            결제 내역 비우기
          </Button>
        </div>
      </header>

      <div className="calc-two-col">
        {/* 좌측: 참여자 & 차수별 결제 입력 */}
        <div className="calc-col-stack">
          <section className="calc-panel" aria-label="참여자 관리">
            <div className="calc-panel-header">
              <h2 className="calc-panel-title">
                참여자 목록 ({participants.length}명)
              </h2>
            </div>

            <div className="calc-form-row">
              <div className="calc-form-grow">
                <TextInput
                  label="새 참여자 이름"
                  placeholder="예: 정서연"
                  value={newParticipantName}
                  onChange={(e) => setNewParticipantName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddParticipant();
                    }
                  }}
                />
              </div>
              <Button variant="primary" onClick={handleAddParticipant}>
                + 참여자 추가
              </Button>
            </div>

            <div className="calc-chip-row">
              {participants.map((p, idx) => (
                <div
                  key={p.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <input
                    aria-label={`참여자 ${idx + 1} 이름`}
                    className="calc-inline-input"
                    style={{ width: '96px' }}
                    value={p.name}
                    onChange={(e) =>
                      handleRenameParticipant(p.id, e.target.value)
                    }
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${p.name || `참여자 ${idx + 1}`} 삭제`}
                    onClick={() => handleRemoveParticipant(p.id)}
                  >
                    ×
                  </Button>
                </div>
              ))}
            </div>
          </section>

          <section className="calc-panel" aria-label="결제 항목 관리">
            <div className="calc-panel-header">
              <h2 className="calc-panel-title">
                결제 항목 ({rounds.length}건)
              </h2>
              <Button variant="secondary" size="sm" onClick={handleAddRound}>
                + 결제 차수 추가
              </Button>
            </div>

            {rounds.length === 0 ? (
              <StateView
                kind="empty"
                compact
                title="등록된 결제 내역이 없습니다"
                description="결제 차수를 추가해 누가 얼마를 결제했는지 기록해보세요."
                action={
                  <Button variant="primary" size="sm" onClick={handleAddRound}>
                    + 결제 차수 추가
                  </Button>
                }
              />
            ) : (
              rounds.map((round, index) => (
                <div key={round.id} className="dutch-round-card">
                  <div className="dutch-round-header">
                    <span className="dutch-round-badge">
                      #{index + 1} 결제 내역
                    </span>
                    <Button
                      variant="dangerGhost"
                      size="sm"
                      onClick={() => handleRemoveRound(round.id)}
                    >
                      항목 삭제
                    </Button>
                  </div>

                  <div className="calc-form-grid-2">
                    <TextInput
                      label="항목명"
                      value={round.title}
                      onChange={(e) =>
                        handleUpdateRound(round.id, { title: e.target.value })
                      }
                    />
                    <TextInput
                      label="결제 금액"
                      type="number"
                      min={0}
                      suffix="원"
                      value={String(round.amount)}
                      onChange={(e) =>
                        handleUpdateRound(round.id, {
                          amount:
                            e.target.value === '' ? 0 : Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="calc-select-group">
                    <label
                      htmlFor={`payer-${round.id}`}
                      className="calc-field-label"
                    >
                      결제자
                    </label>
                    <select
                      id={`payer-${round.id}`}
                      className="calc-select"
                      value={round.payerId}
                      onChange={(e) =>
                        handleUpdateRound(round.id, { payerId: e.target.value })
                      }
                    >
                      {participants.length === 0 && (
                        <option value="">참여자를 먼저 추가하세요</option>
                      )}
                      {participants.map((p, idx) => (
                        <option key={p.id} value={p.id}>
                          {p.name.trim() || `참여자 ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '6px',
                      }}
                    >
                      <span className="calc-field-label">
                        분담 참여자 ({round.participantIds.length}명)
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          handleSelectAllRoundParticipants(round.id)
                        }
                      >
                        전체 선택
                      </Button>
                    </div>
                    <div className="calc-chip-row">
                      {participants.map((p, idx) => (
                        <FilterChip
                          key={p.id}
                          label={p.name.trim() || `참여자 ${idx + 1}`}
                          selected={round.participantIds.includes(p.id)}
                          onClick={() =>
                            handleToggleRoundParticipant(round.id, p.id)
                          }
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ))
            )}
          </section>
        </div>

        {/* 우측: 정산 결과 및 최소 송금 플랜 */}
        <section className="calc-panel" aria-label="정산 결과">
          <div className="calc-panel-header">
            <h2 className="calc-panel-title">최소 송금 정산 플랜</h2>
            <Button
              variant="primary"
              size="sm"
              disabled={!result.valid}
              onClick={handleCopySummary}
            >
              정산서 복사
            </Button>
          </div>

          {!result.valid ? (
            <InlineCallout variant="danger" title="입력을 확인해주세요">
              <ul className="calc-source-list">
                {result.errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </InlineCallout>
          ) : (
            <>
              <div className="calc-kpi-grid">
                <div className="calc-kpi-card is-highlight">
                  <span className="calc-kpi-label">총 정산 금액</span>
                  <span className="calc-kpi-value">
                    {result.totalAmount.toLocaleString('ko-KR')}원
                  </span>
                  <span className="calc-kpi-sub">
                    참여자 {result.participantCount}명 · {rounds.length}건
                  </span>
                </div>
                <div className="calc-kpi-card">
                  <span className="calc-kpi-label">최소 송금 횟수</span>
                  <span className="calc-kpi-value">
                    {result.transfers.length}건
                  </span>
                  <span className="calc-kpi-sub">
                    다차수 상계 정산 완료
                  </span>
                </div>
              </div>

              {result.warnings.length > 0 && (
                <InlineCallout variant="warning" title="안내">
                  <ul className="calc-source-list">
                    {result.warnings.map((warn) => (
                      <li key={warn}>{warn}</li>
                    ))}
                  </ul>
                </InlineCallout>
              )}

              <div>
                <h3
                  className="calc-field-label"
                  style={{ marginBottom: '8px', display: 'block' }}
                >
                  송금 안내
                </h3>
                {result.transfers.length === 0 ? (
                  <StateView
                    kind="success"
                    compact
                    title="추가 송금이 필요하지 않습니다"
                    description="모든 참여자의 결제액과 분담액이 일치합니다."
                  />
                ) : (
                  <div className="dutch-transfer-list">
                    {result.transfers.map((t) => (
                      <div
                        key={`${t.fromId}-${t.toId}`}
                        className="dutch-transfer-item"
                      >
                        <div className="dutch-transfer-route">
                          <span>{t.fromName}</span>
                          <span className="dutch-transfer-arrow" aria-hidden="true">
                            →
                          </span>
                          <span>{t.toName}</span>
                        </div>
                        <span className="dutch-transfer-amount">
                          {t.amount.toLocaleString('ko-KR')}원
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3
                  className="calc-field-label"
                  style={{ marginBottom: '8px', display: 'block' }}
                >
                  참여자별 결제 · 부담 요약
                </h3>
                <div className="calc-table-wrap">
                  <table className="calc-table">
                    <thead>
                      <tr>
                        <th>참여자</th>
                        <th className="num">선결제 금액</th>
                        <th className="num">실 부담 금액</th>
                        <th className="num">정산 차액</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.balances.map((b) => (
                        <tr key={b.participantId}>
                          <td>{b.name}</td>
                          <td className="num">
                            {b.paidAmount.toLocaleString('ko-KR')}원
                          </td>
                          <td className="num">
                            {b.shareAmount.toLocaleString('ko-KR')}원
                          </td>
                          <td
                            className={`num ${
                              b.netAmount > 0
                                ? 'calc-num-positive'
                                : b.netAmount < 0
                                  ? 'calc-num-negative'
                                  : ''
                            }`}
                          >
                            {b.netAmount > 0
                              ? `+${b.netAmount.toLocaleString('ko-KR')}원 (받음)`
                              : b.netAmount < 0
                                ? `${b.netAmount.toLocaleString('ko-KR')}원 (보냄)`
                                : '0원'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default DutchpayToolPage;
