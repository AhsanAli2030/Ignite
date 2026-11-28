/** What runs inside the page: the audit of what is drawn, the list of things to press, and how a form is filled. */

/** Layout and accessibility facts of the page as drawn. */
export const AUDIT = () => {
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const name = (e: Element) => ((e as HTMLElement).innerText || e.getAttribute('aria-label') || e.getAttribute('title') || e.querySelector('img[alt]')?.getAttribute('alt') || e.querySelector('svg title')?.textContent || (e.getAttribute('aria-labelledby') ? 'x' : '')).trim();
  const els: Record<string, { count: number; visible: number }> = {};
  for (const e of Array.from(document.querySelectorAll('[data-el]'))) {
    const k = e.getAttribute('data-el')!;
    els[k] ??= { count: 0, visible: 0 };
    els[k].count++;
    if (vis(e)) els[k].visible++;
  }
  const brokenImages = Array.from(document.images).filter((i) => vis(i) && i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src') || '(empty src)');
  const emptySrc = Array.from(document.querySelectorAll('img[src=""]')).length;
  const unnamed = Array.from(document.querySelectorAll('button, a[href], [role="button"]')).filter((e) => vis(e) && !name(e)).map((e) => e.outerHTML.slice(0, 160));
  const unlabelled = Array.from(document.querySelectorAll<HTMLInputElement>('input:not([type=hidden]), textarea, select')).filter((e) => vis(e) && !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.placeholder && !e.title).map((e) => e.outerHTML.slice(0, 160));
  const vw = document.documentElement.clientWidth;
  const overflow = document.documentElement.scrollWidth - vw;
  const clippedBy = (e: Element) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(a).overflowX)) return true; return false; };
  const culprits = overflow > 2 ? Array.from(document.querySelectorAll('body *')).filter((e) => vis(e) && e.getBoundingClientRect().right > vw + 2 && !clippedBy(e)).slice(0, 4).map((e) => `<${e.tagName.toLowerCase()} data-el=${e.getAttribute('data-el') ?? '-'} class="${String(e.getAttribute('class') ?? '').slice(0, 80)}">`) : [];
  const main = document.querySelector('main') ?? document.body;
  const ids = Array.from(document.querySelectorAll('[id]')).map((e) => e.id);
  const duplicateIds = Array.from(new Set(ids.filter((v, i) => ids.indexOf(v) !== i))).slice(0, 5);
  return { els, brokenImages: brokenImages.slice(0, 8), brokenCount: brokenImages.length, emptySrc, unnamed: unnamed.slice(0, 5), unnamedCount: unnamed.length, unlabelled: unlabelled.slice(0, 5), unlabelledCount: unlabelled.length, overflow, culprits, textLength: (main as HTMLElement).innerText.trim().length, duplicateIds };
};

export const DESTRUCTIVE = /\b(delete|remove|cancel|sign ?out|log ?out|decline|reject|archive|revoke|void|discard|clear all|reset)\b/i;

