import sys,collections
from proto import *
H=RULES['house_default']
def key(o):
    out=[]
    for i in o['items']:
        s=normalize(i,o['day'],H)
        out.append((s['bread'],tuple(s['layers']) if s['layers'] is not None else ('자유',),s['toast'],s['press'],s['cut'],s['pack'],s['label']))
    return tuple(sorted(out,key=str))
def comp(o):  # 조리 내용만 (빵+속), 마감 무시
    return tuple(sorted((normalize(i,o['day'],H)['bread'],tuple(normalize(i,o['day'],H)['layers'] or ('자유',))) for i in o['items']))
k=collections.defaultdict(list); c=collections.defaultdict(list)
for oid,o in ORD.items(): k[key(o)].append(oid); c[comp(o)].append(oid)
full=[v for v in k.values() if len(v)>1]
print('identical full spec groups',len(full),'orders involved',sum(len(v) for v in full))
for v in sorted(full,key=len,reverse=True)[:15]: print(' ',v)
comps=[v for v in c.values() if len(v)>1]
print('distinct compositions',len(c),'of',len(ORD))
for v in sorted(comps,key=len,reverse=True)[:12]: print(' ',len(v),v[:10])
