import katex from 'katex';
import { Marked } from 'marked';
import {
  createPlaceholderToken,
  createSafeMarkdownRenderer,
  escapeHtml,
  normalizeSafeImageSrc,
  normalizeSafeLinkHref,
  replaceBlockPlaceholder,
  sanitizeKatexHtml,
  sanitizeMarkdownHtml,
  sanitizeMermaidSource,
  sanitizeMermaidSvg,
} from './markdownSanitizer';

describe('markdownSanitizer', () => {
  it('이메일/HTTP/상대경로 링크만 허용하고 javascript/data 스킴과 // protocol-relative 링크를 차단한다', () => {
    expect(normalizeSafeLinkHref('https://example.com/docs')).toBe(
      'https://example.com/docs',
    );
    expect(normalizeSafeLinkHref('mailto:user@example.com')).toBe(
      'mailto:user@example.com',
    );
    expect(normalizeSafeLinkHref('/spaces/notes')).toBe('/spaces/notes');
    expect(normalizeSafeLinkHref('#section-1')).toBe('#section-1');

    const jsScheme = ['java', 'script:'].join('');
    expect(normalizeSafeLinkHref(`${jsScheme}alert(1)`)).toBeNull();
    expect(normalizeSafeLinkHref('java\tscript:alert(1)')).toBeNull();
    expect(normalizeSafeLinkHref('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(normalizeSafeLinkHref('vbscript:msgbox(1)')).toBeNull();
    expect(normalizeSafeLinkHref('//evil.example.com/phish')).toBeNull();
  });

  it('외부 이미지는 자동 로드를 차단해 external로 분류하고 상대 경로 이미지만 local로 허용한다', () => {
    expect(normalizeSafeImageSrc('/api/v1/assets/demo.png')).toEqual({
      kind: 'local',
      src: '/api/v1/assets/demo.png',
    });
    expect(normalizeSafeImageSrc('./diagram.svg')).toEqual({
      kind: 'local',
      src: './diagram.svg',
    });
    expect(normalizeSafeImageSrc('https://cdn.example.com/pixel.png')).toEqual({
      kind: 'external',
      href: 'https://cdn.example.com/pixel.png',
    });
    const jsScheme = ['java', 'script:'].join('');
    expect(normalizeSafeImageSrc(`${jsScheme}alert(1)`)).toEqual({
      kind: 'blocked',
    });
    expect(normalizeSafeImageSrc('data:image/svg+xml,<svg/>')).toEqual({
      kind: 'blocked',
    });
    expect(normalizeSafeImageSrc('//evil.com/pixel.png')).toEqual({
      kind: 'blocked',
    });
  });

  it('raw HTML/script/iframe/on* 핸들러/인라인 style/svg foreignObject를 실행 가능한 DOM으로 남기지 않는다', () => {
    const md = [
      '<script>alert(1)</script>',
      '<img src=x onerror=alert(1)>',
      '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
      '<div style="background:url(javascript:alert(1))">inline</div>',
      '<svg><foreignObject><body onload="alert(1)"></body></foreignObject></svg>',
      '[위험 링크](javascript:alert(1))',
      '[외부 링크](https://example.com)',
      '![외부 이미지](https://tracker.example.com/pixel.png)',
      '![로컬 이미지](/assets/preview.png)',
    ].join('\n\n');

    const markedInstance = new Marked({
      gfm: true,
      breaks: true,
      renderer: createSafeMarkdownRenderer(),
    });
    const rendered = markedInstance.parse(md) as string;
    const sanitized = sanitizeMarkdownHtml(rendered);

    const container = document.createElement('div');
    container.innerHTML = sanitized;

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
    expect(container.querySelector('foreignObject, foreignobject')).toBeNull();
    expect(container.querySelector('[style]')).toBeNull();
    expect(container.querySelector('[onerror], [onload]')).toBeNull();

    // raw HTML 태그는 일반 텍스트로 표시되어야 한다.
    expect(container.textContent).toContain('<script>alert(1)</script>');

    // 안전하지 않은 링크는 href 없이 무력화되고 외부 링크에는 noopener noreferrer가 강제된다.
    const jsScheme = ['java', 'script:'].join('');
    const unsafeLinks = Array.from(container.querySelectorAll('a')).filter(
      (anchor) => anchor.getAttribute('href')?.startsWith(jsScheme),
    );
    expect(unsafeLinks).toHaveLength(0);

    const safeExternalLink = container.querySelector(
      'a[href="https://example.com"]',
    );
    expect(safeExternalLink?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(safeExternalLink?.getAttribute('target')).toBe('_blank');

    // 외부 이미지는 <img>가 아닌 안전 링크로 전환되고 로컬 상대 경로 이미지만 <img>로 렌더링된다.
    const imgs = Array.from(container.querySelectorAll('img'));
    expect(imgs).toHaveLength(1);
    expect(imgs[0]?.getAttribute('src')).toBe('/assets/preview.png');

    const externalImageLink = container.querySelector(
      'a[href="https://tracker.example.com/pixel.png"]',
    );
    expect(externalImageLink?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(externalImageLink?.textContent).toContain('외부 이미지');
  });

  it('KaTeX 분수/근호 수식의 레이아웃 style과 SVG는 보존하고 위험 CSS 값은 제거한다', () => {
    const rendered = katex.renderToString(
      String.raw`x = \frac{-b \pm \sqrt{b^2-4ac}}{2a}`,
      { displayMode: true, throwOnError: false, strict: 'ignore', trust: false },
    );

    const injected = `${rendered}<span style="height:1em;background-image:url(javascript:alert(1));color:expression(alert(1))">test</span><script>alert(1)</script>`;
    const safeKatex = sanitizeKatexHtml(injected);

    const container = document.createElement('div');
    container.innerHTML = safeKatex;

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('.katex-html')).not.toBeNull();
    expect(container.querySelector('.frac-line')).not.toBeNull();
    expect(container.querySelector('svg path')).not.toBeNull();
    expect(safeKatex).not.toContain('url(');
    expect(safeKatex).not.toContain('expression(');

    const styledNode = Array.from(container.querySelectorAll('span')).find(
      (el) => el.textContent === 'test',
    );
    expect(styledNode?.getAttribute('style')).toBe('height:1em');
  });

  it('Mermaid 소스의 %%{...}%% 지시어와 click 콜백을 제거한다', () => {
    const dirtySource = [
      "%%{init: {'securityLevel': 'loose', 'theme': 'base'}}%%",
      'graph TD',
      '  A[Start] --> B[End]',
      '  click A call alert("xss")',
      '  click B "javascript:alert(1)" "tooltip"',
    ].join('\n');

    const cleaned = sanitizeMermaidSource(dirtySource);
    expect(cleaned).not.toContain('%%{');
    expect(cleaned).not.toContain('securityLevel');
    expect(cleaned).not.toMatch(/^\s*click\b/im);
    expect(cleaned).toContain('A[Start] --> B[End]');
  });

  it('Mermaid SVG에서 foreignObject, style, script, event handler, 링크를 제거하고 도형은 보존한다', () => {
    const dirtySvg =
      '<svg viewBox="0 0 100 100"><style>.bad{fill:red}</style><script>alert(1)</script><foreignObject width="50" height="50"><div onload="alert(1)">xss</div></foreignObject><a xlink:href="javascript:alert(1)"><rect x="10" y="10" width="30" height="30" style="fill:url(javascript:alert(1))" onclick="alert(1)" /></a><path d="M0 0 L10 10" /></svg>';

    const safeSvg = sanitizeMermaidSvg(dirtySvg);
    const container = document.createElement('div');
    container.innerHTML = safeSvg;

    expect(container.querySelector('style')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('foreignObject, foreignobject')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('[style]')).toBeNull();
    expect(container.querySelector('[onclick], [onload]')).toBeNull();
    expect(container.querySelector('path')).not.toBeNull();
  });

  it('플레이스홀더 치환은 마크다운 문법과 충돌 없이 블록을 안전하게 복원한다', () => {
    const token = createPlaceholderToken('MERMAID', 0);
    const replaced = replaceBlockPlaceholder(
      `<p>앞문단</p><p>${token}</p><p>뒷문단</p>`,
      token,
      '<div class="mermaid-wrapper">ok</div>',
    );
    expect(replaced).toBe(
      '<p>앞문단</p><div class="mermaid-wrapper">ok</div><p>뒷문단</p>',
    );
    expect(escapeHtml(`a&b<c>"d"'e'`)).toBe('a&amp;b&lt;c&gt;&quot;d&quot;&#39;e&#39;');
  });
});
