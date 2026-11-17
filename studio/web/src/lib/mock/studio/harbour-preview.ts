/**
 * The running Harbour Clinics app in mock mode: a static page per route, in the app's own look (its plan's: HARBOUR_LOOK), with the
 * people and numbers of studio/design/screens/assets/live-app.js after its first four changes (the clinic in every
 * title, Paid today, Today first). The App view's device frame loads it; nothing here uses Kiln.
 */
const PAGES = [
  { id: 'today', name: 'Today', path: 'today', as: 'desk' }, { id: 'my-day', name: 'My day', path: 'my-day', as: 'physio' },
  { id: 'appointments', name: 'Appointments', path: 'appointments', as: 'desk' }, { id: 'patients', name: 'Patients', path: 'patients', as: 'desk' },
  { id: 'clinics', name: 'Clinics', path: 'clinics', as: 'manager' }, { id: 'invoices', name: 'Invoices', path: 'invoices', as: 'desk' },
  { id: 'book', name: 'Book online', path: 'book', as: 'public' }, { id: 'sign-in', name: 'Sign in', path: 'sign-in', as: 'public' },
] as const;
/** The pages a built Harbour has a picture of: every one but the gate. */
export const harbourPages = () => PAGES.filter((p) => p.id !== 'sign-in').map(({ id, name }) => ({ id, name }));
const ROLES = {
  desk: { me: 'PS', menu: ['today', 'appointments', 'patients', 'invoices'] },
  physio: { me: 'EH', menu: ['my-day', 'appointments', 'patients'] },
  manager: { me: 'AC', menu: ['clinics', 'appointments', 'invoices'] },
} as const;

const APPTS = [['09:00', 'LB', 'Lena Brandt', 'Dr Hale', 'Checked in'], ['09:30', 'MK', 'Mei Kobayashi', 'Dr Osei', 'Checked in'], ['10:00', 'JH', 'Jamie Hart', 'Dr Kaur', 'Checked in'],
  ['10:30', 'AY', 'Amina Yusuf', 'Dr Hale', 'Waiting'], ['10:45', 'OP', 'Owen Price', 'Dr Osei', 'Waiting'], ['11:15', 'TO', 'Tom Okafor', 'Dr Osei', 'Booked'],
  ['12:00', 'SN', 'Sara Nilsson', 'Dr Hale', 'Booked'], ['14:45', 'RP', 'Rafael Pires', 'Dr Kaur', 'Booked'], ['15:30', 'DW', 'Dev Walia', 'Dr Osei', 'Booked']];

const head = (title: string, sub: string, end = '') => `<div class="head"><div class="title"><b>${title}</b><span>${sub}</span></div>${end}</div>`;
const btn = (label: string, ghost = false) => `<span class="btn${ghost ? ' ghost' : ''}">${label}</span>`;
const stats = (xs: string[][]) => `<div class="stats">${xs.map((s) => `<span class="stat">${s[0]}<b>${s[1]}</b></span>`).join('')}</div>`;
const pill = (t: string, on = '') => `<span class="pill"${on ? ` ${on}` : ''}>${t}</span>`;
const who = (av: string, name: string, small = '') => `<span class="who">${av ? `<span class="av">${av}</span>` : ''}<span class="name">${name}${small ? `<small>${small}</small>` : ''}</span></span>`;
const side = (title: string, rows: string[][]) => `<section class="card"><h5>${title}</h5>${rows.map((r) => `<div class="row row3"><span class="av">${r[0]}</span><span class="name">${r[1]}</span><span class="sum">${r[2]}</span></div>`).join('')}</section>`;
const table = (cols: string[], headRow: string[], body: string[][]) => {
  const row = (cells: string[], cls = '') => `<div class="row row4${cls}">${cells.map((c, i) => `<span class="cell"${cols[i] ? ` ${cols[i]}` : ''}>${c}</span>`).join('')}</div>`;
  return `<section class="card">${row(headRow, ' hd')}${body.map((r) => row(r)).join('')}</section>`;
};
const at = ' · Harbour Quay';

