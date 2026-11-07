/**
 * The prototype's stand-in for a generated site: renders a plan in its look as one HTML page per plan page, with
 * reveal and marquee motion, working forms (they land in the Inbox) and the Studio preview bridge. The real site
 * is the Next.js app the build writes into gen-sites/<slug>; this only lets the Preview be reviewed before it exists.
 */
import type { PlanSection, SiteForm, SiteLook, SitePlan } from 'studio-shared';

const FAMILY: Record<string, string> = {
  fraunces: 'Fraunces', manrope: 'Manrope', bricolage: 'Bricolage Grotesque', figtree: 'Figtree', cormorant: 'Cormorant Garamond', jost: 'Jost',
  newsreader: 'Newsreader', inter: 'Inter', playfair: 'Playfair Display', syne: 'Syne', gloock: 'Gloock', geist: 'Geist', lora: 'Lora', literata: 'Literata',
};
const fam = (k: string) => FAMILY[k] ?? k.replace(/^./, (c) => c.toUpperCase());
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function mediaUrl(ref: string, slug: string, w = 1600) {
  if (ref.startsWith('unsplash:')) return `https://images.unsplash.com/photo-${ref.slice(9)}?w=${w}&q=70&auto=format&fit=crop`;
  if (ref.startsWith('asset:')) return `/api/mock/studio/projects/${slug}/site/assets/${ref.slice(6)}`;
  return ref;
}

type Item = Record<string, string>;
const items = (s: PlanSection): Item[] => (Array.isArray(s.copy.items) ? s.copy.items : []).map((x) => (typeof x === 'string' ? { title: x } : x));
const text = (s: PlanSection, k: string) => (typeof s.copy[k] === 'string' ? (s.copy[k] as string) : '');

