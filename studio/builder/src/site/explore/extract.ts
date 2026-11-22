/**
 * What one page holds, read inside the page: this function runs in Chrome (serialised by page.evaluate), so it can use
 * nothing from outside. Everything it returns is hostile and capped. A form with a password or card field is flagged
 * here so it never reaches a model.
 */
export type RawForm = { heading: string; sensitive: boolean; fields: { name: string; label: string; type: string; required: boolean; options: string[] }[] };
export type RawImage = { src: string; alt: string; area: number; y: number; near: string };
export type RawSection = { heading: string; text: string; images: string[] };
export type PageData = {
  title: string; lang: string; description: string; siteName: string; jsonLd: string[];
  nav: { text: string; href: string }[]; links: { text: string; href: string }[]; action: { text: string; href: string } | null;
  sections: RawSection[]; text: string; words: number; emails: string[]; phones: string[]; forms: RawForm[]; images: RawImage[];
  logo: { src: string; inline: boolean; text: string } | null;
  colours: { label: string; value: string }[]; fonts: { heading: string; body: string }; radius: number; motion: string[];
  password: boolean; captcha: boolean; height: number;
};

export function extractPage(): PageData {
  const cap = (s: unknown, n: number) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  const abs = (u: string | null | undefined) => { try { return u ? new URL(u, location.href).toString() : ''; } catch { return ''; } };
  const visible = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const meta = (n: string) => cap(document.querySelector(`meta[name="${n}"],meta[property="${n}"]`)?.getAttribute('content'), 300);
  const body = document.body;
  // what closed panels held, read while they were open (settlePage): FAQ answers, mostly
  const panels = cap((window as unknown as { __studioPanels?: string[] }).__studioPanels?.join('\n\n'), 30_000);
  const bodyText = `${(body?.innerText ?? '').slice(0, 170_000)}\n\n${panels}`.trim();
  const words = bodyText.split(/\s+/).filter(Boolean).length;
  const linkOf = (a: Element) => ({ text: cap((a as HTMLElement).innerText || a.getAttribute('aria-label'), 80), href: abs(a.getAttribute('href')) });
  const allLinks = [...document.querySelectorAll('a[href]')].slice(0, 300).map(linkOf).filter((l) => /^(https?|mailto|tel):/i.test(l.href));
  const navs = [...document.querySelectorAll('header a[href], nav a[href], footer a[href]')].slice(0, 80).map(linkOf).filter((l) => /^https?:/i.test(l.href));

  // the main action: a filled button-like link in the header or first screen
  const isFilled = (e: Element) => { const c = getComputedStyle(e).backgroundColor; return !/rgba\(0, 0, 0, 0\)|transparent/.test(c); };
  const actionEl = [...document.querySelectorAll('header a[href], main a[href], a[class*=btn], a[class*=button], button')].find((e) => visible(e) && isFilled(e) && e.getBoundingClientRect().top < innerHeight && cap((e as HTMLElement).innerText, 40).length > 1);
  const action = actionEl ? { text: cap((actionEl as HTMLElement).innerText, 40), href: abs(actionEl.getAttribute('href')) } : null;

  // pictures
  const largest = (srcset: string) => {
    const out: { url: string; n: number }[] = [];
    let i = 0;
    while (i < srcset.length) {
      while (i < srcset.length && /[\s,]/.test(srcset[i])) i++;
      let j = i;
      while (j < srcset.length && !/\s/.test(srcset[j])) j++;
      let url = srcset.slice(i, j);
      i = j;
      let desc = '';
      if (url.endsWith(',')) url = url.replace(/,+$/, '');
      else { let depth = 0; while (i < srcset.length && (srcset[i] !== ',' || depth > 0)) { if (srcset[i] === '(') depth++; if (srcset[i] === ')') depth--; desc += srcset[i++]; } }
      const m = /([\d.]+)([wx])/.exec(desc);
      if (url) out.push({ url, n: m ? Number(m[1]) * (m[2] === 'x' ? 1000 : 1) : 1000 });
    }
    return out.sort((a, b) => b.n - a.n)[0]?.url;
  };
  const headingBefore = (e: Element) => {
    const sec = e.closest('section,article,main,div');
    return cap(sec?.querySelector('h1,h2,h3')?.textContent, 80);
  };
  const seen = new Set<string>();
  const images: RawImage[] = [];
  const srcOf = new Map<Element, string>();
  const push = (e: Element, raw: string, alt: string) => {
    const src = abs(raw);
    if (!/^(https?:|data:image\/)/i.test(src) || src.length > 200_000) return;
    srcOf.set(e, src);
    if (seen.has(src) || images.length >= 300) return;
    seen.add(src);
    const r = e.getBoundingClientRect();
    images.push({ src, alt: cap(alt, 200), area: Math.round(r.width * r.height), y: Math.round(r.top + scrollY), near: headingBefore(e) });
  };
  for (const im of [...document.images].slice(0, 400)) {
    if (!visible(im) && !im.getAttribute('data-src')) continue;
    const sources = [...(im.closest('picture')?.querySelectorAll('source') ?? [])];
    const set = im.srcset || sources.map((s) => s.srcset).find(Boolean) || im.getAttribute('data-srcset') || '';
    const raw = (set && largest(set)) || im.getAttribute('data-src') || im.currentSrc || im.src;
    push(im, raw, im.alt);
  }
  for (const e of [...document.querySelectorAll('section,header,div,figure,a')].slice(0, 2000)) {
    const r = e.getBoundingClientRect();
    if (r.width * r.height < 40_000) continue;
    const m = /url\((["']?)(.*?)\1\)/.exec(getComputedStyle(e).backgroundImage);
    if (m) push(e, m[2], '');
  }

  // the logo: the header's home link, then anything called a logo
  const home = [...document.querySelectorAll('header a[href], nav a[href]')].find((a) => { try { return new URL((a as HTMLAnchorElement).href).pathname === '/'; } catch { return false; } });
  const logoEl = home?.querySelector('img,svg') ?? document.querySelector('header [class*=logo i] img, header [class*=logo i] svg, header img[alt*=logo i], [class*=logo i] img, [class*=logo i] svg');
  let logo: PageData['logo'] = null;
  if (logoEl && visible(logoEl)) {
    if (logoEl.tagName.toLowerCase() === 'img') logo = { src: abs((logoEl as HTMLImageElement).currentSrc || (logoEl as HTMLImageElement).src), inline: false, text: '' };
    else { logoEl.setAttribute('data-studio-logo', '1'); logo = { src: '', inline: true, text: '' }; }
  } else if (home && cap((home as HTMLElement).innerText, 40)) logo = { src: '', inline: false, text: cap((home as HTMLElement).innerText, 40) };

  // words by section, with their pictures in place
  // the page's blocks: whatever holds its words, not only <section>s. A hero is often a <header> of its own.
  const skip = /^(NAV|SCRIPT|STYLE|NOSCRIPT|TEMPLATE|LINK|META|SVG)$/;
  const size = (e: Element) => ((e as HTMLElement).innerText ?? '').length;
  const childrenOf = (e: Element) => [...e.children].filter((c) => !skip.test(c.tagName.toUpperCase()));
  const main = document.querySelector('main');
  let blocks: Element[] = [...(main ? [...document.querySelectorAll('body header')].filter((h) => !main.contains(h) && h.querySelector('h1')) : []), ...childrenOf(main ?? body)];
  // a wrapper holding nearly everything isn't a block: look inside it
  for (let depth = 0; depth < 6; depth++) {
    const total = blocks.reduce((n, e) => n + size(e), 0) || 1;
    const wrapper = blocks.find((e) => size(e) > total * 0.7 && childrenOf(e).length > 1 && !/^(SECTION|ARTICLE)$/.test(e.tagName.toUpperCase()));
    if (!wrapper) break;
    blocks = blocks.flatMap((e) => (e === wrapper ? childrenOf(e) : [e]));
  }
  const sections: RawSection[] = blocks.slice(0, 60).map((e) => ({
    heading: cap(e.querySelector('h1,h2,h3')?.textContent, 200),
    text: cap((e as HTMLElement).innerText, 6000),
    // its pictures, backgrounds included
    images: [...srcOf.entries()].filter(([el]) => e === el || e.contains(el)).map(([, src]) => src).slice(0, 12),
  })).filter((s) => s.text || s.images.length);
  if (panels) sections.push({ heading: '', text: panels, images: [] });

  // contact details: only what the page really shows or links
  const found = (re: RegExp, n: number) => [...new Set((bodyText.match(re) ?? []).map((x) => x.trim()))].slice(0, n);
  const emails = [...new Set([...allLinks.filter((l) => /^mailto:/i.test(l.href)).map((l) => decodeURIComponent(l.href.slice(7).split('?')[0]).toLowerCase()), ...found(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, 10).map((x) => x.toLowerCase())])].slice(0, 10);
  const phones = [...new Set([...allLinks.filter((l) => /^tel:/i.test(l.href)).map((l) => l.href.slice(4).trim()), ...found(/(?:\+\d{1,3}[\s-]?)?(?:\(\d{2,5}\)[\s-]?)?\d{2,5}[\s-]\d{3,4}[\s-]?\d{0,4}/g, 10).filter((x) => x.replace(/\D/g, '').length >= 9)])].slice(0, 10);

  // forms: a password or card field marks the whole form, which then never comes across
  const SENSITIVE = /pass(word|code|phrase)|card.?(number|no)|cvv|cvc|expir|iban|sort.?code|ssn|social.?security/i;
  const forms: RawForm[] = [...document.forms].slice(0, 10).map((f) => {
    const controls = [...f.querySelectorAll('input,select,textarea')].filter((c) => !['hidden', 'submit', 'button', 'reset', 'image', 'file'].includes((c as HTMLInputElement).type)).slice(0, 30) as HTMLInputElement[];
    const labelOf = (c: HTMLInputElement) => cap((c.labels && c.labels[0]?.textContent) || c.getAttribute('aria-label') || c.placeholder || c.name, 80);
    return {
      heading: cap(f.querySelector('h1,h2,h3,legend')?.textContent ?? f.closest('section,div')?.querySelector('h1,h2,h3')?.textContent, 80),
      sensitive: controls.some((c) => c.type === 'password' || /^cc-/.test(c.autocomplete) || SENSITIVE.test(`${labelOf(c)} ${c.name} ${c.id}`)),
      fields: controls.map((c) => ({ name: cap(c.name || c.id, 40), label: labelOf(c), type: c.tagName === 'TEXTAREA' ? 'textarea' : c.tagName === 'SELECT' ? 'select' : c.type, required: c.required, options: c.tagName === 'SELECT' ? [...(c as unknown as HTMLSelectElement).options].slice(0, 30).map((o) => cap(o.text, 60)).filter(Boolean) : [] })),
    };
  }).filter((f) => f.sensitive || f.fields.length > 0);

  // colours: what actually covers the screen, by a grid of points, then the links' and buttons' accent
  const c = document.createElement('canvas'); c.width = c.height = 1;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  const hex = (css: string) => { x.clearRect(0, 0, 1, 1); x.fillStyle = '#000'; x.fillStyle = css; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return d[3] < 200 ? null : `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`; };
  const tally = new Map<string, number>();
  const ink = new Map<string, number>();
  for (let gy = 20; gy < innerHeight; gy += 60) for (let gx = 20; gx < innerWidth; gx += 60) {
    let at: Element | null = document.elementFromPoint(gx, gy);
    let bg: string | null = null;
    while (at && !bg) { bg = hex(getComputedStyle(at).backgroundColor); at = at.parentElement; }
    if (bg) tally.set(bg, (tally.get(bg) ?? 0) + 1);
  }
  for (const e of [...document.querySelectorAll('h1,h2,h3,p,li')].slice(0, 200)) { const h = hex(getComputedStyle(e).color); if (h) ink.set(h, (ink.get(h) ?? 0) + (e.textContent?.length ?? 0)); }
  const accents = new Map<string, number>();
  const sat = (h: string) => { const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16); return Math.max(r, g, b) - Math.min(r, g, b); };
  for (const e of [...document.querySelectorAll('a,button,[class*=btn],[class*=button]')].slice(0, 200)) {
    // a filled button says more than a link's colour, and a browser's default link blue says nothing
    const fill = hex(getComputedStyle(e).backgroundColor);
    if (fill && sat(fill) > 40) accents.set(fill, (accents.get(fill) ?? 0) + 5);
    const ink2 = hex(getComputedStyle(e).color);
    if (ink2 && sat(ink2) > 40 && ink2 !== '#0000ee' && ink2 !== '#551a8b') accents.set(ink2, (accents.get(ink2) ?? 0) + 1);
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  // nothing painted a background: it's the browser's default page
  const colours = [['Page', top(tally) ?? '#ffffff'], ['Text', top(ink)], ['Accent', top(accents)]].filter((p): p is [string, string] => !!p[1]).map(([label, value]) => ({ label, value }));

  const family = (e: Element | null) => cap(e ? getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g, '') : '', 60).replace(/[_-]?(?:[0-9a-f]{6,}|fallback)\b/gi, '').trim();
  const fonts = { heading: family(document.querySelector('h1,h2')), body: family(document.querySelector('p') ?? body) };
  const radius = parseFloat(getComputedStyle(document.querySelector('a[class*=btn],button,[class*=card]') ?? body).borderRadius) || 0;
  const anims = document.getAnimations().length;
  const motion = [anims > 8 ? 'Things animate as the page loads' : '', (window as unknown as { gsap?: unknown }).gsap ? 'GSAP' : '', document.querySelector('[data-aos]') ? 'Scroll reveals (AOS)' : '', document.documentElement.classList.contains('lenis') ? 'Smooth scrolling' : '', document.querySelector('[data-framer-name],[data-framer-component-type]') ? 'Framer' : ''].filter(Boolean);

  return {
    title: cap(document.title, 200), lang: cap(document.documentElement.lang, 12), description: meta('description') || meta('og:description'), siteName: meta('og:site_name'),
    jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 6).map((s) => (s.textContent ?? '').slice(0, 10_000)),
    nav: navs, links: allLinks, action, sections, text: bodyText.slice(0, 40_000), words, emails, phones, forms, images, logo, colours, fonts, radius, motion,
    password: !!document.querySelector('input[type=password]'),
    captcha: !!document.querySelector('iframe[src*="captcha" i],iframe[src*="challenges.cloudflare" i],[class*="g-recaptcha"],[id*="cf-challenge"]'),
    height: Math.min(document.documentElement.scrollHeight, 60_000),
  };
}

/**
 * Open what is closed and read it, scroll down and back so lazy pictures load, and hide what covers the page (a cookie
 * banner). The only clicks are on buttons that say they open a panel: never a link, a form's button or the site's menu.
 */
export async function settlePage() {
  for (const d of [...document.querySelectorAll('details:not([open])')].slice(0, 60)) (d as HTMLDetailsElement).open = true;
  const read: string[] = [];
  const toggles = [...document.querySelectorAll('main button[aria-expanded="false"], section button[aria-expanded="false"], main [role="button"][aria-expanded="false"], section [role="button"][aria-expanded="false"]')]
    .filter((b) => !b.closest('header,nav,form,footer,a') && (b as HTMLButtonElement).type !== 'submit').slice(0, 40) as HTMLElement[];
  for (const b of toggles) {
    const q = (b.innerText ?? '').trim();
    b.click();
    await new Promise((r) => setTimeout(r, 120));
    const id = b.getAttribute('aria-controls');
    const panel = id ? document.getElementById(id) : null;
    const a = (panel as HTMLElement | null)?.innerText?.trim();
    if (a) read.push(`${q}\n${a}`);
  }
  (window as unknown as { __studioPanels?: string[] }).__studioPanels = read;
  for (const e of [...document.querySelectorAll('body *')].slice(0, 4000)) {
    const s = getComputedStyle(e);
    if (s.position !== 'fixed') continue;
    const r = e.getBoundingClientRect();
    const covers = r.width * r.height > innerWidth * innerHeight * 0.15;
    if (covers || /cookie|consent|privacy|gdpr/i.test(`${e.id} ${e.className} ${(e.textContent ?? '').slice(0, 300)}`)) (e as HTMLElement).style.setProperty('display', 'none', 'important');
  }
  const step = Math.max(400, innerHeight - 100);
  for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 8000); y += step) {
    scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 90));
  }
  scrollTo(0, 0);
}