const VIEWS: Record<string, () => string> = {
  today: () => {
    const rows = APPTS.map((a) => `<div class="row"><time>${a[0]}</time><span class="av">${a[1]}</span><span class="name">${a[2]}<small>with ${a[3]}</small></span>${pill(a[4], a[4] === 'Checked in' ? 'data-on' : a[4] === 'Waiting' ? 'data-warn' : '')}</div>`).join('');
    return head('Today at Harbour Quay', 'Tuesday 10 November', btn('Book appointment')) + stats([['Booked', '14'], ['Checked in', '3'], ['Waiting', '2'], ['Paid today', '£1,240']]) +
      `<div class="cols"><section class="card"><h5>Next up</h5>${rows}</section><div class="side">${side('Waiting room', [['AY', 'Amina Yusuf', '6 min'], ['OP', 'Owen Price', '2 min']])}${side('To pay', [['LB', 'Lena Brandt', '£45.00'], ['MK', 'Mei Kobayashi', '£60.00'], ['JH', 'Jamie Hart', '£45.00']])}</div></div>`;
  },
  appointments: () => {
    const week: [string, string[][], boolean?][] = [['Mon 9', [['09:00', 'Lena Brandt'], ['11:30', 'Tom Okafor'], ['15:00', 'Sara Nilsson']]], ['Tue 10', [['09:00', 'Lena Brandt'], ['10:30', 'Amina Yusuf'], ['11:15', 'Tom Okafor'], ['14:45', 'Rafael Pires']], true],
      ['Wed 11', [['08:30', 'Owen Price'], ['13:00', 'Mei Kobayashi']]], ['Thu 12', [['10:00', 'Jamie Hart'], ['12:30', 'Dev Walia'], ['16:15', 'Amina Yusuf']]], ['Fri 13', [['09:30', 'Rafael Pires'], ['14:00', 'Lena Brandt']]]];
    return head(`Appointments${at}`, 'Week of 9 November', btn('Book appointment', true)) + `<div class="week">${week.map((d) => `<div class="day"${d[2] ? ' data-today' : ''}><b>${d[0]}</b>${d[1].map((s) => `<span class="slot"><time>${s[0]}</time><span>${s[1]}</span></span>`).join('')}</div>`).join('')}</div>`;
  },
  patients: () => head(`Patients${at}`, '312 patients', btn('Add patient')) + '<div class="search">Search by name or phone</div>' +
    table(['', 'data-mid', 'data-lo', ''], ['Name', 'Phone', 'Last visit', 'Next'], [
      [who('LB', 'Lena Brandt'), '07700 900142', '3 Nov', 'Today 09:00'], [who('AY', 'Amina Yusuf'), '07700 900318', '27 Oct', 'Today 10:30'], [who('TO', 'Tom Okafor'), '07700 900527', '28 Oct', 'Today 11:15'],
      [who('SN', 'Sara Nilsson'), '07700 900885', '2 Nov', 'Today 12:00'], [who('RP', 'Rafael Pires'), '07700 900611', '6 Nov', 'Today 14:45'], [who('DW', 'Dev Walia'), '07700 900276', '30 Oct', 'Today 15:30'],
      [who('OP', 'Owen Price'), '07700 900903', '5 Nov', 'Wed 11 Nov'], [who('MK', 'Mei Kobayashi'), '07700 900734', '10 Nov', 'Thu 12 Nov']]),
  invoices: () => {
    const st = (s: string) => pill(s, s === 'Paid' ? 'data-on' : s === 'Overdue' ? 'data-warn' : '');
    return head(`Invoices${at}`, 'November', btn('New invoice', true)) + stats([['Paid', '£14,980'], ['Due', '£2,860'], ['Overdue', '£580']]) +
      table(['', 'data-lo', '', ''], ['Patient', 'Date', 'Amount', 'Status'], [
        [who('', 'Lena Brandt', 'INV-2041'), '10 Nov', '£45.00', st('Paid')], [who('', 'Mei Kobayashi', 'INV-2040'), '10 Nov', '£60.00', st('Due')], [who('', 'Jamie Hart', 'INV-2039'), '10 Nov', '£45.00', st('Due')],
        [who('', 'Rafael Pires', 'INV-2038'), '6 Nov', '£75.00', st('Paid')], [who('', 'Owen Price', 'INV-2037'), '5 Nov', '£45.00', st('Paid')], [who('', 'Sara Nilsson', 'INV-2035'), '2 Nov', '£45.00', st('Paid')],
        [who('', 'Tom Okafor', 'INV-2036'), '28 Oct', '£90.00', st('Overdue')]]);
  },
  clinics: () => head('Clinics', 'Six clinics across Edinburgh', btn('Add clinic', true)) +
    table(['', 'data-lo', 'data-mid', ''], ['Clinic', 'Address', 'Hours', 'Physios'], [
      [who('', 'Harbour Quay'), '12 Quay Street, Leith', '08:00–19:00', '6'], [who('', 'Stockbridge'), '4 Raeburn Place', '08:00–18:00', '4'], [who('', 'Portobello'), '221 Portobello High Street', '09:00–18:00', '3'],
      [who('', 'Morningside'), '310 Morningside Road', '08:00–19:00', '5'], [who('', 'Bruntsfield'), '88 Bruntsfield Place', '09:00–17:30', '3'], [who('', 'Musselburgh'), '15 High Street, Musselburgh', '09:00–17:00', '2']]),
  'my-day': () => {
    const mine = APPTS.filter((a) => a[3] === 'Dr Hale').concat([['13:30', 'GM', 'Grace Mensah', 'Dr Hale', 'Booked'], ['16:00', 'CB', 'Callum Byrne', 'Dr Hale', 'Booked']]);
    return head('My day', 'Dr Hale · Tuesday 10 November') + `<div class="cols"><section class="card"><h5>Patients<span>${mine.length} today</span></h5>${mine.map((a) => `<div class="row"><time>${a[0]}</time><span class="av">${a[1]}</span><span class="name">${a[2]}</span>${pill(a[4] === 'Checked in' ? 'Seen' : a[4], a[4] === 'Checked in' ? 'data-on' : a[4] === 'Waiting' ? 'data-warn' : '')}</div>`).join('')}</section><div class="side">${side('Notes to write', [['LB', 'Lena Brandt', 'Today']])}</div></div>`;
  },
  book: () => {
    const times = ['09:00', '09:30', '10:00', '11:15', '12:00', '13:30', '14:00', '15:45', '16:30', '17:15'];
    return '<div class="hero"><b>Book a physio appointment</b><span>Six clinics across Edinburgh</span></div>' +
      `<div class="chips">${['Harbour Quay', 'Stockbridge', 'Portobello', 'Morningside', 'Bruntsfield', 'Musselburgh'].map((c, i) => `<span class="chip"${i ? '' : ' data-on'}>${c}</span>`).join('')}</div>` +
      `<section class="card"><h5>Tuesday 10 November<span>Assessment · 60 min</span></h5><div class="times">${times.map((t, i) => `<span class="time"${i === 3 ? ' data-on' : i === 1 || i === 4 || i === 7 ? ' data-off' : ''}>${t}</span>`).join('')}</div></section>`;
  },
  'sign-in': () => `<div class="login"><b class="brand">Harbour Clinics</b><span class="mut">Sign in to your clinic</span><label class="field">Email<span>priya.shah@harbourclinics.co.uk</span></label><label class="field">Password<span>••••••••••</span></label>${btn('Sign in')}</div>`,
};

