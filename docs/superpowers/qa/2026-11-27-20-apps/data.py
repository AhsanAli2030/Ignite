import json,glob,os,collections,re
from openpyxl import Workbook
from openpyxl.styles import Font,PatternFill,Alignment
from openpyxl.worksheet.table import Table,TableStyleInfo
ROOT='/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/.claude/worktrees/app-error-fixes'
CAMP=ROOT+'/studio-data/campaign/2026-11-27-20apps'; OUT=ROOT+'/docs/superpowers/qa/2026-11-27-20-apps'
S=os.path.dirname(os.path.abspath(__file__))
import sys; sys.path.insert(0,S); from status import STATUS,LABEL
from after2 import APPS2,NEW,CHECKED_NOT_A_BUG
APPS=[('c01','bookingapp','Salon booking'),('c02','pulseforge','Fitness studio'),('c03','cottageescapes','Holiday stays'),('c04','heirloomrevival','Furniture shop'),('c05','agencyboard','Agency projects'),('c06','calmdesk','Helpdesk'),('c07','jobapp','Plumbing jobs'),('c08','binscanstock','Warehouse stock'),('c09','brightbyteacademy','Coding school'),('c10','gigwave','Event ticketing')]
GROUP={('agencyboard',0):'enum-blank-500',('pulseforge',0):'enum-blank-500',('bookingapp',8):'wrong-password-silent',('bookingapp',14):'wrong-password-silent',
('jobapp',0):'chained-computed',('jobapp',5):'chained-computed',('cottageescapes',2):'chained-computed',
('cottageescapes',1):'owner-edits-after-lock',('bookingapp',2):'owner-edits-after-lock',('heirloomrevival',3):'owner-edits-after-lock',
('gigwave',8):'card-not-checked',('heirloomrevival',1):'card-not-checked',
('bookingapp',9):'unstyled-submit-button',('bookingapp',19):'unstyled-submit-button',
('calmdesk',9):'seed-nonsense',('brightbyteacademy',14):'seed-nonsense',('heirloomrevival',7):'seed-nonsense',('jobapp',8):'seed-nonsense',
('jobapp',4):'seed-contradicts-rules',('jobapp',7):'seed-contradicts-rules',('cottageescapes',6):'seed-contradicts-rules',
('bookingapp',5):'direct-create-bypass',('cottageescapes',4):'direct-create-bypass',('jobapp',3):'direct-create-bypass',('heirloomrevival',2):'direct-create-bypass',('gigwave',5):'direct-create-bypass',('gigwave',6):'direct-create-bypass',
('bookingapp',0):'missing-record-scope',('bookingapp',7):'missing-record-scope',('cottageescapes',3):'missing-record-scope',('jobapp',2):'missing-record-scope',
('jobapp',1):'money-units',('heirloomrevival',4):'money-units',
('bookingapp',15):'staff-cannot-add-person',('calmdesk',3):'staff-cannot-add-person',
('cottageescapes',0):'server-fields-typable',('calmdesk',5):'server-fields-typable'}
TITLE={'starter-admin':'Hidden starter admin account with a public password is seeded into the app','people-390-overflow':'People page scrolls sideways on phones','wrong-password-silent':'Wrong password shows no message','owner-edits-after-lock':'Users can change or delete records that should be locked','direct-create-bypass':'The API lets users create records that only a workflow step should create','missing-record-scope':'Users can see or change other people\'s records','enum-blank-500':'Choosing the blank "—" dropdown option causes a server error (500)','seed-nonsense':'Demo text is unrelated or repeated filler','seed-contradicts-rules':'Demo data contradicts the app\'s own rules','chained-computed':'Totals that depend on other totals are saved as 0 or left stale','chat-staff-missing':'Staff cannot open record chats','card-not-checked':'Any text is accepted as card details','money-units':'Fixed prices are 100x too small (pounds stored as pence)','staff-cannot-add-person':'Staff cannot add a person: the required "User" list is empty','server-fields-typable':'Users can type values the server should set (price, author)','seeded-file-blocks-save':'Saving an unchanged demo record fails ("upload the file first")','requested-element-missing':'Requested screen features were not built','unstyled-submit-button':'Main submit buttons are drawn as plain text','formbuilder-field-crash':'Form builder pages crash when opened','table-pinned-edit-column':'Table hides a column behind the editable first column','raw-template-title':'Raw template code shown in breadcrumbs','raw-record-dump':'Ticket page shows the raw database record'}
SHORT={'A client can cancel 3 hours':"Cancelling is allowed inside the 24-hour limit",
"'Repeat every 3 weeks'":"\"Repeat every 3 weeks\" books only once",
'9999 of a product':"Cart accepts more items than are in stock",
'A booking with check-out':"Bookings in the past, ending before they start, are accepted",
'A new appointment has price':"New appointments are saved with no price",
'A student can finish a course':"A course can be finished with nothing done; progress never changes",
'Appointments can be created in the past':"Appointments can be created or moved into the past",
'The app is set to Europe':"Offered time slots change with the viewer's timezone",
'The import file field':"Import accepts any file type, including .exe",
"The home page's":"The featured \"next gig\" is past and has no seats",
'Text far below':"Text is nearly unreadable (contrast down to 1.2:1)",
'The active item':"Active side-menu item is almost invisible",
'The day view on a phone':"Day view on a phone cuts entries to one letter",
'The optional repeat':"Empty repeat control shows a value that is not set",
'The pass mark shows':"Pass mark shows as \"0%%\"",
'With the API failing':"When loading fails, pages say there is no data",
'A customer can change their own plan':"Customers can upgrade their own plan",
'Students can read draft':"Students can read draft lessons",
'app:check gives':"Build passes despite permission warnings",
'A 03:00':"A 3 a.m. appointment is accepted",
}
SEVO={'critical':0,'major':1,'minor':2,'cosmetic':3}
AREA={'security':'Security and permissions','security-authorization':'Security and permissions','authorization':'Security and permissions','broken-feature':'Broken features','core-flow-broken':'Broken features','crash':'Broken features','server-error':'Broken features','forms-server-error':'Broken features','payments':'Broken features','notifications':'Broken features','missing-feature':'Missing features','business-rule':'Business rules and data','data-integrity':'Business rules and data','validation':'Business rules and data','timezone':'Business rules and data','auth':'Sign-in','layout':'Layout and display','layout-mobile':'Layout and display','visual':'Layout and display','visual-contrast':'Layout and display','text':'Layout and display','misleading-ui':'Layout and display','ui-state-error':'Layout and display','seed-data':'Demo data','demo-data':'Demo data','generator-quality':'Build checks'}
def verify(r):
    a,pa=r['app'],r.get('pass')
    if r.get('group')=='starter-admin':
        return 'Signed in with it on the running app' if a in('calmdesk','agencyboard') else 'Account found in the database; sign-in not tried in this app'
    return {'manual-api':'Reproduced by hand through the API','manual':'Reproduced by hand through the API','manual-ui':'Seen by hand in the browser','hands-on':'Checked by hand (API, browser or database)','trace':'Code trace and request log','static':'Static check output','auth':'Automated sign-in test; shared cause traced','render':'Automated page render, recorded as confirmed','forms':'Automated form test, recorded as confirmed','quality':'Automated contrast measurement and screenshot','screenshot':'Seen in a screenshot'}[pa]