function section(s: PlanSection, ctx: { slug: string; base: string; forms: SiteForm[]; plan: SitePlan }): string {
  const img = (i: number, w?: number) => (s.media[i] ? mediaUrl(s.media[i], ctx.slug, w) : '');
  const motion = new Set(s.motion);
  const reveal = motion.has('reveal') || motion.has('stagger') || motion.has('image-reveal') ? ' data-reveal' : '';
  const heading = (cls = '') => (s.heading ? `<h2 class="h2 ${cls}${motion.has('split-text') ? ' split' : ''}">${esc(s.heading)}</h2>` : '');
  const ctaPage = ctx.plan.nav.cta?.page ? ctx.plan.pages.find((p) => p.key === ctx.plan.nav.cta!.page)?.path ?? '/' : '/';
  const cta = text(s, 'cta') ? `<a class="btn" href="${ctx.base}${ctaPage === '/' ? '' : ctaPage}">${esc(text(s, 'cta'))}</a>` : '';
  switch (s.kind) {
    case 'hero':
      return `<section class="hero"${reveal}>${img(0) ? `<div class="hero-media${motion.has('image-reveal') ? ' wipe' : ''}"><img src="${img(0, 2000)}" alt=""/></div>` : ''}<div class="hero-copy wrap">${text(s, 'eyebrow') ? `<p class="eyebrow">${esc(text(s, 'eyebrow'))}</p>` : ''}<h1 class="h1${motion.has('split-text') ? ' split' : ''}">${esc(s.heading)}</h1>${text(s, 'body') ? `<p class="lede">${esc(text(s, 'body'))}</p>` : ''}${cta}</div></section>`;
    case 'logos':
      return `<section class="band"><div class="marquee"><div class="track">${[...items(s), ...items(s)].map((i) => `<span>${esc(i.title)}</span><span class="dot">✦</span>`).join('')}</div></div></section>`;
    case 'stats':
      return `<section class="wrap pad"${reveal}>${heading()}<div class="stats">${items(s).map((i) => `<div><div class="stat">${esc(i.title)}</div><p class="muted">${esc(i.text)}</p></div>`).join('')}</div></section>`;
    case 'gallery':
      return `<section class="wrap pad"${reveal}>${heading()}${text(s, 'body') ? `<p class="lede muted">${esc(text(s, 'body'))}</p>` : ''}<div class="grid g3">${items(s).map((i, n) => `<figure class="card stagger" style="--i:${n}">${img(n, 900) ? `<div class="ph"><img src="${img(n, 900)}" alt=""/></div>` : ''}<figcaption><strong>${esc(i.title)}</strong><span class="muted">${esc(i.text)}</span></figcaption></figure>`).join('')}</div></section>`;
    case 'timeline':
      return `<section class="wrap pad"${reveal}>${heading()}<ol class="steps">${items(s).map((i, n) => `<li class="stagger" style="--i:${n}"><span class="num">${String(n + 1).padStart(2, '0')}</span><div><h3>${esc(i.title)}</h3><p class="muted">${esc(i.text)}</p></div></li>`).join('')}</ol></section>`;
    case 'testimonials':
      return `<section class="wrap pad"${reveal}>${heading()}${items(s).map((i) => `<blockquote class="quote">“${esc(i.text)}”<cite>— ${esc(i.title)}</cite></blockquote>`).join('')}</section>`;
    case 'faq':
      return `<section class="wrap pad narrow"${reveal}>${heading()}${items(s).map((i) => `<details><summary>${esc(i.title)}</summary><p class="muted">${esc(i.text)}</p></details>`).join('')}</section>`;
    case 'cta':
      return `<section class="ctaband"${reveal}><div class="wrap split2">${img(0, 1200) ? `<div class="ph tall"><img src="${img(0, 1200)}" alt=""/></div>` : ''}<div>${heading()}${text(s, 'body') ? `<p class="lede">${esc(text(s, 'body'))}</p>` : ''}${cta}</div></div></section>`;
    case 'contact': {
      const form = ctx.forms.find((f) => f.key === text(s, 'form'));
      return `<section class="wrap pad narrow"${reveal}>${heading()}${text(s, 'body') ? `<p class="lede muted">${esc(text(s, 'body'))}</p>` : ''}${form ? `<form class="form" data-form="${esc(form.key)}" data-success="${esc(form.success)}">${form.fields.map((f) => `<label><span>${esc(f.label)}${f.required ? ' *' : ''}</span>${f.type === 'longText' ? `<textarea name="${f.key}" rows="4"${f.required ? ' required' : ''}></textarea>` : f.type === 'select' ? `<select name="${f.key}"${f.required ? ' required' : ''}><option value="">Choose…</option>${(f.options ?? []).map((o) => `<option>${esc(o)}</option>`).join('')}</select>` : `<input name="${f.key}" type="${f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text'}"${f.required ? ' required' : ''}/>`}</label>`).join('')}<input class="hp" name="company_website" tabindex="-1" autocomplete="off"/><button class="btn" type="submit">Send</button></form>` : ''}</section>`;
    }
    case 'map':
      return `<section class="wrap pad"${reveal}>${heading()}<div class="mapbox"><span class="pin">●</span><p>${esc(text(s, 'body'))}</p></div></section>`;
    case 'team':
      return `<section class="wrap pad"${reveal}>${heading()}<div class="grid g3">${items(s).map((i, n) => `<div class="person stagger" style="--i:${n}"><div class="avatar">${esc(i.title.split(' ').map((w) => w[0]).join('').slice(0, 2))}</div><strong>${esc(i.title)}</strong><span class="muted">${esc(i.text)}</span></div>`).join('')}</div></section>`;
    default: {
      const list = items(s);
      return `<section class="wrap pad ${img(0) ? 'split2' : ''}"${reveal}><div>${heading()}${text(s, 'body') ? `<p class="lede">${esc(text(s, 'body'))}</p>` : ''}${list.length ? `<div class="grid g3 cards">${list.map((i, n) => `<div class="card pad-s stagger${motion.has('tilt') ? ' tilt' : ''}" style="--i:${n}"><h3>${esc(i.title)}</h3><p class="muted">${esc(i.text)}</p>${i.price ? `<p class="price">${esc(i.price)}</p>` : ''}</div>`).join('')}</div>` : ''}${cta}</div>${img(0) ? `<div class="ph tall${motion.has('parallax') ? ' parallax' : ''}"><img src="${img(0, 1200)}" alt=""/></div>` : ''}</section>`;
    }
  }
}