/** Harbour's own type (its plan's look): Fraunces for headings, Inter for the rest. */
const FONTS = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Inter:wght@400;500;600&display=swap';

const CSS = `
:root{--bg:#F6F8F7;--fg:#14211F;--pr:#1F7A6D;--prf:#fff;--card:#fff;--muted:#E1EFEB;--mfg:#5B6E6A;--border:#DCE5E2}
*{box-sizing:border-box}html,body{height:100%}body{margin:0;display:flex;flex-direction:column;background:var(--bg);color:var(--fg);font:400 14px/20px Inter,ui-sans-serif,system-ui,sans-serif}
a{color:inherit;text-decoration:none}
.nav{flex:none;display:flex;align-items:center;gap:24px;height:56px;padding:0 24px;background:var(--card);box-shadow:inset 0 -1px 0 var(--border)}
.brand{font:600 15px/20px Fraunces,ui-serif,Georgia,serif;color:var(--pr);white-space:nowrap}
.links{display:flex;gap:20px;min-width:0;overflow:hidden}.links a{color:var(--mfg);font-weight:500;white-space:nowrap;padding:18px 0}.links a[aria-current]{color:var(--fg);font-weight:600;box-shadow:inset 0 -2px 0 var(--pr)}
.me{display:grid;place-items:center;flex:none;width:32px;height:32px;margin-left:auto;border-radius:999px;background:var(--muted);color:var(--pr);font:600 12px/1 Inter,sans-serif}
main{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:20px;padding:24px}main.center{align-items:center;justify-content:center}
.head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px 16px}.title{display:flex;flex-direction:column;gap:4px;min-width:0}
.title b{font:600 24px/30px Fraunces,ui-serif,Georgia,serif;letter-spacing:-.015em}.title span{color:var(--mfg)}
.btn{display:inline-flex;align-items:center;justify-content:center;height:40px;padding:0 16px;border-radius:6px;background:var(--pr);color:var(--prf);font:600 14px/20px Inter,sans-serif;white-space:nowrap}
.btn.ghost{background:var(--card);color:var(--pr);box-shadow:inset 0 0 0 1px var(--border)}
.stats{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:12px}
.stat{display:flex;flex-direction:column;gap:4px;padding:12px 16px;border-radius:6px;background:var(--card);box-shadow:inset 0 0 0 1px var(--border);color:var(--mfg);font-size:13px;line-height:18px}
.stat b{font:600 24px/28px Inter,sans-serif;color:var(--fg)}.stat:first-child b{color:var(--pr)}
.cols{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:16px;align-items:start}.side{display:flex;flex-direction:column;gap:16px;min-width:0}
.card{border-radius:6px;background:var(--card);box-shadow:inset 0 0 0 1px var(--border);overflow:hidden}
.card>h5{display:flex;justify-content:space-between;gap:8px;margin:0;padding:12px 16px;font:600 14px/20px Inter,sans-serif;box-shadow:inset 0 -1px 0 var(--border)}.card>h5>span{color:var(--mfg);font-weight:400}
.row{display:grid;grid-template-columns:48px 32px minmax(0,1fr) auto;align-items:center;gap:12px;min-height:52px;padding:8px 16px}.row+.row{box-shadow:inset 0 1px 0 var(--border)}
.row3{grid-template-columns:32px minmax(0,1fr) auto}.row4{display:flex}.row4>*{flex:1 1 0;min-width:0}.row4>:first-child{flex-grow:1.6}.row4>:last-child{flex:0 0 112px;display:flex;justify-content:flex-end}
.hd{min-height:40px;color:var(--mfg);font-size:12px;background:color-mix(in srgb,var(--muted) 45%,transparent)}
time,.mut{color:var(--mfg)}.cell{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.who{display:flex;align-items:center;gap:12px;min-width:0}.name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}.name small{margin-left:8px;color:var(--mfg);font-size:13px;font-weight:400}
.av{display:grid;place-items:center;flex:none;width:32px;height:32px;border-radius:999px;background:var(--muted);color:var(--pr);font:600 11px/1 Inter,sans-serif}
.pill{justify-self:end;padding:2px 10px;border-radius:999px;background:var(--muted);color:var(--mfg);font-size:12px;line-height:18px;white-space:nowrap}.pill[data-on]{background:var(--pr);color:var(--prf)}.pill[data-warn]{background:#fbeee0;color:#9a4b0b}
.sum{justify-self:end;font-weight:500;white-space:nowrap}
.search{display:flex;align-items:center;height:40px;padding:0 12px;border-radius:6px;background:var(--card);box-shadow:inset 0 0 0 1px var(--border);color:var(--mfg)}
.week{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}.day{display:flex;flex-direction:column;gap:8px;min-width:0}.day>b{padding:0 2px;font:600 13px/18px Inter,sans-serif}.day[data-today]>b{color:var(--pr)}
.slot{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:6px;background:var(--card);box-shadow:inset 3px 0 0 var(--pr),inset 0 0 0 1px var(--border);min-width:0}.slot>time{font-size:12px;line-height:16px}
.slot>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;font-weight:500}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chip{padding:6px 12px;border-radius:999px;background:var(--card);box-shadow:inset 0 0 0 1px var(--border);font-size:13px;line-height:18px;white-space:nowrap}.chip[data-on]{background:var(--pr);color:var(--prf);box-shadow:none}
.times{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:8px;padding:16px}.time{display:grid;place-items:center;height:44px;border-radius:6px;box-shadow:inset 0 0 0 1px var(--border);font-weight:500}
.time[data-on]{background:var(--pr);color:var(--prf);box-shadow:none}.time[data-off]{color:color-mix(in srgb,var(--mfg) 55%,transparent);text-decoration:line-through}
.hero{display:flex;flex-direction:column;gap:8px;padding:24px;border-radius:6px;background:var(--pr);color:var(--prf)}.hero>b{font:600 26px/32px Fraunces,ui-serif,Georgia,serif;letter-spacing:-.015em}.hero>span{opacity:.82}
.login{display:flex;flex-direction:column;gap:16px;width:min(360px,100%);padding:32px;border-radius:8px;background:var(--card);box-shadow:inset 0 0 0 1px var(--border)}.login>.brand{font-size:20px;line-height:26px}.login>.mut{margin-top:-12px}
.field{display:flex;flex-direction:column;gap:6px;font-size:13px;line-height:18px;font-weight:500}.field>span{display:flex;align-items:center;height:44px;padding:0 12px;border-radius:6px;background:var(--bg);box-shadow:inset 0 0 0 1px var(--border);font-size:14px;font-weight:400}
@media(max-width:800px){.cols{grid-template-columns:minmax(0,1fr)}.row4>[data-lo]{display:none}}
@media(max-width:560px){.links{display:none}.nav{padding:0 16px}main{gap:16px;padding:16px}.title b{font-size:20px;line-height:26px}.stats{grid-auto-flow:row;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.name small{display:none}.row4>[data-mid]{display:none}.week{grid-template-columns:minmax(0,1fr)}.day:not([data-today]){display:none}}
`;

