/**
 * @fileoverview 더치페이 다차수 정산 및 최소 송금 플랜 산출 순수 엔진 (SCR-062, FN-020).
 * 브라우저 로컬에서 1원 단위 반올림 오차 없이 참여자별 정산 균형을 보장합니다.
 */

export interface DutchpayParticipant {
  id: string;
  name: string;
}

export interface DutchpayRound {
  id: string;
  title: string;
  payerId: string;
  amount: number;
  participantIds: string[];
}

export interface DutchpayBalance {
  participantId: string;
  name: string;
  paidAmount: number;
  shareAmount: number;
  /** 양수(+)면 받을 금액, 음수(-)면 보낼 금액 */
  netAmount: number;
}

export interface DutchpayTransfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
}

export interface DutchpayRoundBreakdown {
  roundId: string;
  title: string;
  payerName: string;
  amount: number;
  participantCount: number;
  baseShare: number;
  remainder: number;
}

export interface DutchpayResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  totalAmount: number;
  participantCount: number;
  remainderTotal: number;
  balances: DutchpayBalance[];
  transfers: DutchpayTransfer[];
  roundBreakdowns: DutchpayRoundBreakdown[];
}

interface NetEntry {
  id: string;
  name: string;
  remaining: number;
}

/**
 * 참여자 목록과 차수별 결제 내역을 집계해 최소 송금 횟수 상계 정산 플랜을 산출합니다.
 */
export function calculateDutchpay(
  participants: readonly DutchpayParticipant[],
  rounds: readonly DutchpayRound[],
): DutchpayResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const normalizedParticipants = participants.map((p, index) => ({
    id: p.id,
    name: p.name.trim() || `참여자 ${index + 1}`,
  }));

  if (normalizedParticipants.length < 2) {
    errors.push('정산에는 최소 2명의 참여자가 필요합니다.');
  }

  const participantMap = new Map(
    normalizedParticipants.map((p) => [p.id, p] as const),
  );

  const paidMap = new Map<string, number>();
  const shareMap = new Map<string, number>();
  for (const p of normalizedParticipants) {
    paidMap.set(p.id, 0);
    shareMap.set(p.id, 0);
  }

  let totalAmount = 0;
  let remainderTotal = 0;
  const roundBreakdowns: DutchpayRoundBreakdown[] = [];

  for (let i = 0; i < rounds.length; i += 1) {
    const round = rounds[i];
    const label = round.title.trim() || `${i + 1}차 결제`;

    if (!Number.isFinite(round.amount) || round.amount < 0) {
      errors.push(`"${label}"의 결제 금액은 0원 이상이어야 합니다.`);
      continue;
    }

    let roundedAmount = round.amount;
    if (!Number.isInteger(round.amount)) {
      roundedAmount = Math.round(round.amount);
      warnings.push(
        `"${label}" 금액(${round.amount}원)을 1원 단위(${roundedAmount.toLocaleString('ko-KR')}원)로 반올림했습니다.`,
      );
    }

    const payer = participantMap.get(round.payerId);
    if (!payer) {
      errors.push(`"${label}"의 결제자를 유효한 참여자 중에서 선택해주세요.`);
      continue;
    }

    const uniqueShareIds = Array.from(
      new Set(round.participantIds.filter((id) => participantMap.has(id))),
    );

    if (roundedAmount > 0 && uniqueShareIds.length === 0) {
      errors.push(
        `"${label}"에 분담 참여자를 1명 이상 선택해주세요.`,
      );
      continue;
    }

    totalAmount += roundedAmount;
    paidMap.set(payer.id, (paidMap.get(payer.id) ?? 0) + roundedAmount);

    if (uniqueShareIds.length === 0) {
      roundBreakdowns.push({
        roundId: round.id,
        title: label,
        payerName: payer.name,
        amount: roundedAmount,
        participantCount: 0,
        baseShare: 0,
        remainder: 0,
      });
      continue;
    }

    const count = uniqueShareIds.length;
    const baseShare = Math.floor(roundedAmount / count);
    const remainder = roundedAmount % count;
    remainderTotal += remainder;

    // 1원 미만 자투리는 결제자를 제외한 분담자부터 우선 분배해 차수 합계를 정확히 일치시킴
    const distributionOrder = [
      ...uniqueShareIds.filter((id) => id !== payer.id),
      ...uniqueShareIds.filter((id) => id === payer.id),
    ];

    for (let idx = 0; idx < distributionOrder.length; idx += 1) {
      const targetId = distributionOrder[idx];
      const extra = idx < remainder ? 1 : 0;
      shareMap.set(targetId, (shareMap.get(targetId) ?? 0) + baseShare + extra);
    }

    roundBreakdowns.push({
      roundId: round.id,
      title: label,
      payerName: payer.name,
      amount: roundedAmount,
      participantCount: count,
      baseShare,
      remainder,
    });
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      warnings,
      totalAmount: 0,
      participantCount: normalizedParticipants.length,
      remainderTotal: 0,
      balances: [],
      transfers: [],
      roundBreakdowns: [],
    };
  }

  if (rounds.length === 0 || totalAmount === 0) {
    warnings.push('결제 항목에 1원 이상을 입력하면 송금 정산 플랜이 생성됩니다.');
  }

  if (remainderTotal > 0) {
    warnings.push(
      `1원 단위 나눗셈 자투리 총 ${remainderTotal.toLocaleString('ko-KR')}원이 정산 합계 일치를 위해 분배되었습니다.`,
    );
  }

  const balances: DutchpayBalance[] = normalizedParticipants.map((p) => {
    const paidAmount = paidMap.get(p.id) ?? 0;
    const shareAmount = shareMap.get(p.id) ?? 0;
    return {
      participantId: p.id,
      name: p.name,
      paidAmount,
      shareAmount,
      netAmount: paidAmount - shareAmount,
    };
  });

  const transfers = computeMinimalTransfers(balances);

  return {
    valid: true,
    errors: [],
    warnings,
    totalAmount,
    participantCount: normalizedParticipants.length,
    remainderTotal,
    balances,
    transfers,
    roundBreakdowns,
  };
}