rows=[]
for _,app,_n in APPS:
    for i,l in enumerate(open(f'{CAMP}/test/{app}/manual.jsonl')):
        if not l.strip(): continue
        r=json.loads(l); r['group']=GROUP.get((app,i),r.get('group')); r['verified']=verify(r); r['rid']=f'F{len(rows)+1:03d}'; r['key']=r['group'] or r['rid']; rows.append(r)
probs={}
for r in rows: probs.setdefault(r['key'],[]).append(r)
P=[]
for k,v in probs.items():
    sev=min((x['severity'] for x in v),key=SEVO.get)
    if k=='wrong-password-silent': sev='major'
    apps=sorted({x['app'] for x in v})
    title=TITLE.get(k) or re.split(r'(?<=[.:]) ',v[0]['what'])[0].rstrip('.:')
    for kk,vv in SHORT.items():
        if title.startswith(kk): title=vv
    area=collections.Counter(AREA[x.get('category') or 'broken-feature'] for x in v).most_common(1)[0][0]
    if k=='wrong-password-silent': area='Sign-in'
    P.append(dict(key=k,title=title,severity=sev,area=area,apps=apps,rows=v))
P.sort(key=lambda p:(SEVO[p['severity']],-len(p['apps']),p['area'],p['title']))
for n,p in enumerate(P,1):
    p['pid']=f'P{n:02d}'
    for r in p['rows']: r['pid']=p['pid']
