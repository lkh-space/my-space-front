import { describe, expect, it } from 'vitest';
import {
  buildStandaloneHtmlDocument,
  extractFrontmatter,
  inferDocumentTitle,
  injectMermaidSvgsIntoHtml,
  renderMarkdownToHtml,
} from './markdownConverterEngine';

describe('markdownConverterEngine', () => {
  it('YAML Frontmatter와 본문을 분리하고 문서 제목을 추론해야 한다', () => {
    const raw = `---
title: 배포 런북
tags:
  - k8s
---

# 본문 제목

내용입니다.`;

    const { data, body } = extractFrontmatter(raw);
    expect(data['title']).toBe('배포 런북');
    expect(body.trimStart().startsWith('# 본문 제목')).toBe(true);
    expect(inferDocumentTitle(data, body)).toBe('배포 런북');
    expect(inferDocumentTitle({}, '# **실시간** 보고서\n\n텍스트')).toBe(
      '실시간 보고서',
    );
  });

  it('GFM 표, 체크리스트, KaTeX 수식, Mermaid 슬롯을 변환하고 XSS 스크립트를 살균해야 한다', () => {
    const md = `# 테스트 문서

- [x] 완료 작업

| 키 | 값 |
|---|---|
| A | 100 |

인라인 수식 $x^2 + y^2 = z^2$ 및 코드 내 보호 \`$KEEP_DOLLAR$\`

\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`

<script>alert('xss')</script>
<img src="x" onerror="alert(1)" />
<a href="javascript:alert(2)">악성 링크</a>
`;

    const result = renderMarkdownToHtml(md);

    expect(result.html).toContain('<table>');
    expect(result.html).toContain('type="checkbox"');
    expect(result.html).toContain('katex');
    expect(result.html).toContain('$KEEP_DOLLAR$');
    expect(result.mermaidBlocks).toHaveLength(1);
    expect(result.mermaidBlocks[0]?.id).toBe('md-mermaid-1');
    expect(result.html).toContain('data-mermaid-id="md-mermaid-1"');

    // XSS 실행 요소 제거 및 raw HTML 이스케이프 확인 (FE-006)
    const container = document.createElement('div');
    container.innerHTML = result.html;
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[onerror], [onload]')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(result.html).not.toContain('<script');
    expect(container.textContent).toContain("<script>alert('xss')</script>");
  });

  it('독립 HTML 문서 조립 시 제목 XSS를 이스케이프하고 Mermaid SVG와 인쇄 스타일을 포함해야 한다', () => {
    const doc = buildStandaloneHtmlDocument({
      title: '보안 <script>문서</script>',
      html: '<h1>제목</h1><div class="md-mermaid-slot" data-mermaid-id="md-mermaid-1"><pre><code>A-->B</code></pre></div>',
      mermaidSvgs: {
        'md-mermaid-1': '<svg id="ok" viewBox="0 0 10 10"></svg>',
      },
      includePrintStyles: true,
    });

    expect(doc).toContain('<!DOCTYPE html>');
    expect(doc).toContain('<title>보안 &lt;script&gt;문서&lt;/script&gt;</title>');
    expect(doc).toContain('<svg id="ok" viewBox="0 0 10 10"></svg>');
    expect(doc).toContain('@media print');
  });

  it('FE-006 보안 정책에 따라 외부 이미지/iframe/인라인 style/Mermaid click·foreignObject를 차단해야 한다', () => {
    const md = [
      '![외부](https://evil.example.com/a.png)',
      '[링크](https://example.com)',
      '<iframe src="https://evil.example.com"></iframe>',
      '<div style="color:red">styled</div>',
      '$$\\frac{1}{2}$$',
      '```mermaid\n%%{init: {"securityLevel":"loose"}}%%\ngraph TD\nA-->B\nclick A alert\n```',
    ].join('\n\n');

    const rendered = renderMarkdownToHtml(md);
    expect(rendered.html).not.toContain('<img');
    expect(rendered.html).not.toContain('<iframe');
    expect(rendered.html).not.toContain('<div style=');
    expect(rendered.html).toContain('rel="noopener noreferrer"');
    expect(rendered.html).toContain('katex');
    expect(rendered.mermaidBlocks[0]?.code).not.toContain('%%{');
    expect(rendered.mermaidBlocks[0]?.code).not.toMatch(/^\s*click\b/im);

    const injected = injectMermaidSvgsIntoHtml(rendered.html, {
      'md-mermaid-1':
        '<svg><style>.bad{}</style><foreignObject><div>bad</div></foreignObject><path d="M0 0" /></svg>',
    });
    expect(injected).not.toContain('<foreignObject');
    expect(injected).not.toContain('<style');
    expect(injected).toContain('<path');
  });
});
