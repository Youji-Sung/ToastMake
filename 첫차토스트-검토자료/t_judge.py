import sys; sys.argv=[sys.argv[0], sys.argv[1]]
from proto import *
H=RULES['house_default']
# 1. normalize all orders with no choices
bad=0
for oid,o in ORD.items():
    try:
        specs=[normalize(i,o['day'],H) for i in o['items']]
        ok,_=judge(specs,specs,o['day'])
        if not ok: print('self-judge fail',oid)
    except Exception as e: print('ERR',oid,e); bad+=1
print('normalize errors',bad)
# 2. compose with each option
for p,t in THR.items():
    for ci,ch in enumerate(t['choices']):
        nxt=[o for o in ORD.values() if o['person']==p and o['day']==ch['day']+12]
        assert len(nxt)==1, (p,ci)
        for oi in range(2):
            items,reply=compose(nxt[0],{(p,ci):oi})
            specs=[normalize(i,nxt[0]['day'],H) for i in items]
            print(p,ci,oi,nxt[0]['id'],len(items),[ (s['menu'],s['bread'],s['layers'],s['cut'],s['toast'],s['press'],s['pack']) for s in specs][-1] if oi==0 else specs[0]['cut'],specs[0]['toast'],specs[0]['press'])
# 3. examples: g36_2 vs g36_3, s13
for oid in ['g36_2','g36_3','g57_2','g57_3','s47','s21','s23','g18_3','g30_3','g48_2','s33','r33']:
    o=ORD[oid]; print(oid,[normalize(i,o['day'],H)['layers'] for i in o['items']])
# 4. swap test (구현 인수 2): s06 시장/병원 swap whole products vs swap contents
o=ORD['s06']; w=[normalize(i,6,H) for i in o['items']]
g=[dict(w[1]),dict(w[0])]; print('whole swap',judge(w,g,6))
g=[dict(w[0]),dict(w[1])]; g[0]['label'],g[1]['label']=g[1]['label'],g[0]['label']; print('label swap',judge(w,g,6))
# 5. 기획서 가격 예시: 노을 2440
print('노을 price',price(normalize(ORD['g01_1']['items'][0],1,H),1))
