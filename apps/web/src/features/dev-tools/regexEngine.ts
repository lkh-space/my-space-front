/**
 * 브라우저 로컬 정규식 AST 파서 및 안전 매칭 엔진 (PRD-005 FN-017, SCR-059)
 */

export type RegexAstNode =
  | {
      type: 'alternation';
      labelKo: string;
      raw: string;
      branches: RegexAstNode[];
    }
  | {
      type: 'sequence';
      labelKo: string;
      raw: string;
      children: RegexAstNode[];
    }
  | {
      type: 'group';
      labelKo: string;
      raw: string;
      kind: 'capturing' | 'non-capturing' | 'named' | 'lookahead' | 'negative-lookahead' | 'lookbehind' | 'negative-lookbehind';
      name?: string;
      child: RegexAstNode;
    }
  | {
      type: 'quantifier';
      labelKo: string;
      raw: string;
      quantifier: string;
      lazy: boolean;
      child: RegexAstNode;
    }
  | {
      type: 'charClass';
      labelKo: string;
      raw: string;
      negated: boolean;
    }
  | {
      type: 'anchor';
      labelKo: string;
      raw: string;
    }
  | {
      type: 'escape';
      labelKo: string;
      raw: string;
    }
  | {
      type: 'dot';
      labelKo: string;
      raw: string;
    }
  | {
      type: 'literal';
      labelKo: string;
      raw: string;
      value: string;
    };

export type ParseRegexAstResult =
  | { valid: true; ast: RegexAstNode }
  | { valid: false; errorMessage: string; errorIndex: number };

export interface RegexMatchEntry {
  index: number;
  end: number;
  text: string;
  groups: Array<string | undefined>;
  namedGroups: Record<string, string | undefined>;
}

export interface RegexHighlightSegment {
  text: string;
  isMatch: boolean;
  matchOrder?: number;
}

export interface RegexExecutionResult {
  valid: boolean;
  errorMessage?: string;
  matches: RegexMatchEntry[];
  segments: RegexHighlightSegment[];
  truncated: boolean;
}

const ESCAPE_DESCRIPTIONS: Record<string, string> = {
  d: '숫자 한 글자 (0-9)',
  D: '숫자가 아닌 한 글자',
  w: '단어 문자 (영문, 숫자, _)',
  W: '단어 문자가 아닌 한 글자',
  s: '공백 문자 (스페이스, 탭, 줄바꿈)',
  S: '공백이 아닌 한 글자',
  n: '줄바꿈 (LF)',
  r: '캐리지 리턴 (CR)',
  t: '탭 문자 (Tab)',
  b: '단어 경계',
  B: '단어 경계가 아닌 위치',
};

class RegexParserError extends Error {
  constructor(
    message: string,
    public readonly errorIndex: number,
  ) {
    super(message);
  }
}

class RecursiveRegexParser {
  private pos = 0;

  constructor(private readonly pattern: string) {}

  parse(): RegexAstNode {
    const node = this.parseAlternation();
    if (this.pos < this.pattern.length) {
      throw new RegexParserError(
        `예상치 못한 닫는 괄호 ')'가 인덱스 ${this.pos}에 있습니다.`,
        this.pos,
      );
    }
    return node;
  }

  private peek(): string | undefined {
    return this.pattern[this.pos];
  }

  private parseAlternation(): RegexAstNode {
    const start = this.pos;
    const branches: RegexAstNode[] = [this.parseSequence()];

    while (this.peek() === '|') {
      this.pos += 1;
      branches.push(this.parseSequence());
    }

    if (branches.length === 1) {
      return branches[0];
    }

    return {
      type: 'alternation',
      labelKo: `선택 분기 (${branches.length}개 중 일치)`,
      raw: this.pattern.slice(start, this.pos),
      branches,
    };
  }

  private parseSequence(): RegexAstNode {
    const start = this.pos;
    const children: RegexAstNode[] = [];

    while (this.pos < this.pattern.length) {
      const ch = this.peek();
      if (ch === ')' || ch === '|') {
        break;
      }
      children.push(this.parseQuantified());
    }

    if (children.length === 1) {
      return children[0];
    }

    return {
      type: 'sequence',
      labelKo:
        children.length === 0
          ? '빈 패턴 시퀀스'
          : `순차 시퀀스 (${children.length}단계)`,
      raw: this.pattern.slice(start, this.pos),
      children,
    };
  }