/** Stamp every pressable thing outside forms with data-ex and describe it. */
export const CONTROLS = () => {
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  let i = 0;
  return Array.from(document.querySelectorAll<HTMLElement>('button, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], summary'))
    .filter((e) => vis(e) && !e.closest('form') && !e.hasAttribute('data-cc-action') && !e.closest('nextjs-portal'))
    .map((e) => {
      e.setAttribute('data-ex', String(i));
      const el = e.closest('[data-el]')?.getAttribute('data-el') ?? '';
      const label = (e.innerText || e.getAttribute('aria-label') || e.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      return {
        i: i++, el, label,
        part: e.getAttribute('data-part') ?? '',
        disabled: (e as HTMLButtonElement).disabled || e.getAttribute('aria-disabled') === 'true',
        selected: e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-pressed') === 'true' || e.getAttribute('aria-current') !== null || e.getAttribute('data-state') === 'active' || e.getAttribute('data-state') === 'on',
      };
    });
};

/** A fingerprint of what a person could notice changing. */
export const FINGERPRINT = () => {
  const attrs = Array.from(document.querySelectorAll('[aria-expanded],[aria-selected],[aria-pressed],[aria-checked],[data-state],[aria-current]'))
    .map((e) => ['aria-expanded', 'aria-selected', 'aria-pressed', 'aria-checked', 'data-state', 'aria-current'].map((a) => e.getAttribute(a) ?? '').join(',')).join(';');
  const styles = Array.from(document.querySelectorAll<HTMLElement>('[style]')).map((e) => e.getAttribute('style')).join(';');
  const values = Array.from(document.querySelectorAll<HTMLInputElement>('input,select,textarea')).map((e) => `${e.value}${e.checked}`).join(';');
  const scroll = `${window.scrollY}|${Array.from(document.querySelectorAll<HTMLElement>('*')).reduce((s, e) => s + e.scrollLeft, 0)}`;
  const focus = document.activeElement?.tagName ?? '';
  return `${location.href}|${document.documentElement.className}|${document.body.innerText}|${document.querySelectorAll('*').length}|${attrs}|${styles}|${values}|${scroll}|${focus}`;
};

export type Mode = 'valid' | 'invalid' | 'hostile';

/** Stamp the fields of form `index` and describe them. */
export const FIELDS = (index: number) => {
  const form = document.querySelectorAll('form')[index];
  if (!form) return [];
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  let i = 0;
  return Array.from(form.querySelectorAll<HTMLInputElement>('input:not([type=hidden]), textarea, select, [role="combobox"], [role="switch"], [role="checkbox"], [role="radiogroup"], [contenteditable="true"], canvas, [data-cc-input]'))
    .filter((e) => e.getAttribute('type') === 'file' || vis(e))
    .map((e) => {
      e.setAttribute('data-exf', String(i));
      const id = e.id;
      const label = ((id && document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent) || e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('name') || e.getAttribute('data-cc-input') || '').trim();
      return { i: i++, tag: e.tagName.toLowerCase(), type: (e.getAttribute('type') ?? '').toLowerCase(), role: e.getAttribute('role') ?? '', label: label.slice(0, 60), choice: e.hasAttribute('data-cc-input'), key: `${e.getAttribute('data-cc-input') ?? ''}`, editable: e.getAttribute('contenteditable') === 'true', disabled: !!(e as HTMLInputElement).disabled || !!(e as HTMLInputElement).readOnly };
    });
};

export function valueFor(type: string, label: string, mode: Mode): string {
  const l = label.toLowerCase();
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const end = /end|until|to\b|check.?out|return|due/.test(l);
  if (type === 'email' || /e-?mail/.test(l)) return mode === 'invalid' ? 'not-an-email' : `tester.${Date.now()}@example.com`;
  if (type === 'password' || /password/.test(l)) return mode === 'invalid' ? '1' : 'Testing-123!';
  if (type === 'number' || /price|amount|qty|quantity|count|guests|hours|total|fee|cost|rate|stock/.test(l)) return mode === 'invalid' ? '-999999999999' : '2';
  if (type === 'date') return mode === 'invalid' ? '1900-01-01' : day(end ? 12 : 9);
  if (type === 'datetime-local') return mode === 'invalid' ? '1900-01-01T00:00' : `${day(end ? 12 : 9)}T${end ? '15' : '11'}:00`;
  if (type === 'time') return end ? '15:00' : '11:00';
  if (type === 'url' || /website|url|link/.test(l)) return mode === 'invalid' ? 'javascript:alert(1)' : 'https://example.com';
  if (type === 'tel' || /phone|mobile/.test(l)) return mode === 'invalid' ? 'abc' : '07700900123';
  if (type === 'color') return '#336699';
  if (mode === 'invalid') return 'x'.repeat(5000);
  if (mode === 'hostile') return `<img src=x onerror="window.__xss=1"> Zoë 测试 🚀 O'Brien "quoted" ${'long'.repeat(30)}`;
  return `Test ${label || 'value'} ${Date.now() % 100000}`.slice(0, 40);
}

/** Visible words that tell a person something was refused. */
export const ERRORS_SHOWN = () => {
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const nodes = Array.from(document.querySelectorAll('[role="alert"], [aria-invalid="true"], .text-danger, .text-destructive, [data-sonner-toast][data-type="error"], [id$="-error"]')).filter(vis);
  const native = Array.from(document.querySelectorAll<HTMLInputElement>('input,textarea,select')).filter((e) => e.matches(':user-invalid')).length;
  return { count: nodes.length + native, text: nodes.map((n) => (n as HTMLElement).innerText).filter(Boolean).join(' | ').slice(0, 300) };
};
