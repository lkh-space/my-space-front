import DOMPurify from 'dompurify';
import type { RendererObject, Tokens } from 'marked';

export type SafeImageResolution =
  | { kind: 'local'; src: string }
  | { kind: 'external'; href: string }
  | { kind: 'blocked' };

const SAFE_LINK_SCHEMES = new Set(['http:', 'https:', 'mailto:']);
const SAFE_EXTERNAL_IMAGE_SCHEMES = new Set(['http:', 'https:']);

const SAFE_KATEX_STYLE_PROPS = new Set([
  'height',
  'min-height',
  'max-height',
  'width',
  'min-width',
  'max-width',
  'top',
  'bottom',
  'left',
  'right',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'vertical-align',
  'border-bottom-width',
  'border-top-width',
  'border-right-width',
  'border-left-width',
  'border-width',
  'border-style',
  'border-color',
  'position',
  'display',
  'transform',
  'font-size',
  'line-height',
  'color',
  'background-color',
]);

const UNSAFE_CSS_VALUE_PATTERN =
  /url\s*\(|expression\s*\(|var\s*\(|javascript:|vbscript:|data:|@import|\/\*|[{}\\]/i;
const SAFE_CSS_VALUE_PATTERN = /^[#a-zA-Z0-9.,%+\-\s()]+$/;

/**
 * 특수 HTML 문자를 안전한 엔티티로 이스케이프한다.
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripControlAndWhitespace(value: string): string {
  // 제어 문자(\u0000-\u001F, \u007F)와 공백을 제거해 scheme 난독화를 탐지한다.
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code > 0x20 && code !== 0x7f) {
      out += value[i];
    }
  }
  return out;
}

function extractUriScheme(candidate: string): string | null {
  const match = candidate.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  return match ? `${match[1].toLowerCase()}:` : null;
}

function normalizeUrlCandidate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const compact = stripControlAndWhitespace(trimmed);
  if (!compact) return null;

  return trimmed;
}

/**
 * 링크 href가 허용 스킴(`http:`, `https:`, `mailto:`) 또는 안전한 상대 경로/해시인지 검증한다.
 */
export function normalizeSafeLinkHref(href?: string | null): string | null {
  const trimmed = normalizeUrlCandidate(href);
  if (!trimmed) return null;

  const compact = stripControlAndWhitespace(trimmed);
  let decodedCompact = compact;
  try {
    decodedCompact = stripControlAndWhitespace(decodeURIComponent(compact));
  } catch {
    decodedCompact = compact;
  }

  // protocol-relative(`//host`) URL은 외부 리소스 오용 가능성이 있어 차단한다.
  if (compact.startsWith('//') || decodedCompact.startsWith('//')) {
    return null;
  }

  const scheme =
    extractUriScheme(decodedCompact) ?? extractUriScheme(compact);
  if (scheme) {
    return SAFE_LINK_SCHEMES.has(scheme) ? trimmed : null;
  }

  if (
    trimmed.startsWith('#') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../')
  ) {
    return trimmed;
  }

  return trimmed;
}

/**
 * 이미지 src를 로컬(상대 경로) / 외부(자동 로드 차단 후 안전 링크 전환) / 차단으로 분류한다.
 */
export function normalizeSafeImageSrc(
  src?: string | null,
): SafeImageResolution {
  const trimmed = normalizeUrlCandidate(src);
  if (!trimmed) return { kind: 'blocked' };

  const compact = stripControlAndWhitespace(trimmed);
  let decodedCompact = compact;
  try {
    decodedCompact = stripControlAndWhitespace(decodeURIComponent(compact));
  } catch {
    decodedCompact = compact;
  }

  if (compact.startsWith('//') || decodedCompact.startsWith('//')) {
    return { kind: 'blocked' };
  }

  const scheme =
    extractUriScheme(decodedCompact) ?? extractUriScheme(compact);
  if (scheme) {
    if (SAFE_EXTERNAL_IMAGE_SCHEMES.has(scheme)) {
      return { kind: 'external', href: trimmed };
    }
    return { kind: 'blocked' };
  }

  // 상대 경로(`/api/...`, `./...`, `../...`, `assets/...`)만 동일 출처 로컬 이미지로 허용한다.
  if (trimmed.startsWith('#')) {
    return { kind: 'blocked' };
  }

  return { kind: 'local', src: trimmed };
}

/**
 * Raw HTML 비활성화, 안전 링크(noopener noreferrer 강제), 외부 이미지 자동 로드 차단이 적용된 Marked 렌더러를 생성한다.
 */
export function createSafeMarkdownRenderer(options?: {
  code?: RendererObject['code'];
}): RendererObject {
  const renderer: RendererObject = {
    html({ text }: Tokens.HTML | Tokens.Tag) {
      return escapeHtml(text);
    },
    link({ href, title, tokens }: Tokens.Link) {
      const labelHtml = this.parser.parseInline(tokens);
      const safeHref = normalizeSafeLinkHref(href);
      if (!safeHref) {
        return `<span class="md-unsafe-link">${labelHtml}</span>`;
      }
      const isExternal = /^https?:/i.test(safeHref);
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      const targetAttr = isExternal ? ' target="_blank"' : '';
      return `<a href="${escapeHtml(safeHref)}"${titleAttr}${targetAttr} rel="noopener noreferrer">${labelHtml}</a>`;
    },
    image({ href, title, text }: Tokens.Image) {
      const altText = text ?? '';
      const resolved = normalizeSafeImageSrc(href);
      if (resolved.kind === 'local') {
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        return `<img src="${escapeHtml(resolved.src)}" alt="${escapeHtml(altText)}"${titleAttr} loading="lazy" />`;
      }
      if (resolved.kind === 'external') {
        const label = altText ? `[외부 이미지: ${altText}]` : '[외부 이미지]';
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        return `<a href="${escapeHtml(resolved.href)}"${titleAttr} target="_blank" rel="noopener noreferrer" class="md-external-image-link">${escapeHtml(label)}</a>`;
      }
      const blockedLabel = altText
        ? `[차단된 이미지: ${altText}]`
        : '[차단된 이미지]';
      return `<span class="md-blocked-image">${escapeHtml(blockedLabel)}</span>`;
    },
  };

  if (options?.code) {
    renderer.code = options.code;
  }

  return renderer;
}

/**
 * 사용자 마크다운 HTML 출력에서 raw HTML 위험 요소(script, svg, foreignObject, inline style 등)를 제거한다.
 */
export function sanitizeMarkdownHtml(html: string): string {
  const purified = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'svg',
      'math',
      'foreignobject',
      'foreignObject',
      'form',
      'button',
      'select',
      'textarea',
      'meta',
      'link',
      'base',
    ],
    FORBID_ATTR: [
      'style',
      'srcdoc',
      'formaction',
      'action',
      'method',
      'xlink:href',
      'xmlns',
    ],
    ADD_ATTR: ['target', 'rel', 'loading'],
    ALLOW_DATA_ATTR: false,
  });

  if (typeof DOMParser === 'undefined') {
    return purified;
  }

  const parsed = new DOMParser().parseFromString(purified, 'text/html');
  parsed.body.querySelectorAll('a').forEach((anchor) => {
    const safeHref = normalizeSafeLinkHref(anchor.getAttribute('href'));
    if (!safeHref) {
      anchor.removeAttribute('href');
      anchor.removeAttribute('target');
      anchor.removeAttribute('rel');
      return;
    }
    anchor.setAttribute('href', safeHref);
    anchor.setAttribute('rel', 'noopener noreferrer');
    if (/^https?:/i.test(safeHref)) {
      anchor.setAttribute('target', '_blank');
    }
  });

  parsed.body.querySelectorAll('img').forEach((img) => {
    const resolved = normalizeSafeImageSrc(img.getAttribute('src'));
    if (resolved.kind !== 'local') {
      img.remove();
    } else {
      img.setAttribute('src', resolved.src);
    }
  });

  return parsed.body.innerHTML;
}

function sanitizeKatexInlineStyle(styleValue: string): string {
  const declarations = styleValue.split(';');
  const safeParts: string[] = [];

  for (const decl of declarations) {
    const colonIndex = decl.indexOf(':');
    if (colonIndex === -1) continue;
    const prop = decl.slice(0, colonIndex).trim().toLowerCase();
    const val = decl.slice(colonIndex + 1).trim();
    if (!prop || !val) continue;
    if (!SAFE_KATEX_STYLE_PROPS.has(prop)) continue;
    if (UNSAFE_CSS_VALUE_PATTERN.test(val)) continue;
    if (!SAFE_CSS_VALUE_PATTERN.test(val)) continue;
    safeParts.push(`${prop}:${val}`);
  }

  return safeParts.join(';');
}

/**
 * KaTeX 렌더링 HTML을 별도 화이트리스트 정책으로 살균해 수식 레이아웃(`style`, MathML, SVG 기호)만 안전하게 유지한다.
 */
export function sanitizeKatexHtml(katexHtml: string): string {
  const purified = DOMPurify.sanitize(katexHtml, {
    USE_PROFILES: { html: true, svg: true, mathMl: true },
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'foreignobject',
      'foreignObject',
      'a',
      'img',
      'form',
      'input',
    ],
    FORBID_ATTR: ['href', 'xlink:href', 'src', 'srcdoc', 'formaction'],
    ADD_ATTR: ['style'],
    ALLOW_DATA_ATTR: false,
  });

  if (typeof DOMParser === 'undefined') {
    return purified;
  }

  const parsed = new DOMParser().parseFromString(purified, 'text/html');
  const styledNodes = parsed.body.querySelectorAll('[style]');
  styledNodes.forEach((node) => {
    const rawStyle = node.getAttribute('style') ?? '';
    const safeStyle = sanitizeKatexInlineStyle(rawStyle);
    if (safeStyle) {
      node.setAttribute('style', safeStyle);
    } else {
      node.removeAttribute('style');
    }
  });

  return parsed.body.innerHTML;
}