  private parseQuantified(): RegexAstNode {
    const start = this.pos;
    const atom = this.parseAtom();

    const ch = this.peek();
    if (ch === '*' || ch === '+' || ch === '?') {
      this.pos += 1;
      const lazy = this.peek() === '?';
      if (lazy) {
        this.pos += 1;
      }
      const baseDesc =
        ch === '*'
          ? '0회 이상 반복'
          : ch === '+'
          ? '1회 이상 반복'
          : '0회 또는 1회 (선택적)';
      return {
        type: 'quantifier',
        labelKo: `${baseDesc}${lazy ? ' (최소 일치)' : ''}`,
        raw: this.pattern.slice(start, this.pos),
        quantifier: ch,
        lazy,
        child: atom,
      };
    }

    if (ch === '{') {
      const slice = this.pattern.slice(this.pos);
      const braceMatch = /^\{(\d+)(?:,(\d*))?\}/.exec(slice);
      if (braceMatch) {
        const min = Number.parseInt(braceMatch[1], 10);
        const maxStr = braceMatch[2];
        if (maxStr !== undefined && maxStr !== '') {
          const max = Number.parseInt(maxStr, 10);
          if (min > max) {
            throw new RegexParserError(
              `반복 수량자 범위 {${min},${max}}에서 최솟값이 최댓값보다 클 수 없습니다.`,
              this.pos,
            );
          }
        }
        this.pos += braceMatch[0].length;
        const lazy = this.peek() === '?';
        if (lazy) {
          this.pos += 1;
        }
        const quantLabel =
          maxStr === undefined
            ? `정확히 ${min}회 반복`
            : maxStr === ''
            ? `${min}회 이상 반복`
            : `${min}~${maxStr}회 반복`;
        return {
          type: 'quantifier',
          labelKo: `${quantLabel}${lazy ? ' (최소 일치)' : ''}`,
          raw: this.pattern.slice(start, this.pos),
          quantifier: braceMatch[0],
          lazy,
          child: atom,
        };
      }
    }

    return atom;
  }

  private parseAtom(): RegexAstNode {
    const start = this.pos;
    const ch = this.peek();

    if (ch === '*' || ch === '+' || ch === '?') {
      throw new RegexParserError(
        `대상 패턴 없이 수량자 '${ch}'가 인덱스 ${start}에 단독 사용되었습니다.`,
        start,
      );
    }

    if (ch === '(') {
      return this.parseGroup();
    }

    if (ch === '[') {
      return this.parseCharClass();
    }

    if (ch === '\\') {
      return this.parseEscape();
    }

    if (ch === '^' || ch === '$') {
      this.pos += 1;
      return {
        type: 'anchor',
        labelKo: ch === '^' ? '문자열(줄) 시작 앵커' : '문자열(줄) 끝 앵커',
        raw: ch,
      };
    }

    if (ch === '.') {
      this.pos += 1;
      return {
        type: 'dot',
        labelKo: '임의의 한 문자 (줄바꿈 제외)',
        raw: '.',
      };
    }

    this.pos += 1;
    return {
      type: 'literal',
      labelKo: `문자 '${ch}'`,
      raw: ch ?? '',
      value: ch ?? '',
    };
  }

  private parseGroup(): RegexAstNode {
    const start = this.pos;
    this.pos += 1; // consume '('

    let kind: Extract<RegexAstNode, { type: 'group' }>['kind'] = 'capturing';
    let name: string | undefined;

    if (this.peek() === '?') {
      this.pos += 1;
      const next = this.peek();
      if (next === ':') {
        this.pos += 1;
        kind = 'non-capturing';
      } else if (next === '=') {
        this.pos += 1;
        kind = 'lookahead';
      } else if (next === '!') {
        this.pos += 1;
        kind = 'negative-lookahead';
      } else if (next === '<') {
        this.pos += 1;
        const lookNext = this.peek();
        if (lookNext === '=') {
          this.pos += 1;
          kind = 'lookbehind';
        } else if (lookNext === '!') {
          this.pos += 1;
          kind = 'negative-lookbehind';
        } else {
          const nameEnd = this.pattern.indexOf('>', this.pos);
          if (nameEnd === -1) {
            throw new RegexParserError(
              `이름 있는 캡처 그룹의 '>'가 닫히지 않았습니다 (인덱스 ${start}).`,
              start,
            );
          }
          name = this.pattern.slice(this.pos, nameEnd);
          this.pos = nameEnd + 1;
          kind = 'named';
        }
      }
    }

    const child = this.parseAlternation();
    if (this.peek() !== ')') {
      throw new RegexParserError(
        `열린 괄호 '('가 닫히지 않았습니다 (인덱스 ${start}).`,
        start,
      );
    }
    this.pos += 1; // consume ')'

    const labelByKind: Record<typeof kind, string> = {
      capturing: '캡처 그룹',
      'non-capturing': '비캡처 그룹',
      named: `이름 캡처 그룹 (${name ?? ''})`,
      lookahead: '긍정 전방탐색 (?=)',
      'negative-lookahead': '부정 전방탐색 (?!)',
      lookbehind: '긍정 후방탐색 (?<=)',
      'negative-lookbehind': '부정 후방탐색 (?<!)',
    };

    return {
      type: 'group',
      labelKo: labelByKind[kind],
      raw: this.pattern.slice(start, this.pos),
      kind,
      name,
      child,
    };
  }

