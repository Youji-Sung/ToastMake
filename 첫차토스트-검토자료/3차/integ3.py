from p3 import *
STEPDAY={'귀떼기':7,'따로싸기':21,'창내기':29}
err=0
for oid,o in ORD.items():
    d=o['day']
    for it in o['items']:
        s=norm(it,d)
        for u in [s['bread']]+(s['layers'] or []):
            if ING[u]['day']>d: print('LOCK',oid,u); err+=1
        if it['menu'] in MEN and MEN[it['menu']]['day']>d: print('MENU LOCK',oid,it['menu']); err+=1
        for st in it['steps']:
            if STEPDAY[st]>d: print('STEP LOCK',oid,st,d); err+=1
        p=it['position']
        if ':' in p and s['layers'] is not None and p.split(':')[1] not in s['layers']: print('POS missing',oid,p); err+=1
        if p.startswith('가운데') and len(s['layers'])!=3: print('MID not 3',oid,s['layers'])
        if '따로싸기' in it['steps'] and it['cut']=='통': print('wrap uncut',oid); err+=1
        if '창내기' in it['steps'] and s['layers'] is not None and len(set(s['layers']))>1 and p=='자유': print('WINDOW free top',oid,s['layers'])
        if s['layers'] is not None and len(s['layers'])>B['limit']: print('OVER LIMIT',oid,len(s['layers']))
    for r in o['recall']:
        if r not in ORD or ORD[r]['day']>=d: print('RECALL bad',oid,r); err+=1
print('errors',err)
hv=sum(len(visits(d)) for d in CAL); print('hall visits',hv)
seen=collections.Counter(v for d in CAL for v in visits(d)); print('dup visit',[k for k,v in seen.items() if v>1])
allhall={o['id'] for o in OL if o['person'] not in('dispatch','festival')}; print('unscheduled',sorted(allhall-set(seen)))
for d in CAL:
    for v in visits(d):
        if ORD[v]['day']!=d: print('DAY MISMATCH',d,v)
for d,c in CAL.items():
    if c['shift']:
        o=ORD[c['shift']['order']]; print('shift',d,c['shift']['order'] in visits(d),[i['pack'] for i in o['items']],len(o['items']))
h=collections.Counter(o['hint'] for o in OL); print('dup hints',[k for k,v in h.items() if v>1])
t=collections.Counter(o['thanks'] for o in OL); print('dup thanks',[k for k,v in t.items() if v>1][:5])
r=collections.Counter(o['request'] for o in OL); print('dup req',[k for k,v in r.items() if v>1][:5])
