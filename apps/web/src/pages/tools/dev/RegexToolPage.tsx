import React, { useMemo, useState } from 'react';
import {
  executeRegexMatch,
  parseRegexToAst,
  type RegexAstNode,
} from '../../../features/dev-tools';
import {
  FilterChip,
  InlineCallout,
  StateView,
  StatusBadge,
  TextInput,
  Textarea,
} from '../../../shared/ui';
import './dev-tools.css';

const REGEX_FLAGS = ['g', 'i', 'm', 's', 'u'] as const;

const REGEX_PRESETS = [
  {
    id: 'email',
    label: '이메일',
    pattern: '(?<user>[a-zA-Z0-9._%+-]+)@(?<domain>[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})',
    sample: '문의: dev@my-space.local, admin@example.com',
  },
  {
    id: 'phone',
    label: '휴대폰 번호',
    pattern: '(01[016789])-(\\d{3,4})-(\\d{4})',
    sample: '연락처 010-1234-5678 / 011-987-6543',
  },
  {
    id: 'iso-date',
    label: 'ISO 날짜',
    pattern: '(\\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])',
    sample: '배포일: 2026-11-22, 점검일: 2026-12-01',
  },
  {
    id: 'ipv4',
    label: 'IPv4',
    pattern: '\\b(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\b',
    sample: '허용 IP: 192.168.0.10, 10.0.0.1',
  },
];

const AstTreeNode: React.FC<{ node: RegexAstNode }> = ({ node }) => {
  const childNodes: RegexAstNode[] =
    node.type === 'alternation'
      ? node.branches
      : node.type === 'sequence'
      ? node.children
      : node.type === 'group' || node.type === 'quantifier'
      ? [node.child]
      : [];

  return (
    <li className="regex-ast-node">
      <div className="regex-ast-node-row">
        <span className="regex-ast-raw">{node.raw || '(빈 노드)'}</span>
        <span className="regex-ast-desc">{node.labelKo}</span>
      </div>
      {childNodes.length > 0 && (
        <ul className="regex-ast-children">
          {childNodes.map((child, idx) => (
            <AstTreeNode key={`${child.type}-${idx}-${child.raw}`} node={child} />
          ))}
        </ul>
      )}
    </li>
  );
};

