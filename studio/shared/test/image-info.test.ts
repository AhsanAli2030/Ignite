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

/**
 * A processing instruction and a namespace each let two files that are harmless one by one run script together: `<?xml-stylesheet?>` makes a browser
 * apply a file as an XSLT transform, and `xsl:text disable-output-escaping` in that file prints a script. Both payloads are the ones the gate once accepted.
 */
const XSL = 'http://www.w3.org/1999/XSL/Transform';
const XLINK = 'http://www.w3.org/1999/xlink';
const ROOT = (inner = '<rect/>', attrs = '') => `<svg xmlns="${NS}"${attrs}>${inner}</svg>`;

describe('a processing instruction', () => {
  test('the stylesheet that turns one SVG into another file’s script is refused, wherever it sits', () => {
    const pi = '<?xml-stylesheet type="text/xsl" href="xslt-sheet.svg"?>';
    for (const [name, doc] of Object.entries({
      'the checker’s file': `${pi}\n<svg xmlns="${NS}" width="300" height="300"><rect width="300" height="300" fill="red"/></svg>`,
      'after the XML declaration': `<?xml version="1.0" encoding="UTF-8"?>\n${pi}\n${ROOT()}`,
      'after a comment and a DOCTYPE': `<?xml version="1.0"?><!-- a -->\n<!DOCTYPE svg>\n${pi}\n${ROOT()}`,
      'after the root': `${ROOT()}\n${pi}`,
      'inside the root': ROOT(`<g>${pi}</g>`),
      'a local fragment as its href': `<?xml-stylesheet type="text/xsl" href="#x"?>\n${ROOT()}`,
    })) expect(refused(doc), name).toMatchObject({ ok: false });
  });

  test('so is every other processing instruction: one before the root, one after it, a second declaration, a declaration that is not first', () => {
    for (const [name, doc] of Object.entries({
      'a single instruction': `<?foo bar?>\n${ROOT()}`,
      'one after the declaration': `<?xml version="1.0"?><?foo bar?>${ROOT()}`,
      'one after the root': `${ROOT()}<?foo bar?>`,
      'one in a group': ROOT('<g><?php echo 1 ?></g>'),
      'a second declaration': `<?xml version="1.0"?><?xml version="1.0"?>${ROOT()}`,
      'a declaration after a space': ` <?xml version="1.0"?>${ROOT()}`,
      'a declaration after a comment': `<!-- a --><?xml version="1.0"?>${ROOT()}`,
      'a declaration with an attribute of its own': `<?xml version="1.0" href="s.svg"?>${ROOT()}`,
    })) expect(refused(doc), name).toMatchObject({ ok: false });
  });

  test('a charset this reader does not decode is refused: it could end a tag where the browser sees none', () => {
    for (const enc of ['UTF-16', 'ISO-2022-JP', 'Shift_JIS', 'UTF-7']) expect(refused(`<?xml version="1.0" encoding="${enc}"?>${ROOT()}`), enc).toMatchObject({ ok: false });
  });

  test('the declaration at the start is kept: version, UTF-8, standalone, single quotes, a byte-order mark before it', () => {
    kept(`<?xml version="1.0"?>${ROOT()}`);
    kept(`<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n${ROOT()}`);
    kept(`<?xml version='1.0' encoding='utf-8' standalone='yes'?>${ROOT()}`);
    kept(`﻿<?xml version="1.0" encoding="UTF-8"?>${ROOT()}`);
  });
});

