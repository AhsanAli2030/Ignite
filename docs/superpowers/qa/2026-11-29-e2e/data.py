"""
Builds the end-to-end QA workbook (and data.json for the deck) from the campaign's files.

  <venv with openpyxl>/bin/python docs/superpowers/qa/2026-11-29-e2e/data.py

Reads studio-data/campaign/2026-11-29-e2e/: confirmed.jsonl, verified.jsonl, agent/*.jsonl, elements-ledger.json,
kit-act-gallery/, site-test/*/act/, apps/*.json, sites/*.json, test/<slug>/ex/ledger.jsonl.
Writes docs/superpowers/qa/2026-11-29-e2e/e2e-issues.xlsx and data.json.
"""
import collections, glob, json, os
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
C = os.path.join(ROOT, 'studio-data', 'campaign', '2026-11-29-e2e')
OUT = os.path.dirname(os.path.abspath(__file__))


def jl(path):
    if not os.path.exists(path):
        return []
    out = []
    for line in open(path):
        line = line.strip()
        if line:
            try:
                out.append(json.loads(line))
            except json.JSONDecodeError:
                pass
    return out


# a later line with the same id updates the earlier one (a status that changed, a verification added)
_by = {}
for p in jl(os.path.join(C, 'confirmed.jsonl')):
    _by[p['id']] = {**_by.get(p['id'], {}), **p}
confirmed = list(_by.values())
verified = {v['id']: v['how'] for v in jl(os.path.join(C, 'verified.jsonl'))}
for p in confirmed:
    if p['id'] in verified:
        p['status'] = 'fixed'
        p['verified'] = verified[p['id']]
    p.setdefault('verified', '')

# agent findings, per checked app/site
agent = {}
for f in sorted(glob.glob(os.path.join(C, 'agent', '*.jsonl'))):
    name = os.path.basename(f)[:-6]
    rows = jl(f)
    agent[name] = {'findings': [r for r in rows if not r.get('done') and not r.get('ok')], 'ok': [r for r in rows if r.get('ok')], 'done': next((r for r in rows if r.get('done')), {})}
triage = {}
tf = os.path.join(OUT, 'agent-triage.json')
if os.path.exists(tf):
    triage = json.load(open(tf))

elements = json.load(open(os.path.join(C, 'elements-ledger.json'))) if os.path.exists(os.path.join(C, 'elements-ledger.json')) else []
# what a person (or an agent in Chrome) confirmed where the automated pass could not (a popover, a mark-less effect, a tester error)
_ov = os.path.join(C, 'element-overrides.json')
overrides = json.load(open(_ov)) if os.path.exists(_ov) else {}
for e in elements:
    o = overrides.get(e['el'])
    if o:
        e['auto'] = e['status']
        e['status'] = o['status']
        e['findings'] = []
        e['reason'] = o['how']

# website kit: per piece and check, from the gallery run and every site run
kit = collections.defaultdict(lambda: {'pass': 0, 'fail': 0, 'untested': 0, 'where': set(), 'checks': set()})
for f in [os.path.join(C, 'kit-act-gallery', 'ledger.jsonl')] + glob.glob(os.path.join(C, 'site-test', '*', 'act', 'ledger.jsonl')):
    site = 'kit gallery' if 'kit-act-gallery' in f else f.split(os.sep)[-3]
    for r in jl(f):
        key = r.get('piece') or r['check']
        k = kit[key]
        k[r['status']] += 1
        k['where'].add(site)
        k['checks'].add(r['check'])

apps = []
for f in sorted(glob.glob(os.path.join(C, 'apps', 'a*.json'))):
    d = json.load(open(f))
    slug = d.get('slug')
    led = collections.Counter()
    for r in jl(os.path.join(C, 'test', slug or '-', 'ex', 'ledger.jsonl')):
        led[r['status']] += 1
    rating = (d.get('rating') or {}).get('overall') if isinstance(d.get('rating'), dict) else d.get('rating')
    apps.append({'case': d['id'], 'slug': slug, 'spec': (d.get('spec') or {}).get('status'), 'build': (d.get('build') or {}).get('status'), 'rating': rating, 'minutes': d.get('minutes'), 'usd': d.get('usd'), 'pass': led['pass'], 'fail': led['fail'], 'untested': led['untested'], 'agent': len(agent.get(slug, {}).get('findings', []))})