export const RegexToolPage: React.FC = () => {
  const [pattern, setPattern] = useState(REGEX_PRESETS[0].pattern);
  const [selectedFlags, setSelectedFlags] = useState<string[]>(['g']);
  const [testText, setTestText] = useState(REGEX_PRESETS[0].sample);

  const flagsString = selectedFlags.join('');

  const astResult = useMemo(() => parseRegexToAst(pattern), [pattern]);
  const matchResult = useMemo(
    () => executeRegexMatch(pattern, flagsString, testText),
    [pattern, flagsString, testText],
  );

  const toggleFlag = (flag: string) => {
    setSelectedFlags((prev) =>
      prev.includes(flag) ? prev.filter((f) => f !== flag) : [...prev, flag],
    );
  };

  const hasCaptures = matchResult.matches.some(
    (m) => m.groups.length > 0 || Object.keys(m.namedGroups).length > 0,
  );

  return (
    <div className="dev-tool-page">
      <header className="dev-tool-header">
        <div className="dev-tool-heading">
          <div className="dev-tool-title-row">
            <h1 className="dev-tool-title">정규식 테스터</h1>
            <StatusBadge variant="info" icon="offline_pin">
              100% 브라우저 로컬 · 오프라인 지원
            </StatusBadge>
          </div>
          <p className="dev-tool-subtitle">
            정규표현식 AST 구조 해석, 테스트 문자열 매치 하이라이트 및 캡처
            그룹 추출을 로컬에서 실행합니다.
          </p>
        </div>
      </header>

      {/* 1. 패턴, 플래그, 프리셋 */}
      <section className="dev-panel" aria-label="정규식 패턴 및 플래그 설정">
        <TextInput
          label="정규식 패턴"
          monospace
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          placeholder="예: (?<user>[a-z]+)@example\.com"
          errorMessage={
            !astResult.valid
              ? astResult.errorMessage
              : !matchResult.valid
              ? matchResult.errorMessage
              : undefined
          }
          helperText={
            astResult.valid && matchResult.valid
              ? `총 ${matchResult.matches.length}건 일치 (플래그: ${flagsString || '없음'})`
              : undefined
          }
        />

        <div className="regex-chip-bar">
          <span className="regex-chip-label">플래그:</span>
          {REGEX_FLAGS.map((flag) => (
            <FilterChip
              key={flag}
              label={flag}
              selected={selectedFlags.includes(flag)}
              onClick={() => toggleFlag(flag)}
            />
          ))}
        </div>

        <div className="regex-chip-bar">
          <span className="regex-chip-label">자주 쓰는 프리셋:</span>
          {REGEX_PRESETS.map((preset) => (
            <FilterChip
              key={preset.id}
              label={preset.label}
              selected={pattern === preset.pattern}
              onClick={() => {
                setPattern(preset.pattern);
                setTestText(preset.sample);
              }}
            />
          ))}
        </div>
      </section>

      {/* 2. 테스트 문자열 & 매치 하이라이트 */}
      <div className="dev-two-col">
        <section className="dev-panel" aria-label="테스트 문자열 입력">
          <h2 className="dev-panel-title">테스트 문자열</h2>
          <Textarea
            label="검증할 텍스트"
            monospace
            showCharCount
            rows={6}
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
          />
        </section>

        <section className="dev-panel" aria-label="매치 하이라이트 결과">
          <div className="dev-panel-header">
            <h2 className="dev-panel-title">매칭 하이라이트</h2>
            <StatusBadge
              variant={matchResult.matches.length > 0 ? 'success' : 'neutral'}
            >
              {matchResult.matches.length}건 일치
            </StatusBadge>
          </div>

          {!matchResult.valid ? (
            <InlineCallout variant="danger" title="정규식 실행 오류">
              {matchResult.errorMessage}
            </InlineCallout>
          ) : (
            <div className="regex-highlight-preview">
              {matchResult.segments.map((seg, idx) =>
                seg.isMatch ? (
                  <mark key={idx} className="regex-match-mark">
                    {seg.text}
                  </mark>
                ) : (
                  <React.Fragment key={idx}>{seg.text}</React.Fragment>
                ),
              )}
            </div>
          )}

          {matchResult.truncated && (
            <InlineCallout variant="warning">
              매치 결과가 500건을 초과해 상위 500건만 표시했습니다.
            </InlineCallout>
          )}
        </section>
      </div>

      {/* 3. AST 구조 시각화 & 캡처 그룹 표 */}
      <div className="dev-two-col">
        <section className="dev-panel" aria-label="정규식 AST 구조">
          <h2 className="dev-panel-title">구문 구조 (AST)</h2>
          {!astResult.valid ? (
            <InlineCallout variant="danger" title={`구문 오류 (위치 ${astResult.errorIndex})`}>
              {astResult.errorMessage}
            </InlineCallout>
          ) : (
            <ul className="regex-ast-tree">
              <AstTreeNode node={astResult.ast} />
            </ul>
          )}
        </section>

        <section className="dev-panel" aria-label="캡처 그룹 분석">
          <h2 className="dev-panel-title">매칭 및 캡처 그룹 내역</h2>
          {matchResult.matches.length === 0 ? (
            <StateView
              kind="empty"
              compact
              icon="find_in_page"
              title="일치하는 문자열이 없습니다"
              description="패턴이나 테스트 문자열을 수정하면 추출된 그룹 표가 표시됩니다."
            />
          ) : (
            <div className="dev-table-scroll">
              <table className="dev-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>위치</th>
                    <th>전체 매치</th>
                    {hasCaptures && <th>캡처 그룹</th>}
                  </tr>
                </thead>
                <tbody>
                  {matchResult.matches.map((m, idx) => (
                    <tr key={`${m.index}-${idx}`}>
                      <td className="mono">{idx + 1}</td>
                      <td className="mono">
                        {m.index}..{m.end}
                      </td>
                      <td className="mono">{m.text || '(빈 일치)'}</td>
                      {hasCaptures && (
                        <td className="mono">
                          {Object.keys(m.namedGroups).length > 0
                            ? Object.entries(m.namedGroups)
                                .map(([k, v]) => `${k}: ${v ?? 'undefined'}`)
                                .join(', ')
                            : m.groups
                                .map((g, gIdx) => `$${gIdx + 1}: ${g ?? 'undefined'}`)
                                .join(', ')}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default RegexToolPage;