/**
 * 받을 금액(양수)과 보낼 금액(음수)의 상계 정산 송금 경로를 최소화합니다.
 * 1단계로 1:1 정확히 일치하는 쌍을 우선 상계해 불필요한 쪼개기를 줄이고,
 * 2단계로 내림차순 탐욕 매칭을 수행합니다.
 */
function computeMinimalTransfers(
  balances: readonly DutchpayBalance[],
): DutchpayTransfer[] {
  const creditors: NetEntry[] = balances
    .filter((b) => b.netAmount > 0)
    .map((b) => ({ id: b.participantId, name: b.name, remaining: b.netAmount }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const debtors: NetEntry[] = balances
    .filter((b) => b.netAmount < 0)
    .map((b) => ({
      id: b.participantId,
      name: b.name,
      remaining: Math.abs(b.netAmount),
    }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const transfers: DutchpayTransfer[] = [];

  // 1단계: 정확히 금액이 일치하는 보낼 사람 - 받을 사람 우선 상계
  for (const debtor of debtors) {
    if (debtor.remaining === 0) continue;
    const exactCreditor = creditors.find(
      (c) => c.remaining === debtor.remaining && c.remaining > 0,
    );
    if (exactCreditor) {
      transfers.push({
        fromId: debtor.id,
        fromName: debtor.name,
        toId: exactCreditor.id,
        toName: exactCreditor.name,
        amount: debtor.remaining,
      });
      debtor.remaining = 0;
      exactCreditor.remaining = 0;
    }
  }

  // 2단계: 잔여 금액 내림차순 탐욕 매칭
  let dIdx = 0;
  let cIdx = 0;
  while (dIdx < debtors.length && cIdx < creditors.length) {
    const debtor = debtors[dIdx];
    const creditor = creditors[cIdx];

    if (debtor.remaining === 0) {
      dIdx += 1;
      continue;
    }
    if (creditor.remaining === 0) {
      cIdx += 1;
      continue;
    }

    const transferAmount = Math.min(debtor.remaining, creditor.remaining);
    if (transferAmount > 0) {
      transfers.push({
        fromId: debtor.id,
        fromName: debtor.name,
        toId: creditor.id,
        toName: creditor.name,
        amount: transferAmount,
      });
      debtor.remaining -= transferAmount;
      creditor.remaining -= transferAmount;
    }

    if (debtor.remaining === 0) dIdx += 1;
    if (creditor.remaining === 0) cIdx += 1;
  }

  return transfers;
}

/**
 * 메신저 붙여넣기용 한국어 정산 요약 텍스트를 생성합니다.
 */
export function formatDutchpaySummaryText(result: DutchpayResult): string {
  if (!result.valid) return '';

  const lines: string[] = [];
  lines.push('[더치페이 정산 내역]');
  lines.push(`총 결제 금액: ${result.totalAmount.toLocaleString('ko-KR')}원 (${result.participantCount}명)`);
  lines.push('');

  if (result.roundBreakdowns.length > 0) {
    lines.push('■ 결제 항목');
    for (const round of result.roundBreakdowns) {
      lines.push(
        `- ${round.title}: ${round.amount.toLocaleString('ko-KR')}원 (결제: ${round.payerName}, ${round.participantCount}명 분담)`,
      );
    }
    lines.push('');
  }

  lines.push('■ 송금 플랜');
  if (result.transfers.length === 0) {
    lines.push('- 추가 송금이 필요하지 않습니다.');
  } else {
    for (const t of result.transfers) {
      lines.push(
        `- ${t.fromName} → ${t.toName}: ${t.amount.toLocaleString('ko-KR')}원`,
      );
    }
  }

  lines.push('');
  lines.push('■ 참여자별 부담 내역');
  for (const b of result.balances) {
    lines.push(
      `- ${b.name}: 결제 ${b.paidAmount.toLocaleString('ko-KR')}원 / 부담 ${b.shareAmount.toLocaleString('ko-KR')}원`,
    );
  }

  return lines.join('\n');
}