export function renderSitePage(o: { slug: string; name: string; plan: SitePlan; look: SiteLook; path: string; logoUrl?: string | null; dark?: boolean }): string | null {
  const page = o.plan.pages.find((p) => p.path === o.path);
  if (!page) return null;
  const base = `/api/mock/studio/site-preview/${o.slug}`;
  const p = o.dark && o.look.palette.dark ? o.look.palette.dark : o.look.palette.light;
  const r = o.look.shape.radius;
  const btnR = o.look.shape.buttons === 'pill' ? 999 : o.look.shape.buttons === 'square' ? 0 : Math.max(6, r);
  const href = (key?: string, h?: string) => (h ? h : `${base}${(o.plan.pages.find((x) => x.key === key)?.path ?? '/') === '/' ? '' : o.plan.pages.find((x) => x.key === key)!.path}`);
  const scale = o.look.type.scale === 'display' ? 'clamp(2.8rem,7vw,6.2rem)' : o.look.type.scale === 'calm' ? 'clamp(2.2rem,4.5vw,3.6rem)' : 'clamp(2.6rem,6vw,5rem)';
  const body = page.sections.map((s) => section(s, { slug: o.slug, base, forms: o.plan.forms, plan: o.plan })).join('\n');
  const logo = o.look.logo.mode === 'image' && o.logoUrl ? `<img class="logo" src="${o.logoUrl}" alt="${esc(o.name)}"/>` : `<span class="wordmark">${esc(o.name)}</span>`;
  // The fonts load after the first paint: a render-blocking link keeps the page blank until the request answers or gives up.
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${esc(page.seo.title || `${page.title} — ${o.name}`)}</title><meta name="description" content="${esc(page.seo.description)}"/>
<link rel="preconnect" href="https://fonts.googleapis.com"/><link href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam(o.look.type.heading))}:wght@400;500;600;700&family=${encodeURIComponent(fam(o.look.type.body))}:wght@400;500;600&display=swap" rel="stylesheet" media="print" onload="this.media='all'"/>
<style>
:root{--canvas:${p.canvas};--surface:${p.surface};--ink:${p.ink};--muted:${p.muted};--accent:${p.accent};--accent-ink:${p.accentInk};--rule:${p.rule};--r:${r}px;--br:${btnR}px}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--canvas);color:var(--ink);font:400 17px/1.6 '${fam(o.look.type.body)}',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
img{display:block;max-width:100%}a{color:inherit}.wrap{max-width:1200px;margin:0 auto;padding:0 28px}.pad{padding:96px 28px}.narrow{max-width:760px}.muted{color:var(--muted)}
.h1,.h2,h3,.wordmark,.stat{font-family:'${fam(o.look.type.heading)}',Georgia,serif;font-weight:500;letter-spacing:-.01em}.h1{font-size:${scale};line-height:1.02;margin:.2em 0}.h2{font-size:clamp(2rem,3.6vw,3rem);line-height:1.08;margin:0 0 .6em}h3{font-size:1.35rem;margin:.2em 0}
.eyebrow{text-transform:uppercase;letter-spacing:.16em;font-size:.75rem;color:var(--muted)}.lede{font-size:1.2rem;max-width:56ch}
header{position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--canvas) 86%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--rule)}
header .wrap{display:flex;align-items:center;justify-content:space-between;height:72px}.wordmark{font-size:1.45rem;text-decoration:none}.logo{height:30px;width:auto}
nav{display:flex;gap:28px;align-items:center}nav a{text-decoration:none;font-size:.95rem}nav a.on{color:var(--accent)}.btn{display:inline-block;background:var(--accent);color:var(--accent-ink);padding:.8em 1.4em;border-radius:var(--br);text-decoration:none;border:0;font:inherit;font-weight:600;cursor:pointer;transition:transform .2s}.btn:hover{transform:translateY(-2px)}
.menu{display:none;background:none;border:1px solid var(--rule);border-radius:var(--br);padding:.4em .8em;font:inherit;color:inherit}
@media (max-width:760px){nav .links{display:none}.menu{display:inline-block}.pad{padding:64px 20px}.g3{grid-template-columns:1fr!important}.split2{grid-template-columns:1fr!important}.stats{grid-template-columns:1fr 1fr!important}}
.hero{position:relative;min-height:86vh;display:flex;align-items:flex-end;overflow:hidden}.hero-media{position:absolute;inset:0}.hero-media img{width:100%;height:100%;object-fit:cover}.hero-media:after{content:"";position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.55),rgba(0,0,0,.05) 60%)}
.hero-copy{position:relative;padding-bottom:72px;color:#fff;width:100%}.hero-copy .eyebrow{color:rgba(255,255,255,.8)}.hero:not(:has(.hero-media)) .hero-copy{color:var(--ink)}
.grid{display:grid;gap:28px}.g3{grid-template-columns:repeat(3,1fr)}.card{background:var(--surface);border:1px solid var(--rule);border-radius:var(--r);overflow:hidden;margin:0}.card figcaption{padding:16px 18px;display:flex;flex-direction:column;gap:2px}.pad-s{padding:24px}
.ph{overflow:hidden;border-radius:var(--r);aspect-ratio:4/3}.ph img{width:100%;height:100%;object-fit:cover;transition:transform 1.2s}.card:hover .ph img{transform:scale(1.04)}.tall{aspect-ratio:4/5}
.split2{display:grid;grid-template-columns:1.1fr .9fr;gap:56px;align-items:center}.price{font-weight:600;color:var(--accent)}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:28px;border-top:1px solid var(--rule);padding-top:28px}.stat{font-size:clamp(2.6rem,5vw,4rem);color:var(--accent)}
.steps{list-style:none;padding:0;margin:0;display:grid;gap:0}.steps li{display:grid;grid-template-columns:80px 1fr;gap:20px;padding:28px 0;border-top:1px solid var(--rule)}.num{font-family:'${fam(o.look.type.heading)}';font-size:2rem;color:var(--accent)}
.quote{font-family:'${fam(o.look.type.heading)}';font-size:clamp(1.6rem,3vw,2.4rem);line-height:1.25;margin:0 0 28px}.quote cite{display:block;font:500 1rem '${fam(o.look.type.body)}';color:var(--muted);margin-top:14px;font-style:normal}
details{border-top:1px solid var(--rule);padding:18px 0}summary{cursor:pointer;font-weight:600}
.ctaband{background:var(--surface);border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);padding:96px 0}
.band{border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);overflow:hidden;padding:22px 0}.marquee{overflow:hidden}.track{display:flex;gap:36px;width:max-content;animation:mq 26s linear infinite;font-family:'${fam(o.look.type.heading)}';font-size:2rem}.dot{color:var(--accent)}@keyframes mq{to{transform:translateX(-50%)}}
.form{display:grid;gap:16px;margin-top:24px}.form label{display:grid;gap:6px;font-size:.9rem}.form input,.form textarea,.form select{font:inherit;padding:.75em .9em;border:1px solid var(--rule);border-radius:calc(var(--r)/2 + 2px);background:var(--surface);color:var(--ink)}.form input:focus,.form textarea:focus,.form select:focus{outline:2px solid var(--accent);outline-offset:1px}.hp{position:absolute;left:-9999px}
.sent{padding:28px;border:1px solid var(--rule);border-radius:var(--r);background:var(--surface)}
.mapbox{height:280px;border-radius:var(--r);border:1px solid var(--rule);background:repeating-linear-gradient(45deg,var(--surface),var(--surface) 12px,var(--canvas) 12px,var(--canvas) 24px);display:grid;place-items:center;text-align:center}.pin{color:var(--accent);font-size:1.6rem}
.person{display:flex;flex-direction:column;gap:4px}.avatar{width:84px;height:84px;border-radius:50%;background:var(--accent);color:var(--accent-ink);display:grid;place-items:center;font-family:'${fam(o.look.type.heading)}';font-size:1.6rem;margin-bottom:10px}
.tilt{transition:transform .35s}.tilt:hover{transform:perspective(700px) rotateX(4deg) rotateY(-5deg) translateY(-4px)}
footer{border-top:1px solid var(--rule);padding:56px 0;margin-top:40px}footer .cols{display:flex;gap:64px;flex-wrap:wrap}footer h4{margin:0 0 10px;font-size:.8rem;text-transform:uppercase;letter-spacing:.14em;color:var(--muted)}footer a{display:block;text-decoration:none;margin:4px 0}
[data-reveal]{opacity:0;transform:translateY(28px);transition:opacity .9s ease,transform .9s cubic-bezier(.2,.7,.2,1)}[data-reveal].in{opacity:1;transform:none}
[data-reveal] .stagger{opacity:0;transform:translateY(18px);transition:all .7s cubic-bezier(.2,.7,.2,1);transition-delay:calc(var(--i)*90ms)}[data-reveal].in .stagger{opacity:1;transform:none}
.wipe img{clip-path:inset(0 0 100% 0);animation:wipe 1.6s cubic-bezier(.7,0,.2,1) .1s forwards}@keyframes wipe{to{clip-path:inset(0)}}
.split .w{display:inline-block;opacity:0;transform:translateY(.4em);animation:up .8s cubic-bezier(.2,.7,.2,1) forwards;animation-delay:calc(var(--w)*70ms + .2s)}@keyframes up{to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}[data-reveal],[data-reveal] .stagger,.split .w{opacity:1!important;transform:none!important}.wipe img{clip-path:none}}
</style></head><body>
<header><div class="wrap">${`<a href="${base}" aria-label="${esc(o.name)} home">${logo}</a>`}<nav><span class="links" style="display:flex;gap:28px">${o.plan.nav.links.map((l) => `<a href="${href(l.page, l.href)}"${o.plan.pages.find((x) => x.key === l.page)?.path === o.path ? ' class="on"' : ''}>${esc(l.label)}</a>`).join('')}</span>${o.plan.nav.cta ? `<a class="btn" href="${href(o.plan.nav.cta.page, o.plan.nav.cta.href)}">${esc(o.plan.nav.cta.label)}</a>` : ''}<button class="menu" aria-label="Menu">Menu</button></nav></div></header>
<main>${body}</main>
<footer><div class="wrap"><div class="cols">${o.plan.footer.columns.map((c) => `<div><h4>${esc(c.title)}</h4>${c.links.map((l) => `<a href="${href(l.page, l.href)}">${esc(l.label)}</a>`).join('')}</div>`).join('')}</div><p class="muted" style="margin-top:40px;font-size:.85rem">${esc(o.plan.footer.note)}</p></div></footer>
<script>
(function(){var BASE=${JSON.stringify(base)};
document.querySelectorAll('.split').forEach(function(h){var n=0;h.innerHTML=h.textContent.split(' ').map(function(w){return '<span class="w" style="--w:'+(n++)+'">'+w+'</span>'}).join(' ')});
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{threshold:.12});document.querySelectorAll('[data-reveal]').forEach(function(el){io.observe(el)});
document.querySelectorAll('form[data-form]').forEach(function(f){f.addEventListener('submit',function(ev){ev.preventDefault();var d={};new FormData(f).forEach(function(v,k){d[k]=String(v)});var b=f.querySelector('button');b.disabled=true;b.textContent='Sending…';fetch(BASE+'/__forms/'+f.dataset.form,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d)}).then(function(r){if(!r.ok)throw 0;f.outerHTML='<div class="sent"><strong>Sent.</strong><p class="muted">'+f.dataset.success+'</p></div>'}).catch(function(){b.disabled=false;b.textContent='Try again'})})});
var path=function(){var p=location.pathname.slice(BASE.length)||'/';return p+location.search};var parent=null;
function tell(t){if(window.parent!==window)window.parent.postMessage({source:'studio-app',type:t,path:path()},parent||'*')}
window.addEventListener('message',function(e){var m=e.data||{};if(m.source!=='studio')return;if(m.type==='hello'){parent=e.origin;tell('ready')}else if(m.type==='navigate'&&typeof m.path==='string'&&m.path.charAt(0)==='/'){var to=BASE+(m.path==='/'?'':m.path);if(location.pathname+location.search!==to)location.href=to}else if(m.type==='refresh'){location.reload()}});
tell('ready');})();
</script></body></html>`;
}

/** A drawn picture of a page for the Build page's tiles and the project thumbnail (the real build takes screenshots). */
export function sketchSvg(o: { name: string; plan: SitePlan; look: SiteLook; path: string; mobile: boolean; heroUrl?: string }): string {
  const page = o.plan.pages.find((p) => p.path === o.path) ?? o.plan.pages[0];
  const p = o.look.palette.light;
  const w = o.mobile ? 390 : 1280;
  const hero = page.sections[0];
  const h = o.mobile ? 844 : 800;
  const title = esc(hero?.heading ?? page.title);
  const blocks = page.sections.slice(1, 4).map((s, i) => {
    const y = (o.mobile ? 470 : 520) + i * (o.mobile ? 120 : 92);
    return `<rect x="${o.mobile ? 20 : 80}" y="${y}" width="${o.mobile ? 180 : 360}" height="14" rx="3" fill="${p.ink}" opacity=".8"/><rect x="${o.mobile ? 20 : 80}" y="${y + 26}" width="${o.mobile ? 340 : 760}" height="8" rx="3" fill="${p.muted}" opacity=".45"/><rect x="${o.mobile ? 20 : 80}" y="${y + 42}" width="${o.mobile ? 260 : 620}" height="8" rx="3" fill="${p.muted}" opacity=".3"/>`;
  }).join('');
  const heroH = o.mobile ? 420 : 480;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<rect width="${w}" height="${h}" fill="${p.canvas}"/>
${o.heroUrl ? `<rect x="0" y="64" width="${w}" height="${heroH}" fill="${p.ink}" opacity=".82"/><circle cx="${w * 0.72}" cy="${64 + heroH * 0.38}" r="${heroH * 0.34}" fill="${p.accent}" opacity=".35"/><rect x="${w * 0.08}" y="${64 + heroH * 0.18}" width="${w * 0.4}" height="${heroH * 0.3}" fill="${p.canvas}" opacity=".08"/>` : `<rect x="0" y="64" width="${w}" height="${heroH}" fill="${p.surface}"/>`}
<rect width="${w}" height="64" fill="${p.canvas}"/><text x="${o.mobile ? 20 : 80}" y="40" font-family="Georgia,serif" font-size="22" fill="${p.ink}">${esc(o.name)}</text>
${o.mobile ? `<rect x="${w - 70}" y="20" width="50" height="24" rx="12" fill="none" stroke="${p.rule}"/>` : `<rect x="${w - 230}" y="18" width="150" height="30" rx="${o.look.shape.buttons === 'pill' ? 15 : 4}" fill="${p.accent}"/>`}
<text x="${o.mobile ? 20 : 80}" y="${64 + heroH - (o.mobile ? 60 : 70)}" font-family="Georgia,serif" font-size="${o.mobile ? 34 : 58}" fill="${o.heroUrl ? p.canvas : p.ink}">${title.length > (o.mobile ? 22 : 34) ? `${title.slice(0, o.mobile ? 22 : 34)}…` : title}</text>
${blocks}
</svg>`;
}