/**
 * Mermaid 소스에서 `%%{...}%%` 초기화 지시어와 `click` 콜백 구문을 제거한다.
 */
export function sanitizeMermaidSource(source: string): string {
  return source
    .replace(/%%\{[\s\S]*?\}%%/g, '')
    .replace(/^\s*click(?:\s+[^\r\n]*)?$/gim, '')
    .trim();
}

/**
 * Mermaid가 생성한 SVG를 별도 화이트리스트(`foreignObject`·`style`·스크립트·외부 링크 제외)로 살균한다.
 */
export function sanitizeMermaidSvg(svg: string): string {
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: false },
    FORBID_TAGS: [
      'script',
      'style',
      'foreignobject',
      'foreignObject',
      'iframe',
      'object',
      'embed',
      'animate',
      'set',
      'a',
    ],
    FORBID_ATTR: [
      'style',
      'srcdoc',
      'href',
      'xlink:href',
      'formaction',
      'xmlns:xlink',
    ],
    ALLOW_DATA_ATTR: false,
  });
}

/**
 * Marked 파싱 중 보호 블록 치환에 사용할 순수 영숫자 플레이스홀더 토큰을 생성한다.
 */
export function createPlaceholderToken(
  kind: 'MATHBLOCK' | 'MATHINLINE' | 'MERMAID',
  index: number,
): string {
  return `MSPH${kind}${index}END`;
}

/**
 * Marked가 `<p>TOKEN</p>`으로 감싼 블록 플레이스홀더를 포함해 안전 HTML로 치환한다.
 */
export function replaceBlockPlaceholder(
  html: string,
  token: string,
  replacementHtml: string,
): string {
  const wrappedPattern = new RegExp(`<p>\\s*${token}\\s*</p>`, 'g');
  return html.replace(wrappedPattern, replacementHtml).replaceAll(token, replacementHtml);
}
