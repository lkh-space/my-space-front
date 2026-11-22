import { describe, it, expect } from 'vitest';
import {
  convertDateTimeToTimestamp,
  convertTimestampToDates,
  detectTimestampUnit,
  formatRelativeTimeKo,
} from './timestampEngine';

describe('timestampEngine (PRD-005 FN-019)', () => {
  it('10자리 초(s)와 13자리 밀리초(ms) 단위를 자동 판별해야 한다', () => {
    expect(detectTimestampUnit('1795334400')).toBe('seconds');
    expect(detectTimestampUnit('1795334400000')).toBe('milliseconds');
  });

  it('타임스탬프를 KST/UTC/ISO 8601로 변환하고 상대 시간을 계산해야 한다', () => {
    // 2026-11-22 00:00:00 UTC = 2026-11-22 09:00:00 KST = 1795305600 sec
    const sec = 1795305600;
    const res = convertTimestampToDates(
      String(sec),
      'auto',
      'UTC',
      (sec + 7200) * 1000,
    );

    expect(res.valid).toBe(true);
    expect(res.detectedUnit).toBe('seconds');
    expect(res.isoUtc).toBe('2026-11-22T00:00:00.000Z');
    expect(res.formattedKst).toBe('2026-11-22 (일) 09:00:00');
    expect(res.formattedTargetTz).toBe('2026-11-22 (일) 00:00:00');
    expect(res.relativeKo).toBe('2시간 전');
  });

  it('날짜·시각 문자열을 선택 타임존 기준으로 Epoch 초/밀리초로 정확히 역변환해야 한다', () => {
    const kstConverted = convertDateTimeToTimestamp(
      '2026-11-22 09:00:00',
      'Asia/Seoul',
    );
    expect(kstConverted.valid).toBe(true);
    expect(kstConverted.unixSeconds).toBe(1795305600);
    expect(kstConverted.unixMilliseconds).toBe(1795305600000);
    expect(kstConverted.isoUtc).toBe('2026-11-22T00:00:00.000Z');
  });

  it('잘못된 타임스탬프나 날짜 문자열에 대해 한국어 오류를 반환해야 한다', () => {
    expect(
      convertTimestampToDates('not-a-number', 'auto', 'Asia/Seoul').valid,
    ).toBe(false);
    expect(convertDateTimeToTimestamp('2026-02-30 12:00:00', 'UTC').valid).toBe(
      false,
    );
    expect(formatRelativeTimeKo(1000, 1000)).toBe('방금 전');
  });
});