  private parseCharClass(): RegexAstNode {
    const start = this.pos;
    this.pos += 1; // consume '['
    let negated = false;
    if (this.peek() === '^') {
      negated = true;
      this.pos += 1;
    }

    let closed = false;
    while (this.pos < this.pattern.length) {
      const current = this.pattern[this.pos];
      if (current === '\\') {
        this.pos += 2;
        continue;
      }
      if (current === ']') {
        this.pos += 1;
        closed = true;
        break;
      }
      this.pos += 1;
    }

    if (!closed) {
      throw new RegexParserError(
        `문자 클래스 '['가 닫히지 않았습니다 (인덱스 ${start}).`,
        start,
      );
    }

    const raw = this.pattern.slice(start, this.pos);
    return {
      type: 'charClass',
      labelKo: negated
        ? `제외 문자 집합 ${raw}`
        : `문자 집합 ${raw}`,
      raw,
      negated,
    };
  }

  private parseEscape(): RegexAstNode {
    const start = this.pos;
    this.pos += 1; // consume '\'
    if (this.pos >= this.pattern.length) {
      throw new RegexParserError(
        `패턴 끝에 단독 백슬래시('\\')가 남았습니다 (인덱스 ${start}).`,
        start,
      );
    }

    const escaped = this.pattern[this.pos];
    this.pos += 1;

    if (escaped === 'b' || escaped === 'B') {
      return {
        type: 'anchor',
        labelKo: ESCAPE_DESCRIPTIONS[escaped],
        raw: `\\${escaped}`,
      };
    }

    return {
      type: 'escape',
      labelKo:
        ESCAPE_DESCRIPTIONS[escaped] ?? `이스케이프 리터럴 '${escaped}'`,
      raw: `\\${escaped}`,
    };
  }
}

/**
 * 정규식 패턴을 AST 트리로 파싱합니다.
 */
export function parseRegexToAst(pattern: string): ParseRegexAstResult {
  try {
    const parser = new RecursiveRegexParser(pattern);
    const ast = parser.parse();
    return { valid: true, ast };
  } catch (err) {
    if (err instanceof RegexParserError) {
      return {
        valid: false,
        errorMessage: err.message,
        errorIndex: err.errorIndex,
      };
    }
    return {
      valid: false,
      errorMessage: err instanceof Error ? err.message : '정규식 파싱 오류',
      errorIndex: 0,
    };
  }
}

/**
 * 정규식을 테스트 문자열에 실행하고 매치/하이라이트 결과를 생성합니다.
 */
export function executeRegexMatch(
  pattern: string,
  flags: string,
  testText: string,
  maxMatches = 500,
): RegexExecutionResult {
  if (!pattern) {
    return {
      valid: true,
      matches: [],
      segments: [{ text: testText, isMatch: false }],
      truncated: false,
    };
  }

  let regex: RegExp;
  try {
    regex = new RegExp(pattern, flags);
  } catch (err) {
    return {
      valid: false,
      errorMessage:
        err instanceof Error ? err.message : '유효하지 않은 정규식입니다.',
      matches: [],
      segments: [{ text: testText, isMatch: false }],
      truncated: false,
    };
  }

  const matches: RegexMatchEntry[] = [];
  let truncated = false;

  if (regex.global) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(testText)) !== null) {
      matches.push({
        index: match.index,
        end: match.index + match[0].length,
        text: match[0],
        groups: match.slice(1),
        namedGroups: match.groups ? { ...match.groups } : {},
      });

      if (matches.length >= maxMatches) {
        truncated = true;
        break;
      }

      if (match[0].length === 0) {
        regex.lastIndex += 1;
      }
    }
  } else {
    const single = regex.exec(testText);
    if (single) {
      matches.push({
        index: single.index,
        end: single.index + single[0].length,
        text: single[0],
        groups: single.slice(1),
        namedGroups: single.groups ? { ...single.groups } : {},
      });
    }
  }

  const segments: RegexHighlightSegment[] = [];
  let cursor = 0;

  matches.forEach((m, idx) => {
    if (m.index > cursor) {
      segments.push({
        text: testText.slice(cursor, m.index),
        isMatch: false,
      });
    }
    if (m.end > m.index) {
      segments.push({
        text: testText.slice(m.index, m.end),
        isMatch: true,
        matchOrder: idx + 1,
      });
      cursor = m.end;
    }
  });

  if (cursor < testText.length) {
    segments.push({
      text: testText.slice(cursor),
      isMatch: false,
    });
  }

  if (segments.length === 0 && testText.length === 0) {
    segments.push({ text: '', isMatch: false });
  }

  return {
    valid: true,
    matches,
    segments,
    truncated,
  };
}
