/**
 * @fileoverview 일회성 마크다운 → HTML / 인쇄용 PDF 변환 순수 엔진 (SCR-052, FN-012).
 * 서버 DB에 저장하지 않고 브라우저 메모리에서만 파싱, XSS 살균, 독립 HTML/PDF 출력을 처리합니다.
 */

import { Marked } from 'marked';
import katex from 'katex';
import yaml from 'yaml';
import { sanitizeFilename, triggerBlobDownload } from '../../shared/api/download';
import {
  createPlaceholderToken,
  createSafeMarkdownRenderer,
  replaceBlockPlaceholder,
  sanitizeKatexHtml,
  sanitizeMarkdownHtml,
  sanitizeMermaidSource,
  sanitizeMermaidSvg,
} from '../../shared/utils/markdownSanitizer';

export interface MermaidBlockSpec {
  id: string;
  code: string;
}

export interface MarkdownRenderResult {
  html: string;
  frontmatter: Record<string, unknown>;
  title: string;
  mermaidBlocks: MermaidBlockSpec[];
  charCount: number;
  wordCount: number;
  lineCount: number;
}

export interface BuildStandaloneHtmlParams {
  title: string;
  html: string;
  mermaidSvgs?: Record<string, string>;
  includePrintStyles?: boolean;
}

export const DEFAULT_MARKDOWN_SAMPLE = `---
title: 일회성 마크다운 변환 가이드
author: my-space v2
---

# 일회성 마크다운 변환 가이드

노트 공간에 문서를 남기지 않고 **.md 원문을 즉시 HTML 또는 인쇄용 PDF로 변환**할 수 있습니다.

## 지원 문법 요약

- [x] GitHub Flavored Markdown (표, 체크리스트, 취소선)
- [x] **KaTeX 수식** (인라인 $E = mc^2$ 및 블록 수식)
- [x] **Mermaid 다이어그램** (순서도·아키텍처)
- [x] DOMPurify 기반 HTML XSS 살균

| 출력 형식 | 특징 | 처리 위치 |
|---|---|---|
| 독립 실행형 \`.html\` | CSS 인라인 포함 단일 파일 다운로드 | 브라우저 로컬 |
| 인쇄용 PDF | 인쇄 전용 \`@media print\` A4 레이아웃 | 브라우저 인쇄 |

## 수식 예시

$$
\\text{월 상환금} = P \\cdot \\frac{r(1+r)^n}{(1+r)^n - 1}
$$

## 다이어그램 예시

\`\`\`mermaid
flowchart LR
  A["마크다운 입력"] --> B["GFM · KaTeX · Mermaid 변환"]
  B --> C["HTML 다운로드"]
  B --> D["PDF 인쇄 저장"]
\`\`\`

## 코드 블록 예시

\`\`\`typescript
export function greet(name: string): string {
  return \`안녕하세요, \${name}님!\`;
}
\`\`\`
`;

let mermaidLightInitialized = false;
let mermaidRenderSeq = 0;

/**
 * 상단 YAML Frontmatter(`--- ... ---`)를 분리해 메타데이터 객체와 본문을 반환합니다.
 */
export function extractFrontmatter(rawContent: string): {
  data: Record<string, unknown>;
  body: string;
} {
  const trimmed = rawContent.trimStart();
  if (!trimmed.startsWith('---')) {
    return { data: {}, body: rawContent };
  }

  const normalized = trimmed.replace(/\r\n/g, '\n');
  const endIdx = normalized.indexOf('\n---', 3);
  if (endIdx === -1) {
    return { data: {}, body: rawContent };
  }

  const afterDelimiter = normalized.slice(endIdx + 4);
  if (afterDelimiter.length > 0 && !afterDelimiter.startsWith('\n')) {
    return { data: {}, body: rawContent };
  }

  const yamlText = normalized.slice(3, endIdx).trim();
  const body = afterDelimiter.replace(/^\n/, '');

  try {
    const parsed: unknown = yaml.parse(yamlText);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { data: parsed as Record<string, unknown>, body };
    }
  } catch {
    // Frontmatter YAML 파싱 실패 시 본문 전체를 일반 마크다운으로 취급
  }

  return { data: {}, body: rawContent };
}

/**
 * Frontmatter의 `title` 또는 본문 첫 번째 `# 제목`에서 문서 제목을 추론합니다.
 */