sites = []
for f in sorted(glob.glob(os.path.join(C, 'sites', 's*.json'))):
    d = json.load(open(f))
    slug = d.get('slug')
    led = collections.Counter()
    for r in jl(os.path.join(C, 'site-test', slug or '-', 'act', 'ledger.jsonl')):
        led[r['status']] += 1
    b = d.get('build') or {}
    rating = (d.get('rating') or {}).get('overall') if isinstance(d.get('rating'), dict) else d.get('rating')
    sites.append({'case': d['id'], 'slug': slug, 'plan': (d.get('plan') or {}).get('status'), 'build': b.get('status'), 'error': (b.get('error') or '')[:160], 'rating': rating, 'minutes': d.get('minutes'), 'usd': d.get('usd'), 'pass': led['pass'], 'fail': led['fail'], 'untested': led['untested']})

# ---------- workbook ----------
wb = Workbook()
HEAD = PatternFill('solid', fgColor='14213D')
SEV = {'critical': 'B3261E', 'major': 'C25E00', 'minor': '5F6B7A', 'cosmetic': '5F6B7A'}
ST = {'fixed': '1F6F54', 'fixed-pending-verify': 'C25E00', 'open': 'B3261E'}


def sheet(title, headers, rows, widths):
    ws = wb.create_sheet(title)
    ws.append(headers)
    for c in ws[1]:
        c.font = Font(bold=True, color='FFFFFF')
        c.fill = HEAD
        c.alignment = Alignment(vertical='top', wrap_text=True)
    for r in rows:
        ws.append(['' if v is None else (', '.join(sorted(v)) if isinstance(v, set) else v) for v in r])
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(vertical='top', wrap_text=True)
    ws.freeze_panes = 'A2'
    return ws


ws = wb.active
ws.title = 'Summary'
crit = sum(1 for p in confirmed if p['severity'] == 'critical')
fixed = sum(1 for p in confirmed if p['status'] == 'fixed')
pend = sum(1 for p in confirmed if p['status'] == 'fixed-pending-verify')
opn = sum(1 for p in confirmed if p['status'] == 'open')
el = collections.Counter(e['status'] for e in elements)
summary = [
    ['End-to-end QA of Studio-generated apps and websites', ''],
    ['Date', '29 November 2026'],
    ['Apps built through Studio', len(apps)],
    ['Websites built through Studio', len(sites)],
    ['Confirmed problems', len(confirmed)],
    ['  of which critical', crit],
    ['  fixed and verified', fixed],
    ['  fixed, verification pending', pend],
    ['  open', opn],
    ['App kit elements (123): pass / fail / untested', f"{el['pass']} / {el['fail']} / {el['untested']}"],
    ['Agent checks in Chrome (apps, gallery, sites)', ', '.join(f"{k}: {len(v['findings'])} findings" for k, v in agent.items())],
]
for r in summary:
    ws.append(r)
ws['A1'].font = Font(bold=True, size=14)
ws.column_dimensions['A'].width = 48
ws.column_dimensions['B'].width = 90

sheet('Problems', ['Id', 'Title', 'Area', 'Severity', 'Status', 'App / site', 'Where (code)', 'What went wrong', 'Steps', 'Cause', 'Fix', 'Verified by', 'Found by'],
      [[p['id'], p.get('title', ''), p['area'], p['severity'], p['status'], p.get('app'), p.get('where'), p['what'], p.get('steps'), p.get('cause'), p.get('fix'), p.get('verified'), p.get('found_by', 'automated tests + hand reproduction')] for p in confirmed],
      [7, 40, 16, 10, 16, 26, 34, 60, 40, 40, 50, 40, 18])
