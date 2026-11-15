import json, os, shutil, subprocess, sys
ROOT = '/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter'
OUT = sys.argv[1]
BASE = f'{ROOT}/specs/booking'
def load(d): return json.load(open(f'{d}/booking.manifest.json'))
def save(d, m): json.dump(m, open(f'{d}/booking.manifest.json', 'w'), indent=1)
def ent(m, name): return next(e for e in m['backend']['entities'] if e['model'] == name)
def wf(d, name, obj): json.dump(obj, open(f'{d}/workflows/{name}.workflow.json', 'w'))
def appt_wf(d): return json.load(open(f'{d}/workflows/appointment.workflow.json'))
def view_page(m, node): m['frontend']['pages'].append({"id": "probe", "surface": "me", "path": "/me/probe", "title": "Probe", "view": [node]})

def clinic(m):
    m['backend']['entities'].insert(0, {"model": "Clinic", "label": ["name"], "fields": {"name": "string"}, "api": {"list": "@STAFF", "detail": "@STAFF"}})
    ent(m, 'Patient')['fields']['clinic'] = {"relation": "Clinic", "onDelete": "Cascade", "inverse": "patients", "optional": True}

P = {}
def probe(name):
    def deco(f): P[name] = f; return f
    return deco

@probe('control: unchanged booking spec')
def _(d, m): pass
@probe('field type json')
def _(d, m): ent(m, 'Appointment')['fields']['meta'] = 'json?'
@probe('field type decimal')
def _(d, m): ent(m, 'Appointment')['fields']['weightKg'] = 'decimal?'
@probe('field type string[] (tags)')
def _(d, m): ent(m, 'Appointment')['fields']['tags'] = 'string[]?'
@probe('field type markdown / rich text')
def _(d, m): ent(m, 'Appointment')['fields']['notes'] = 'markdown?'
@probe('field type file')
def _(d, m): ent(m, 'Appointment')['fields']['scan'] = 'file?'
@probe('control: attachments on an entity')
def _(d, m): ent(m, 'Appointment')['attachments'] = {"kinds": ["image", "pdf"]}
@probe('many-to-many relation')
def _(d, m): clinic(m); ent(m, 'Appointment')['fields']['clinics'] = {"relation": "Clinic", "many": True}
@probe('two-hop expression in a notification')
def _(d, m):
    clinic(m); w = appt_wf(d); w['transitions'][0]['effects'][1]['notify']['title'] = 'Confirmed at {$row.patient.clinic.name}'; wf(d, 'appointment', w)
@probe('tenant scope: staff role limited to its clinic (two hops)')
def _(d, m):
    clinic(m); m['backend']['entities'].insert(1, {"model": "Receptionist", "label": ["name"], "fields": {"user": {"relation": "User", "onDelete": "Cascade", "unique": True}, "name": "string", "clinic": {"relation": "Clinic", "onDelete": "Cascade"}}})
    m['backend']['scopes'].append({"role": "RECEPTION", "principal": "Receptionist", "userField": "user", "entities": [{"entity": "Appointment", "via": "patient.clinic", "through": "clinic"}]})
@probe('anonymous public create (contact form)')
def _(d, m):
    m['backend']['entities'].append({"model": "Enquiry", "label": ["name"], "fields": {"name": "string", "email": "string", "message": "text"}, "api": {"list": "@STAFF", "create": "public"}})
@probe('cron / scheduled job')
def _(d, m): wf(d, 'digest', {"kind": "schedule", "name": "dailyDigest", "cron": "0 9 * * *", "steps": [{"notify": {"to": "@STAFF", "title": "Daily digest"}}]})
@probe('notify by email')
def _(d, m):
    w = appt_wf(d); w['transitions'][0]['effects'][1]['notify']['channel'] = 'email'; wf(d, 'appointment', w)
@probe('outside API call in a code module (fetch)')
def _(d, m):
    os.makedirs(f'{d}/code/api', exist_ok=True)
    open(f'{d}/code/api/weather.ts', 'w').write('export async function forecast(city: string): Promise<string> {\n  const r = await fetch(`https://wttr.in/${city}?format=3`);\n  return r.text();\n}\n')
    wf(d, 'helpers', {"kind": "code", "name": "helpers", "functions": [{"name": "forecast", "file": "weather", "args": ["string"], "returns": "string", "why": "needs the weather service"}]})
@probe('control: pure code module (no network)')
def _(d, m):
    os.makedirs(f'{d}/code/api', exist_ok=True)
    open(f'{d}/code/api/math.ts', 'w').write('export function double(n: number): number {\n  return n * 2;\n}\n')
    wf(d, 'helpers', {"kind": "code", "name": "helpers", "functions": [{"name": "double", "file": "math", "args": ["int"], "returns": "int", "why": "probe"}]})
@probe('inbound webhook endpoint')
def _(d, m): m['backend']['webhooks'] = [{"path": "/hooks/stripe", "procedure": "onPayment"}]
@probe('soft delete')
def _(d, m): ent(m, 'Appointment')['softDelete'] = True
@probe('CSV export on a list')
def _(d, m): view_page(m, {"el": "dataTable", "entity": "Appointment", "export": "csv"})
@probe('sign in with Google (OAuth)')
def _(d, m): m['frontend']['auth']['providers'] = ['google']
@probe('password reset page')
def _(d, m): m['frontend']['pages'].append({"id": "forgot", "surface": "site", "path": "/forgot", "title": "Forgot", "content": [{"type": "authForm", "mode": "forgotPassword"}]})
for el, extra in [('video', {"src": "https://example.com/a.mp4"}), ('richTextEditor', {}), ('qrCode', {"value": "x"}), ('spreadsheet', {"entity": "Appointment"}),
                  ('signature', {}), ('pdfViewer', {"src": "x.pdf"}), ('whiteboard', {}), ('codeEditor', {}), ('feed', {"entity": "Appointment"}), ('quiz', {})]:
    def mk(el=el, extra=extra):
        def f(d, m): view_page(m, {"el": el, **extra})
        return f
    P[f'kit element {el}'] = mk()
@probe('control: kit element chart in a view')
def _(d, m): view_page(m, {"el": "calendar"})

results = []
for i, (name, f) in enumerate(P.items()):
    d = f'{OUT}/p{i:02d}'
    if os.path.exists(d): shutil.rmtree(d)
    shutil.copytree(BASE, d)
    m = load(d); f(d, m); save(d, m)
    r = subprocess.run(['bun', 'tools/modctl/src/cli.ts', 'app:check', 'booking', f'--spec={d}'], cwd=ROOT, capture_output=True, text=True)
    out = (r.stdout + r.stderr).strip().splitlines()
    errs = [l for l in out if 'error' in l.lower() or '✗' in l][:3]
    results.append({"probe": name, "exit": r.returncode, "errors": errs, "tail": out[-3:]})
    print(f"{'PASS' if r.returncode == 0 else 'REFUSED'}  {name}\n    " + ('\n    '.join((errs or out[-2:])[:3])[:600]))
json.dump(results, open(f'{OUT}/results.json', 'w'), indent=1)