export function inferDocumentTitle(
  frontmatter: Record<string, unknown>,
  body: string,
): string {
  const fmTitle = frontmatter['title'];
  if (typeof fmTitle === 'string' && fmTitle.trim()) {
    return fmTitle.trim();
  }

  const headingMatch = /^#\s+(.+)$/m.exec(body);
  if (headingMatch && headingMatch[1]?.trim()) {
    return headingMatch[1].trim().replace(/[*_`~]/g, '');
  }

  return 'markdown-document';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function maskAndExtractBlocks(body: string): {
  masked: string;
  codePlaceholders: string[];
  mermaidSlots: Array<{ token: string; html: string }>;
  mermaidBlocks: MermaidBlockSpec[];
} {
  const codePlaceholders: string[] = [];
  const mermaidSlots: Array<{ token: string; html: string }> = [];
  const mermaidBlocks: MermaidBlockSpec[] = [];

  const masked = body.replace(
    /(```[^\n]*\r?\n[\s\S]*?```|`[^`\n]+`)/g,
    (match) => {
      const mermaidMatch = /^```mermaid[ \t]*\r?\n([\s\S]*?)```$/i.exec(match);
      if (mermaidMatch) {
        const id = `md-mermaid-${mermaidBlocks.length + 1}`;
        const code = sanitizeMermaidSource(mermaidMatch[1].trim());
        mermaidBlocks.push({ id, code });
        const slotHtml = `<div class="md-mermaid-slot" data-mermaid-id="${id}"><pre><code>${escapeHtml(
          code,
        )}</code></pre></div>`;
        const token = createPlaceholderToken('MERMAID', mermaidSlots.length);
        mermaidSlots.push({ token, html: slotHtml });
        return `\n\n${token}\n\n`;
      }

      const idx = codePlaceholders.push(match) - 1;
      return `@@MD_PROTECTED_BLOCK_${idx}@@`;
    },
  );

  return { masked, codePlaceholders, mermaidSlots, mermaidBlocks };
}

function renderMathExpressions(maskedText: string): {
  replaced: string;
  mathBlocks: Array<{ token: string; html: string }>;
  mathInlines: Array<{ token: string; html: string }>;
} {
  const mathBlocks: Array<{ token: string; html: string }> = [];
  const mathInlines: Array<{ token: string; html: string }> = [];

  let replaced = maskedText.replace(/\$\$([\s\S]+?)\$\$/g, (_, math: string) => {
    try {
      const katexHtml = katex.renderToString(math.trim(), {
        displayMode: true,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });
      const token = createPlaceholderToken('MATHBLOCK', mathBlocks.length);
      mathBlocks.push({
        token,
        html: `<div class="md-math-block">${sanitizeKatexHtml(katexHtml)}</div>`,
      });
      return `\n\n${token}\n\n`;
    } catch {
      return `$$${math}$$`;
    }
  });

  replaced = replaced.replace(/\$([^$\n]+?)\$/g, (_, math: string) => {
    try {
      const katexHtml = katex.renderToString(math.trim(), {
        displayMode: false,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });
      const token = createPlaceholderToken('MATHINLINE', mathInlines.length);
      mathInlines.push({
        token,
        html: `<span class="md-math-inline">${sanitizeKatexHtml(katexHtml)}</span>`,
      });
      return token;
    } catch {
      return `$${math}$`;
    }
  });

  return { replaced, mathBlocks, mathInlines };
}

/**
 * 마크다운 문자열을 GFM + KaTeX + Mermaid 슬롯이 포함된 안전한 HTML로 변환합니다.
 */
export function renderMarkdownToHtml(markdown: string): MarkdownRenderResult {
  const { data: frontmatter, body } = extractFrontmatter(markdown);
  const title = inferDocumentTitle(frontmatter, body);

  const trimmed = markdown.trim();
  const charCount = markdown.length;
  const lineCount = markdown === '' ? 0 : markdown.split(/\r?\n/).length;
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;

  if (!body.trim()) {
    return {
      html: '',
      frontmatter,
      title,
      mermaidBlocks: [],
      charCount,
      wordCount,
      lineCount,
    };
  }

  const { masked, codePlaceholders, mermaidSlots, mermaidBlocks } =
    maskAndExtractBlocks(body);
  const {
    replaced: withMath,
    mathBlocks,
    mathInlines,
  } = renderMathExpressions(masked);
  const restoredCode = withMath.replace(
    /@@MD_PROTECTED_BLOCK_(\d+)@@/g,
    (_, idxStr: string) => codePlaceholders[Number(idxStr)] ?? '',
  );

  const parser = new Marked({
    gfm: true,
    breaks: false,
    renderer: createSafeMarkdownRenderer(),
  });

  const rawHtml = parser.parse(restoredCode, { async: false }) as string;
  let html = sanitizeMarkdownHtml(rawHtml);

  for (const slot of mermaidSlots) {
    html = replaceBlockPlaceholder(html, slot.token, slot.html);
  }
  for (const slot of mathBlocks) {
    html = replaceBlockPlaceholder(html, slot.token, slot.html);
  }
  for (const slot of mathInlines) {
    html = html.replaceAll(slot.token, slot.html);
  }

  return {
    html,
    frontmatter,
    title,
    mermaidBlocks,
    charCount,
    wordCount,
    lineCount,
  };
}

/**
 * 추출된 Mermaid 블록들을 라이트 테마 SVG로 지연 렌더링하고 살균합니다.
 */
export async function renderMermaidBlocksLight(
  blocks: readonly MermaidBlockSpec[],
): Promise<Record<string, string>> {
  if (blocks.length === 0) {
    return {};
  }

  let mermaid;
  try {
    const mod = await import('mermaid');
    mermaid = mod.default;
  } catch {
    return {};
  }

  if (!mermaidLightInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'default',
      securityLevel: 'strict',
      htmlLabels: false,
      flowchart: {
        useMaxWidth: true,
        htmlLabels: false,
      },
    });
    mermaidLightInitialized = true;
  }

  const rendered: Record<string, string> = {};

  for (const block of blocks) {
    const cleanSource = sanitizeMermaidSource(block.code);
    if (!cleanSource) continue;
    const renderId = `md-conv-mermaid-${++mermaidRenderSeq}-${Date.now()}`;
    try {
      const { svg } = await mermaid.render(renderId, cleanSource);
      rendered[block.id] = sanitizeMermaidSvg(svg);
    } catch {
      const orphan =
        typeof document !== 'undefined'
          ? document.getElementById(renderId) ||
            document.getElementById(`d${renderId}`)
          : null;
      orphan?.remove();
    }
  }

  return rendered;
}

