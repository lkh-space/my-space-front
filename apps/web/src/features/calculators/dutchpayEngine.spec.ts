import { describe, expect, it } from 'vitest';
import {
  calculateDutchpay,
  formatDutchpaySummaryText,
  type DutchpayParticipant,
  type DutchpayRound,
} from './dutchpayEngine';

describe('dutchpayEngine', () => {
  it('1원 단위 나눗셈 자투리를 분배하더라도 총 결제액과 총 부담액 합계가 정확히 일치해야 한다', () => {
    const participants: DutchpayParticipant[] = [
      { id: 'a', name: '김민수' },
      { id: 'b', name: '이지은' },
      { id: 'c', name: '박준호' },
    ];
    const rounds: DutchpayRound[] = [
      {
        id: 'r1',
        title: '1차 식사',
        payerId: 'a',
        amount: 10_000,
        participantIds: ['a', 'b', 'c'],
      },
    ];

    const result = calculateDutchpay(participants, rounds);

    expect(result.valid).toBe(true);
    expect(result.totalAmount).toBe(10_000);
    expect(result.remainderTotal).toBe(1);

    const sumPaid = result.balances.reduce((acc, b) => acc + b.paidAmount, 0);
    const sumShare = result.balances.reduce((acc, b) => acc + b.shareAmount, 0);
    const sumNet = result.balances.reduce((acc, b) => acc + b.netAmount, 0);
    expect(sumPaid).toBe(10_000);
    expect(sumShare).toBe(10_000);
    expect(sumNet).toBe(0);

    // 비결제자 b부터 1원 자투리 우선 분배 -> b(3,334원) + c(3,333원) = 6,667원 (a 본인 부담 3,333원)
    const transferSum = result.transfers.reduce((acc, t) => acc + t.amount, 0);
    expect(transferSum).toBe(6_667);
  });

  it('다차수 결제 시 서로 주고받을 금액을 상계해 최소 송금 경로를 산출해야 한다', () => {
    const participants: DutchpayParticipant[] = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C' },
    ];
    const rounds: DutchpayRound[] = [
      {
        id: 'r1',
        title: '1차',
        payerId: 'a',
        amount: 30_000,
        participantIds: ['a', 'b', 'c'],
      },
      {
        id: 'r2',
        title: '2차',
        payerId: 'b',
        amount: 20_000,
        participantIds: ['a', 'b'],
      },
    ];

    const result = calculateDutchpay(participants, rounds);

    // 부담액: A 20,000 (선결제 30,000 -> +10,000) / B 20,000 (선결제 20,000 -> 0) / C 10,000 (선결제 0 -> -10,000)
    expect(result.valid).toBe(true);
    expect(result.transfers).toHaveLength(1);
    expect(result.transfers[0]).toEqual({
      fromId: 'c',
      fromName: 'C',
      toId: 'a',
      toName: 'A',
      amount: 10_000,
    });
  });

  it('참여자가 2명 미만이거나 음수 금액, 분담자 0명인 경우 오류를 반환해야 한다', () => {
    const tooFew = calculateDutchpay([{ id: 'a', name: '혼자' }], []);
    expect(tooFew.valid).toBe(false);
    expect(tooFew.errors[0]).toContain('최소 2명');

    const participants: DutchpayParticipant[] = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ];

    const negativeAmount = calculateDutchpay(participants, [
      {
        id: 'r1',
        title: '오류 항목',
        payerId: 'a',
        amount: -5000,
        participantIds: ['a', 'b'],
      },
    ]);
    expect(negativeAmount.valid).toBe(false);
    expect(negativeAmount.errors[0]).toContain('0원 이상');

    const zeroShareUsers = calculateDutchpay(participants, [
      {
        id: 'r1',
        title: '미선택 항목',
        payerId: 'a',
        amount: 12000,
        participantIds: [],
      },
    ]);
    expect(zeroShareUsers.valid).toBe(false);
    expect(zeroShareUsers.errors[0]).toContain('1명 이상');
  });

  it('정산서 복사 텍스트 포맷을 한국어로 생성해야 한다', () => {
    const result = calculateDutchpay(
      [
        { id: 'a', name: '민수' },
        { id: 'b', name: '지은' },
      ],
      [
        {
          id: 'r1',
          title: '점심',
          payerId: 'a',
          amount: 20_000,
          participantIds: ['a', 'b'],
        },
      ],
    );
    const text = formatDutchpaySummaryText(result);
    expect(text).toContain('[더치페이 정산 내역]');
    expect(text).toContain('지은 → 민수: 10,000원');
  });
});
