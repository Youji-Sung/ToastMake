from p3 import *
import csv
QA=os.path.join(GAME,'검수')
reason={r[1]:r[2] for r in list(csv.reader(open(os.path.join(QA,'해석근거.tsv'),encoding='utf8'),delimiter='\t'))[1:]}
def ans(o):
    out=[]
    for it in o['items']:
        s=norm(it,o['day']); a=[s['bread'],'+'.join(s['layers']) if s['layers'] is not None else '자유속']
        for k,dv in [('toast','보통'),('pack','즉석'),('cut','통'),('label','무표'),('position','자유')]:
            if it[k]!=dv:a.append(it[k])
        if it['press']:a.append('눌')
        a+=it['steps']; out.append('/'.join(a))
    return ' + '.join(out)
import sys
ch=int(sys.argv[1])
for o in OL:
    if '해석' not in o['tags']: continue
    c=chap(o['day']) if o['person']!='festival' else 'F'
    if (c!=ch) and not (ch==0 and c=='F'): continue
    print(f"[{o['id']} d{o['day']}] {o['request']}\n   H: {o['hint']}\n   A: {ans(o)}  ({o['items'][0]['menu']}{o['items'][0]['changes']})")
    for r in o['recall']: print(f"   R {r}: {ORD[r]['request']}")
    print(f"   근거: {reason.get(o['id'],'')}")