for r in rows:
    if r['key']=='wrong-password-silent': r['severity']='major'
# studio + ledger + elements
names=json.load(open(S+'/names.json')); placed=collections.defaultdict(set); ledger=[]; A=[]
for cid,app,biz in APPS:
    j=json.load(open(glob.glob(f'{CAMP}/{cid}-*.json')[0])); b=j['build']
    lc=collections.Counter()
    for d in sorted(glob.glob(f'{CAMP}/test/{app}/ex*')):
        if 'cut-short' in d or not os.path.isdir(d): continue
        if os.path.exists(d+'/ledger.jsonl'):
            for l in open(d+'/ledger.jsonl'):
                e=json.loads(l); e['run']=os.path.basename(d); ledger.append(e); lc[e['status']]+=1
        if os.path.exists(d+'/elements.json'):
            for el in json.load(open(d+'/elements.json')): placed[el].add(app)
    mine=[r for r in rows if r['app']==app]
    A.append(dict(case=cid,app=app,biz=biz,prompt=j['prompt'],spec=j['spec']['status'],build=b['status'],bar='meets the bar' in (b.get('quality') or ''),gaps=b.get('gaps') or [],minutes=j['minutes'],usd=j['usd'],rater=j['rating'].get('overall'),
      ledger=dict(lc),sev=dict(collections.Counter(r['severity'] for r in mine)),n=len(mine)))