/**
 * The app's side of Studio's preview link (studio-bridge.tsx in a real app; workspace/bridge.ts is Studio's): it answers
 * Studio's hello with the page it is on (and says it once its page is read, before its faces have loaded), goes where it is
 * asked, and reloads when told.
 */
const bridge = (base: string) => `<script>(function(){var B=${JSON.stringify(base)};function at(){return (location.pathname.slice(B.length)||'/')+location.search}
function say(t){parent.postMessage({source:'studio-app',type:t,path:at()},'*')}
addEventListener('message',function(e){var m=e.data;if(!m||m.source!=='studio')return;if(m.type==='hello')say('ready');else if(m.type==='navigate')location.href=B+m.path;else if(m.type==='refresh')location.reload()});
addEventListener('DOMContentLoaded',function(){say('ready')})})()</script>`;

/** The page at `path` ('today', 'my-day', … or '' for the one every role lands on first, Today); null if there is none. */
export function harbourPreviewHtml(path: string, base: string): string | null {
  const p = PAGES.find((x) => x.path === (path || 'today'));
  if (!p) return null;
  const role = p.as === 'public' ? null : ROLES[p.as];
  const nav = role
    ? `<nav class="nav"><span class="brand">Harbour Clinics</span><span class="links">${role.menu.map((id) => { const x = PAGES.find((y) => y.id === id)!; return `<a href="${base}/${x.path}"${id === p.id ? ' aria-current="page"' : ''}>${x.name}</a>`; }).join('')}</span><span class="me">${role.me}</span></nav>`
    : p.id === 'book' ? '<nav class="nav"><span class="brand">Harbour Clinics</span></nav>' : '';
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${p.name} · Harbour Clinics</title>${bridge(base)}<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${FONTS}" media="print" onload="this.media='all'"><style>${CSS}</style></head><body>${nav}<main${p.id === 'sign-in' ? ' class="center"' : ''} aria-label="Harbour Clinics, the ${p.name} page">${VIEWS[p.id]()}</main></body></html>`;   // the faces load without holding the page (or its link to Studio) back
}

/**
 * A picture of the page at `path` (1280×800, an SVG of the page's own markup), before or after a change: before, its header has
 * no button yet (the change live.html makes). The App view's Compare lays one over the other.
 */
export function harbourShotSvg(path: string, when: 'before' | 'after'): string | null {
  const html = harbourPreviewHtml(path, '');
  if (!html) return null;
  let body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  if (when === 'before') body = body.replace(/(<div class="head"><div class="title">.*?<\/div>)<span class="btn[^"]*">[^<]*<\/span>/, '$1');
  body = body.replace(/ (data-[a-z-]+)(?=[ >])/g, ' $1=""');   // XHTML: every attribute has a value
  const css = CSS.replace('body{margin:0;', '.root{width:1280px;height:800px;margin:0;');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800"><foreignObject width="1280" height="800"><div xmlns="http://www.w3.org/1999/xhtml" class="root"><style>${css}</style>${body}</div></foreignObject></svg>`;
}