ws2 = wb['Problems']
for row in ws2.iter_rows(min_row=2):
    sev, st = row[3], row[4]
    sev.font = Font(bold=True, color=SEV.get(str(sev.value), '000000'))
    st.font = Font(bold=True, color=ST.get(str(st.value), '000000'))

rows = []
for name, a in agent.items():
    for f in a['findings']:
        key = f"{name}#{a['findings'].index(f)}"
        t = triage.get(key, {})
        rows.append([name, f.get('severity'), f.get('kind'), f.get('element') or f.get('piece') or '', f.get('where'), f.get('role') or f.get('size') or '', f.get('saw'), f.get('steps'), t.get('verdict', 'candidate'), t.get('note', '')])
sheet('Agent findings', ['Checked', 'Severity', 'Kind', 'Element', 'Where', 'Role / size', 'What the agent saw', 'Steps', 'Triage', 'Note'], rows, [18, 10, 14, 16, 30, 14, 70, 50, 16, 50])

sheet('App elements', ['Element', 'Module', 'Interactive', 'Status', 'Apps', 'Pages worked on', 'Runs', 'Writes', 'Read back ok', 'Read back wrong', 'Kept after reload', 'Reason / first finding'],
      [[e['el'], e['module'], 'yes' if e['interactive'] else '', e['status'], ', '.join(e['apps']), len(e['pages']), e['runs'], e['writes'], e['readOk'], e['readWrong'], e['kept'], e['findings'][0] if e['findings'] else e['reason']] for e in elements],
      [20, 14, 10, 10, 30, 10, 7, 7, 10, 10, 10, 80])

sheet('Website kit', ['Piece / check', 'Pass', 'Fail', 'Untested', 'Where checked', 'Checks'],
      [[k, v['pass'], v['fail'], v['untested'], v['where'], v['checks']] for k, v in sorted(kit.items())], [34, 8, 8, 10, 60, 40])

sheet('Apps', ['Case', 'Slug', 'Spec', 'Build', 'Rating /10', 'Minutes', 'Cost $', 'Checks passed', 'Checks failed (candidates)', 'Untested', 'Agent findings'],
      [[a['case'], a['slug'], a['spec'], a['build'], a['rating'], a['minutes'], a['usd'], a['pass'], a['fail'], a['untested'], a['agent']] for a in apps], [18, 26, 9, 9, 10, 9, 9, 12, 14, 10, 12])

sheet('Sites', ['Case', 'Slug', 'Plan', 'Build', 'Why it failed', 'Rating /10', 'Minutes', 'Cost $', 'Checks passed', 'Checks failed (candidates)', 'Untested'],
      [[s['case'], s['slug'], s['plan'], s['build'], s['error'], s['rating'], s['minutes'], s['usd'], s['pass'], s['fail'], s['untested']] for s in sites], [16, 28, 9, 9, 50, 10, 9, 9, 12, 14, 10])

wb.save(os.path.join(OUT, 'e2e-issues.xlsx'))
json.dump({'problems': confirmed, 'agent': {k: {'n': len(v['findings']), 'ok': len(v['ok']), 'sev': dict(collections.Counter(f.get('severity') for f in v['findings'])), 'covered': v['done'].get('covered', ''), 'not_covered': v['done'].get('not_covered', '')} for k, v in agent.items()},
           'elements': {'pass': el['pass'], 'fail': el['fail'], 'untested': el['untested'], 'rows': [{'el': e['el'], 'status': e['status'], 'reason': e['findings'][0] if e['findings'] else e['reason']} for e in elements]},
           'kit': {k: {'pass': v['pass'], 'fail': v['fail'], 'untested': v['untested']} for k, v in kit.items()},
           'apps': apps, 'sites': sites}, open(os.path.join(OUT, 'data.json'), 'w'), indent=1, default=list)
print(f"{len(confirmed)} problems ({fixed} fixed+verified, {pend} pending, {opn} open), {len(elements)} elements, {len(kit)} kit rows, {len(apps)} apps, {len(sites)} sites")
