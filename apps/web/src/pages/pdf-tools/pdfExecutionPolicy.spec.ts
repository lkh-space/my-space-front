import { describe, expect, it } from 'vitest';
import {
  PDF_LOCAL_TOTAL_LIMIT_BYTES,
  evaluatePdfExecutionRoute,
} from './pdfExecutionPolicy';
import type { SelectedPdfFile } from './types';

function createMockPdfItem(
  overrides: Partial<SelectedPdfFile> = {},
): SelectedPdfFile {
  const size = overrides.size ?? 1024;
  return {
    id: overrides.id ?? 'pdf-1',
    file: new File(['%PDF-1.4'], overrides.name ?? 'sample.pdf', {
      type: 'application/pdf',
    }),
    name: overrides.name ?? 'sample.pdf',
    size,
    isEncrypted: overrides.isEncrypted ?? false,
    isInspecting: overrides.isInspecting ?? false,
    password: overrides.password,
  };
}

describe('pdfExecutionPolicy (ADR-0009)', () => {
  it('빈 파일 목록의 일반 모드는 표준 PDF(20MB 이하) 경로를 반환한다', () => {
    const info = evaluatePdfExecutionRoute('merge', []);
    expect(info.route).toBe('standard');
    expect(info.badgeLabel).toBe('표준 PDF (20MB 이하)');
    expect(info.badgeTone).toBe('success');
  });

  it('정확히 20MB 이하의 비암호화 파일은 standard 경로를 유지하고 1B라도 초과하면 server-required로 전환한다', () => {
    const exactLimit = evaluatePdfExecutionRoute('merge', [
      createMockPdfItem({ id: 'a', size: 10 * 1024 * 1024 }),
      createMockPdfItem({ id: 'b', size: 10 * 1024 * 1024 }),
    ]);
    expect(exactLimit.route).toBe('standard');
    expect(exactLimit.badgeLabel).toBe('표준 PDF (20MB 이하)');

    const overLimit = evaluatePdfExecutionRoute('merge', [
      createMockPdfItem({ id: 'a', size: PDF_LOCAL_TOTAL_LIMIT_BYTES + 1 }),
    ]);
    expect(overLimit.route).toBe('server-required');
    expect(overLimit.badgeLabel).toBe('서버 위임 (qpdf)');
    expect(overLimit.badgeTone).toBe('warning');
  });

  it('암호화된 파일이나 비밀번호가 입력된 파일이 하나라도 포함되면 작업 전체를 server-required로 판정한다', () => {
    const encryptedIncluded = evaluatePdfExecutionRoute('merge', [
      createMockPdfItem({ id: 'plain', isEncrypted: false }),
      createMockPdfItem({ id: 'locked', isEncrypted: true }),
    ]);
    expect(encryptedIncluded.route).toBe('server-required');
    expect(encryptedIncluded.badgeLabel).toBe('서버 위임 (qpdf)');

    const passwordEntered = evaluatePdfExecutionRoute('split-range', [
      createMockPdfItem({ id: 'pw', password: 'secret' }),
    ]);
    expect(passwordEntered.route).toBe('server-required');
    expect(passwordEntered.badgeLabel).toBe('서버 위임 (qpdf)');
  });

  it('unlock 모드는 항상 server-required 경로를 반환한다', () => {
    const info = evaluatePdfExecutionRoute('unlock', []);
    expect(info.route).toBe('server-required');
    expect(info.badgeLabel).toBe('서버 위임 (qpdf)');
    expect(info.badgeTone).toBe('warning');
  });
});