els=[dict(name=n,apps=sorted(placed.get(n,[]))) for n in names]
data=dict(apps=A,problems=P,rows=len(rows),els=els,sevRows=dict(collections.Counter(r['severity'] for r in rows)))
json.dump(data,open(S+'/data.json','w'))
# ---- workbook
wb=Workbook()
def sheet(ws,head,body,widths,name):
    ws.append(head)
    for r in body: ws.append([x if not isinstance(x,str) else re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]','',x) for x in r])
    for i,w in enumerate(widths): ws.column_dimensions[chr(65+i)].width=w
    for row in ws.iter_rows():
        for c in row:
            c.alignment=Alignment(wrap_text=True,vertical='top')
            if isinstance(c.value,str) and c.value.startswith('='): c.data_type='s'
    for c in ws[1]: c.font=Font(bold=True,color='FFFFFF'); c.fill=PatternFill('solid',fgColor='1F2A44')
    ws.freeze_panes='B2'; ws.auto_filter.ref=ws.dimensions
ws=wb.active; ws.title='Read me'
for line in [['REPORT: 10 of 20 planned apps built and tested (28 Nov 2026), with the status of each problem after the fixes'],['Problems = distinct problem types. Findings = one row per app where it was recorded (a few apps have two rows for one problem).'],['"How it was checked" says how strong the evidence is. Read it before acting on a finding.'],['"Likely cause" may start with "unconfirmed": the cause was not traced. Spec = the generated app specification.'],['Coverage ledger rows are raw automated results. A "fail" there is only a candidate and includes tester mistakes; only the Findings sheet is confirmed.'],['Finding counts depend on how deeply each app was hand-tested, so they are not an app quality ranking.'],['AFTER FIXES (28 Nov 2026, evening): the problems were then fixed at the source (shared runtime, generator checks, Studio repairs). Column "Status after fixes" on the Problems sheet says how far, and how it was checked. Sheet "After fixes" sums it up.'],['Statuses: '+'; '.join(f'{v}' for v in LABEL.values())+'. Only "Fixed, checked on a running app" was tried by hand after the change.'],['APPS 11-20 (28 Nov 2026, night): the other 10 briefs were built through Studio after the fixes. Sheet "Apps 11-20" has each result and its 12 automated safety and money tests; sheet "New findings 11-20" lists what they turned up (N01-N14) and its status after a second round of fixes.']]: ws.append(line)
ws.column_dimensions['A'].width=150
for row in ws.iter_rows():
    for c in row: c.alignment=Alignment(wrap_text=True,vertical='top')
ws['A1'].font=Font(bold=True,size=14)
sheet(wb.create_sheet('Problems'),['Problem ID','Severity','Area','Problem','Apps affected','App count','Finding IDs','Status after fixes','What changed','How the fix was checked'],[[p['pid'],p['severity'],p['area'],p['title'],', '.join(p['apps']),len(p['apps']),', '.join(r['rid'] for r in p['rows']),LABEL[STATUS[p['pid']][0]],STATUS[p['pid']][1],STATUS[p['pid']][2]] for p in P],[11,10,24,60,40,10,30,26,70,60],'p')
cnt=collections.Counter((STATUS[p['pid']][0],p['severity']) for p in P)
ws2=wb.create_sheet('After fixes',1)
sheet(ws2,['Status after fixes','Critical','Major','Minor','Cosmetic','Total'],[[LABEL[k]]+[cnt[(k,s)] for s in SEVO]+[sum(cnt[(k,s)] for s in SEVO)] for k in LABEL]+[['Total']+[sum(cnt[(k,s)] for k in LABEL) for s in SEVO]+[len(P)]],[44,10,10,10,10,10],'s')
ws2.append([]); ws2.append(['Not fixed or partly fixed:'])
for p in P:
    if STATUS[p['pid']][0] in ('OPEN','PART'): ws2.append([f"{p['pid']} ({p['severity']}) {p['title']}",LABEL[STATUS[p['pid']][0]],STATUS[p['pid']][1] or STATUS[p['pid']][2]])
sheet(wb.create_sheet('Findings'),['Finding ID','Problem ID','App','Severity (as recorded)','Role','Page','What happens','Steps to reproduce','How it was checked','Likely cause','Evidence file'],[[r['rid'],r['pid'],r['app'],r['severity'],r.get('role',''),r.get('page',''),r['what'],r.get('steps',''),r['verified'],r.get('cause',''),(f"studio-data/campaign/2026-11-27-20apps/test/{r['app']}/{r['shot']}" if r.get('shot') else '')] for r in rows],[11,11,18,12,16,20,70,55,28,60,40],'f')
sheet(wb.create_sheet('Apps'),['App','Business','Brief','Spec','Build','Studio says "meets the bar"','Studio\'s own gaps','Studio AI rating /10 (unverified)','Build minutes','Usage (US$, API-equivalent)','Findings','Critical','Major','Minor','Cosmetic'],[[a['app'],a['biz'],a['prompt'],a['spec'],a['build'],'yes' if a['bar'] else 'no','\n'.join(a['gaps']) or 'none reported',a['rater'],a['minutes'],round(a['usd'],2),a['n']]+[a['sev'].get(k,0) for k in SEVO] for a in A],[18,18,70,9,9,14,55,14,10,12,10,9,9,9,9],'a')
sheet(wb.create_sheet('Apps 11-20',2),['Case','App','Business','Spec','Build','Studio AI rating /10 (unverified)','Safety and money tests (12)','What we saw'],[list(a) for a in APPS2],[7,26,22,10,10,14,14,90],'a2')
cnt2=collections.Counter(x[4] for x in NEW)
sheet(wb.create_sheet('New findings 11-20',3),['ID','Severity','Problem','Apps','Status after fixes','What changed','How the fix was checked'],[[n[0],n[1],n[2],n[3],LABEL[n[4]],n[5],n[6]] for n in NEW]+[['','','Checked, not a bug: '+c[1],c[0],'No change needed','',c[2]] for c in CHECKED_NOT_A_BUG],[7,10,60,40,26,70,70],'n')
sheet(wb.create_sheet('Coverage ledger (automated)'),['App','Test run','Kind','Role','Page','Target','Result (unconfirmed if fail)','Reason'],[[e['app'],e['run'],e['kind'],e['role'],e['page'],e['target'],e['status'],e.get('reason','')] for e in ledger],[18,12,12,16,26,36,14,70],'l')
os.makedirs(OUT,exist_ok=True); wb.save(OUT+'/20-apps-issues-AFTER-FIXES.xlsx')
print('rows',len(rows),'problems',len(P),collections.Counter(p['severity'] for p in P))
print('areas',collections.Counter(p['area'] for p in P))
print('placed',sum(1 for e in els if e['apps']),'ledger',collections.Counter(e['status'] for e in ledger),len(ledger))
for p in P:
    print(p['pid'],p['severity'][:4],len(p['apps']),p['title'][:150])