const STANDALONE_BASE_CSS = `
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 32px 24px 48px;
    background-color: #ffffff;
    color: #20242c;
    font-family: 'Noto Sans KR', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', sans-serif;
    font-size: 16px;
    line-height: 1.7;
  }
  .md-doc-container {
    max-width: 820px;
    margin: 0 auto;
  }
  h1, h2, h3, h4, h5, h6 {
    margin: 1.5em 0 0.6em;
    line-height: 1.35;
    font-weight: 700;
    color: #20242c;
    break-after: avoid;
  }
  h1 { font-size: 2rem; border-bottom: 1px solid #dde2ea; padding-bottom: 0.35em; margin-top: 0; }
  h2 { font-size: 1.5rem; border-bottom: 1px solid #eef1f5; padding-bottom: 0.25em; }
  h3 { font-size: 1.25rem; }
  p, ul, ol, blockquote, table, pre { margin: 0 0 1em; }
  ul, ol { padding-left: 1.5em; }
  li + li { margin-top: 0.25em; }
  a { color: #2457d6; text-decoration: underline; }
  code {
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.9em;
    background: #f1f5f9;
    padding: 0.15em 0.4em;
    border-radius: 4px;
  }
  pre {
    background: #f8fafc;
    border: 1px solid #dde2ea;
    border-radius: 8px;
    padding: 14px 16px;
    overflow-x: auto;
    break-inside: avoid;
  }
  pre code {
    background: transparent;
    padding: 0;
    font-size: 13px;
    line-height: 1.6;
  }
  blockquote {
    margin-left: 0;
    padding: 8px 16px;
    border-left: 4px solid #2457d6;
    background: #f8fafc;
    color: #596273;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    break-inside: avoid;
  }
  th, td {
    border: 1px solid #dde2ea;
    padding: 8px 12px;
    text-align: left;
  }
  th {
    background: #f1f5f9;
    font-weight: 600;
  }
  hr { border: none; border-top: 1px solid #dde2ea; margin: 24px 0; }
  img { max-width: 100%; height: auto; }
  .md-math-block { overflow-x: auto; text-align: center; margin: 16px 0; break-inside: avoid; }
  .katex .katex-html { display: none; }
  .md-mermaid-slot {
    display: flex;
    justify-content: center;
    padding: 12px;
    margin: 16px 0;
    border: 1px solid #dde2ea;
    border-radius: 8px;
    background: #ffffff;
    overflow-x: auto;
    break-inside: avoid;
  }
  .md-mermaid-slot svg { max-width: 100%; height: auto; }
`;