describe('a namespace', () => {
  test('the stylesheet file, with an xsl element printing a script, is refused', () => {
    const sheet = `<svg xmlns="${NS}" xmlns:xsl="${XSL}" xsl:version="1.0" width="1" height="1"><xsl:text disable-output-escaping="yes">&lt;script xmlns="${NS}"&gt;window.__ran=true;fetch('http://127.0.0.1:48811/hit')&lt;/script&gt;</xsl:text></svg>`;
    expect(refused(sheet)).toMatchObject({ ok: false });
  });

  test('an element is read in the SVG namespace or not at all: a prefix is never stripped, and no default namespace is swapped', () => {
    for (const [name, doc] of Object.entries({
      'xsl:text under the SVG name': ROOT(`<xsl:text xmlns:xsl="${XSL}"/>`),
      'a prefix with nothing declared': ROOT('<xsl:text/>'),
      'x:script': ROOT(`<x:script xmlns:x="${NS}">alert(1)</x:script>`),
      'the SVG namespace under another name (svg:rect)': ROOT(`<svg:rect xmlns:svg="${NS}"/>`),
      'an alias for the whole document': `<svg:svg xmlns:svg="${NS}"><svg:rect/></svg:svg>`,
      'text in the XSLT namespace by default': ROOT(`<text xmlns="${XSL}" disable-output-escaping="yes">x</text>`),
      'a group in the XHTML namespace': ROOT('<g xmlns="http://www.w3.org/1999/xhtml"><a href="x">y</a></g>'),
      'the default namespace undeclared': ROOT('<g xmlns=""><text/></g>'),
      'a root with the XSLT namespace as its own': `<svg xmlns="${XSL}"><rect/></svg>`,
      'a root with no namespace at all': '<svg width="10" height="10"><rect/></svg>',
      'a root that is not an SVG’s': `<dc:svg xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns="${NS}"/>`,
    })) expect(refused(doc), name).toMatchObject({ ok: false });
  });

  test('a prefix is declared for its own address only: xlink pointed at XSLT, an editor’s prefix on a namespace that does something, any other prefix', () => {
    for (const [name, doc] of Object.entries({
      'xlink on the XSLT namespace': ROOT(`<g xmlns:xlink="${XSL}" xlink:version="1.0"/>`),
      'dc on the XSLT namespace': ROOT(`<metadata xmlns:dc="${XSL}"><dc:text disable-output-escaping="yes">x</dc:text></metadata>`),
      'inkscape on the XSLT namespace': ROOT(`<g xmlns:inkscape="${XSL}"/>`),
      'a prefix of an XSLT namespace': ROOT(`<g xmlns:xsl="${XSL}"/>`),
      'a prefix of any namespace': ROOT('<g xmlns:foo="urn:x"/>'),
      'a prefix with no name': ROOT('<g xmlns:="urn:x"/>'),
      'an xsl attribute with nothing declared': `<svg xmlns="${NS}" xsl:version="1.0"><rect/></svg>`,
      'an object’s own name as a prefix': ROOT('<constructor:x/>'),
      'a metadata attribute that is a link out': ROOT(`<metadata xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:RDF rdf:href="javascript:alert(1)"/></metadata>`),
    })) expect(refused(doc), name).toMatchObject({ ok: false });
  });

  test('what Illustrator and Inkscape write is kept: xlink, the editors’ metadata and notes, the svg prefix Inkscape declares beside the default', () => {
    kept(`<?xml version="1.0" encoding="utf-8"?>\n<!-- Generator: Adobe Illustrator 24.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->\n<svg version="1.1" id="Layer_1" xmlns="${NS}" xmlns:xlink="${XLINK}" x="0px" y="0px" viewBox="0 0 100 100" style="enable-background:new 0 0 100 100;" xml:space="preserve">\n<style type="text/css">\n\t.st0{fill:#FF0000;}\n</style>\n<g><rect x="10" y="10" class="st0" width="80" height="80"/><use xlink:href="#a"/></g>\n</svg>`);
    kept(`<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!-- Created with Inkscape (http://www.inkscape.org/) -->\n<svg xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:cc="http://creativecommons.org/ns#" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:svg="${NS}" xmlns="${NS}" xmlns:xlink="${XLINK}" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="210mm" height="297mm" viewBox="0 0 210 297" version="1.1" id="svg8" inkscape:version="0.92.4" sodipodi:docname="drawing.svg">\n<defs id="defs2"/>\n<sodipodi:namedview id="base" pagecolor="#ffffff" inkscape:zoom="0.35" inkscape:current-layer="layer1"/>\n<metadata id="metadata5"><rdf:RDF><cc:Work rdf:about=""><dc:format>image/svg+xml</dc:format><dc:type rdf:resource="http://purl.org/dc/dcmitype/StillImage"/><dc:title></dc:title></cc:Work></rdf:RDF></metadata>\n<g inkscape:label="Layer 1" inkscape:groupmode="layer" id="layer1"><rect style="fill:#ff0000" id="rect10" width="50" height="50" x="10" y="10"/></g>\n</svg>`);
    kept(`<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg xmlns:cc="http://web.resource.org/cc/" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="${NS}" xmlns:sodipodi="http://inkscape.sourceforge.net/DTD/sodipodi-0.dtd" width="100" height="100"><metadata><rdf:RDF><cc:Work rdf:about=""/></rdf:RDF></metadata><rect width="10" height="10"/></svg>`);
    kept(ROOT(`<g xmlns="${NS}"><rect/></g>`));
  });
});

describe('a file cannot keep the gate busy', () => {
  /** Each of these was a pattern that backtracks without end, or in the square of the file's length, on a file that is not the thing it looks for. */
  const ms = (doc: string) => { const from = performance.now(); imageInfo(Buffer.from(doc)); return performance.now() - from; };

  test('10 000 empty comments before the root, or before something that is not one, are read in under 50 ms', () => {
    expect(ms('<!---->'.repeat(10_000) + 'x')).toBeLessThan(50);
    expect(ms('<!---->'.repeat(10_000) + ROOT())).toBeLessThan(50);
    expect(ms('<!---->'.repeat(28) + 'x')).toBeLessThan(50);   // the 28 comments that took the old pattern most of a second
    expect(ms(ROOT('<!---->'.repeat(10_000)))).toBeLessThan(50);
  });

  test('a long run of digits in a viewBox, or of spaces in a url(, is read in under 50 ms', () => {
    expect(ms(`<svg xmlns="${NS}" viewBox="0 0 ${'1'.repeat(200_000)}x"/>`)).toBeLessThan(50);
    expect(ms(ROOT(`<style>a{b:url(${' '.repeat(200_000)}#g)}</style>`))).toBeLessThan(50);
    expect(ms(ROOT(`<style>a{b:url("${' '.repeat(200_000)}#g")}</style>`))).toBeLessThan(50);
  });

  test('the size is read from the viewBox when there is no width: its last two of four numbers, commas or spaces between', () => {
    expect(imageInfo(Buffer.from(`<svg xmlns="${NS}" viewBox="0, 0 40.4 20"><rect/></svg>`))).toMatchObject({ ok: true, width: 40, height: 20 });
    expect(imageInfo(Buffer.from(`<svg xmlns="${NS}" viewBox="0 0 x"><rect/></svg>`))).toEqual({ ok: true, ext: 'svg', width: undefined, height: undefined });
  });
});
