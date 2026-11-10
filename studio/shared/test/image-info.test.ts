import { describe, expect, test } from 'bun:test';
import { imageInfo } from '../src';

/**
 * What an uploaded SVG may hold. Every hostile file here is a real document for an XML parser (a `<script>` under the root), laid out so
 * that a reader which ends a DOCTYPE, a comment, a CDATA section or a processing instruction in the wrong place sees something harmless.
 */
const NS = 'http://www.w3.org/2000/svg';
const refused = (doc: string) => imageInfo(Buffer.from(doc));
const kept = (doc: string) => expect(refused(doc)).toMatchObject({ ok: true, ext: 'svg' });
const REAL = `<svg xmlns="${NS}"><script>alert(document.domain)</script></svg>`;

describe('a DOCTYPE cannot end early', () => {
  test('a quoted literal that holds ">" and a comment opener does not hide the document behind a fake root', () => {
    for (const [name, doc] of Object.entries({
      'a double-quoted SYSTEM literal': `<!DOCTYPE svg SYSTEM "x><svg xmlns='${NS}'/><!--">\n${REAL}\n<!-- x -->`,
      'a single-quoted SYSTEM literal': `<!DOCTYPE svg SYSTEM 'x><svg xmlns="${NS}"/><!--'>\n${REAL}\n<!-- x -->`,
      'the system half of a PUBLIC pair': `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x><svg xmlns='${NS}'/><!--">\n${REAL}\n<!-- x -->`,
      'comments inside comments': `<!DOCTYPE svg SYSTEM "x><svg xmlns='${NS}'/><!-- <!--">\n${REAL}\n<!-- y -->`,
      'a CDATA section opened in the literal': `<!DOCTYPE svg SYSTEM "x><svg xmlns='${NS}'><g><![CDATA[">\n<svg xmlns="${NS}"><script>alert(1)</script><g><![CDATA[x]]></g></svg>`,
      'a processing instruction opened in the literal': `<!DOCTYPE svg SYSTEM "x><svg xmlns='${NS}'><g><?p ">\n<svg xmlns="${NS}"><script>alert(1)</script><g><?p ?></g></svg>`,
      'comments before it': `<!-- a --><!-- b -->\n<!DOCTYPE svg SYSTEM "x><svg xmlns='${NS}'/><!--">\n${REAL}\n<!-- x -->`,
    })) expect(refused(doc), name).toMatchObject({ ok: false });
  });

  test('a DOCTYPE with an internal subset, or one that is not an svg’s, is refused', () => {
    expect(refused(`<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="${NS}"/>`)).toMatchObject({ ok: false });
    expect(refused(`<!DOCTYPE html><svg xmlns="${NS}"/>`)).toMatchObject({ ok: false });
  });

  test('what a drawing tool writes is kept: the SVG 1.1 declaration, a bare one, a single-quoted one', () => {
    const body = `<svg xmlns="${NS}" viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>`;
    kept(`<?xml version="1.0" encoding="UTF-8"?>\n<!-- made by a tool -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n${body}`);
    kept(`<!DOCTYPE svg>\n${body}`);
    kept(`<!DOCTYPE svg SYSTEM 'svg.dtd'>\n${body}`);
  });
});

describe('a style is read whole', () => {
  const style = (css: string) => `<svg xmlns="${NS}"><style>${css}</style><rect/></svg>`;

  test('a comment or a CDATA section in the middle of a rule does not keep it from being read', () => {
    for (const [name, css] of Object.entries({
      'an @import split by a comment': `@im<!-- -->port 'http://evil.test/x.css';`,
      'a url( split by a comment': `a{background:u<!-- -->rl(http://evil.test/a.png)}`,
      'an @import split by a CDATA section': `@im<![CDATA[port]]> 'http://evil.test/x.css';`,
    })) expect(refused(style(css)), name).toMatchObject({ ok: false });
  });

  test('an element inside a style is refused: the text after it was never read', () => {
    expect(refused(style(`<g>x</g>@import 'http://evil.test/x.css';`))).toMatchObject({ ok: false });
  });

  test('a style a drawing tool writes is kept, comments and all', () => {
    kept(style(`.a{fill:url(#g);stroke:#000}<!-- the second rule -->.b{fill:#fff}`));
    kept(style(`<![CDATA[.a{fill:url(#g)}]]>`));
  });
});
