#!/bin/bash
# Pull the Brief, compile it with Studio's skeleton check into the scratch spec, print problems and who-sees-what.
P=/private/tmp/claude-501/s/060892213490/scratchpad/prd; R=/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter
cd $P && bun brief.mjs opsgrade > brief-dump.txt 2>&1
python3 -I -c "import json; r=json.load(open('$P/brief-opsgrade.json')); json.dump(r['data'],open('$P/brief-data.json','w')); print('records',len(r['data']['records']),'screens',len(r['data']['screens']),'coverage',r.get('coverage'),'lint',json.dumps(r.get('lint'))[:600])"
cd $R && rm -rf specs/opsgradeprobe && bun studio/builder/src/skeleton-check.ts $P/brief-data.json --write opsgradeprobe --check 2>&1 | grep -v "^\$ bun\|^error: script" | cut -c1-420
python3 -I - <<'PY'
import json
m=json.load(open('/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/specs/opsgradeprobe/opsgradeprobe.manifest.json'))
for s in m['backend'].get('scopes',[]):
    print('SCOPE',s['role'],'as',s['principal'],':',', '.join(e['entity']+('<'+e.get('via','')+'>' if 'via' in e else '<<'+e['through']+'>>') for e in s['entities']))
for e in m['backend']['entities']:
    print(' ',e['model'],'api',json.dumps(e.get('api'))[:230],('ROWS '+json.dumps(e.get('rows'))) if e.get('rows') else '')
PY
