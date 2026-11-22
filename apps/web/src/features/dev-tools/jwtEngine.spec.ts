import { describe, it, expect } from 'vitest';
import {
  SAMPLE_JWT_SECRET,
  SAMPLE_JWT_TOKEN,
  decodeJwtToken,
  verifyJwtHmacSignature,
} from './jwtEngine';

function encodeUtf8Base64Url(obj: Record<string, unknown>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('jwtEngine (PRD-005 FN-018)', () => {
  it('UTF-8 한글 클레임이 포함된 JWT를 로컬에서 정확히 디코딩하고 유효/만료를 판정해야 한다', () => {
    const validRes = decodeJwtToken(
      SAMPLE_JWT_TOKEN,
      Date.UTC(2026, 10, 22, 6, 0, 0),
    );
    expect(validRes.valid).toBe(true);
    expect(validRes.algorithm).toBe('HS256');
    expect(validRes.payload?.name).toBe('김근혁');
    expect(validRes.validityStatus).toBe('valid');
    expect(validRes.validitySummaryKo).toContain('유효');

    const expiredRes = decodeJwtToken(
      SAMPLE_JWT_TOKEN,
      Date.UTC(2031, 0, 1, 0, 0, 0),
    );
    expect(expiredRes.valid).toBe(true);
    expect(expiredRes.validityStatus).toBe('expired');
    expect(expiredRes.validitySummaryKo).toContain('만료됨');
  });

  it('잘못된 JWT 파트 개수나 손상된 Base64Url 헤더/페이로드에 대해 오류 파트를 안내해야 한다', () => {
    const badParts = decodeJwtToken('only.two');
    expect(badParts.valid).toBe(false);
    expect(badParts.failedPart).toBe('format');

    const badPayload = `${encodeUtf8Base64Url({ alg: 'HS256' })}.%%%invalid%%%.sig`;
    const failedPayload = decodeJwtToken(badPayload);
    expect(failedPayload.valid).toBe(false);
    expect(failedPayload.failedPart).toBe('payload');
  });

  it('Web Crypto API로 HS256 서명 일치 및 불일치를 로컬에서 검증해야 한다', async () => {
    const matched = await verifyJwtHmacSignature(
      SAMPLE_JWT_TOKEN,
      SAMPLE_JWT_SECRET,
    );
    expect(matched.status).toBe('verified');

    const wrong = await verifyJwtHmacSignature(SAMPLE_JWT_TOKEN, 'wrong-key');
    expect(wrong.status).toBe('invalid');

    const empty = await verifyJwtHmacSignature(SAMPLE_JWT_TOKEN, '');
    expect(empty.status).toBe('empty_secret');
  });
});