const STANDALONE_PRINT_CSS = `
  @page {
    size: A4 portrait;
    margin: 16mm 14mm;
  }
  @media print {
    body { padding: 0; font-size: 11pt; }
    .md-doc-container { max-width: 100%; }
    a { text-decoration: none; color: #20242c; }
    pre, blockquote, table, .md-mermaid-slot { page-break-inside: avoid; }
  }
`;

export function injectMermaidSvgsIntoHtml(
  html: string,
  mermaidSvgs?: Record<string, string>,
): string {
  if (!mermaidSvgs || Object.keys(mermaidSvgs).length === 0) {
    return html;
  }

  return html.replace(
    /<div class="md-mermaid-slot" data-mermaid-id="([^"]+)"><pre><code>[\s\S]*?<\/code><\/pre><\/div>/g,
    (fullMatch, id: string) => {
      const svg = mermaidSvgs[id];
      if (!svg) return fullMatch;
      return `<div class="md-mermaid-slot" data-mermaid-id="${id}">${sanitizeMermaidSvg(svg)}</div>`;
    },
  );
}

/**
 * CSS가 인라인 포함된 단일 실행 가능 `.html` 문서 문자열을 조립합니다.
 */
export function buildStandaloneHtmlDocument({
  title,
  html,
  mermaidSvgs,
  includePrintStyles = true,
}: BuildStandaloneHtmlParams): string {
  const safeTitle = escapeHtml(title || 'markdown-document');
  const hydratedBody = injectMermaidSvgsIntoHtml(html, mermaidSvgs);

  return [
    '<!DOCTYPE html>',
    '<html lang="ko">',
    '<head>',
    '<meta charset="UTF-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `<title>${safeTitle}</title>`,
    '<style>',
    STANDALONE_BASE_CSS,
    includePrintStyles ? STANDALONE_PRINT_CSS : '',
    '</style>',
    '</head>',
    '<body>',
    `<article class="md-doc-container">${hydratedBody}</article>`,
    '</body>',
    '</html>',
  ].join('\n');
}

function ensureHtmlExtension(rawName: string): string {
  const cleaned = sanitizeFilename(rawName, 'markdown-document.html');
  if (cleaned.toLowerCase().endsWith('.html') || cleaned.toLowerCase().endsWith('.htm')) {
    return cleaned;
  }
  return `${cleaned.replace(/\.+$/, '')}.html`;
}

/**
 * 변환된 HTML을 독립 단일 `.html` 파일로 다운로드합니다.
 */
export function exportMarkdownAsHtml(params: {
  filename: string;
  title: string;
  html: string;
  mermaidSvgs?: Record<string, string>;
}): string {
  const documentHtml = buildStandaloneHtmlDocument({
    title: params.title,
    html: params.html,
    mermaidSvgs: params.mermaidSvgs,
    includePrintStyles: true,
  });
  const finalFilename = ensureHtmlExtension(params.filename);
  const blob = new Blob([documentHtml], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, finalFilename);
  return finalFilename;
}

/**
 * 숨겨진 iframe과 인쇄 전용 스타일시트를 사용해 브라우저 PDF 인쇄/저장을 실행합니다.
 */
export function printMarkdownAsPdf(params: {
  title: string;
  html: string;
  mermaidSvgs?: Record<string, string>;
}): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  const documentHtml = buildStandaloneHtmlDocument({
    title: params.title,
    html: params.html,
    mermaidSvgs: params.mermaidSvgs,
    includePrintStyles: true,
  });

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const cleanup = () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  try {
    const win = iframe.contentWindow;
    const doc = win?.document;
    if (!win || !doc) {
      cleanup();
      window.print();
      return;
    }

    doc.open();
    doc.write(documentHtml);
    doc.close();

    win.addEventListener('afterprint', cleanup, { once: true });
    win.focus();
    win.print();
    window.setTimeout(cleanup, 2000);
  } catch {
    cleanup();
    window.print();
  }
}
