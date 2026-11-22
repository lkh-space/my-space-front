import { describe, it, expect } from 'vitest';
import { executeRegexMatch, parseRegexToAst } from './regexEngine';

describe('regexEngine (PRD-005 FN-017)', () => {
  it('재귀 하강 파서로 그룹, 선택 분기, 수량자, 문자 클래스를 AST로 변환해야 한다', () => {
    const parsed = parseRegexToAst('^(?<user>[a-z]+)|(admin)$');
    expect(parsed.valid).toBe(true);
    if (!parsed.valid) return;

    expect(parsed.ast.type).toBe('alternation');
    if (parsed.ast.type === 'alternation') {
      expect(parsed.ast.branches).toHaveLength(2);
    }
  });

  it('닫히지 않은 괄호나 단독 수량자 오류 시 정확한 오류 인덱스를 반환해야 한다', () => {
    const unclosed = parseRegexToAst('abc(def');
    expect(unclosed.valid).toBe(false);
    if (!unclosed.valid) {
      expect(unclosed.errorIndex).toBe(3);
      expect(unclosed.errorMessage).toContain('닫히지 않았습니다');
    }

    const orphan = parseRegexToAst('*abc');
    expect(orphan.valid).toBe(false);
    if (!orphan.valid) {
      expect(orphan.errorIndex).toBe(0);
    }
  });

  it('이름/번호 캡처 그룹을 추출하고 길이 0 매치에서도 무한 루프 없이 종료해야 한다', () => {
    const result = executeRegexMatch(
      '(?<codePrefix>[A-Z]+)-(\\d+)',
      'g',
      '항목 AB-12, CD-34 완료',
    );
    expect(result.valid).toBe(true);
    expect(result.matches).toHaveLength(2);
    expect(result.matches[0].namedGroups).toEqual({ codePrefix: 'AB' });
    expect(result.matches[0].groups[1]).toBe('12');

    // 길이 0 매치 안전성 확인
    const zeroLen = executeRegexMatch('a*', 'g', 'bbb', 20);
    expect(zeroLen.valid).toBe(true);
    expect(zeroLen.matches.length).toBeGreaterThan(0);
    expect(zeroLen.matches.length).toBeLessThanOrEqual(20);
  });
});
