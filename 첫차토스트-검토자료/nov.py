from proto import *
import json,os
E={e['day']:e['id'] for e in L('events')}; EN={e['day']:e['visitor'] for e in L('encounters')}
T={t['day']:t['id'] for t in TOOLS}; DC={}
for d in DECOR: DC.setdefault(d['day'],[]).append(d['id'])
seenM=set(); seenOp=set(); seenP=set()
for day in range(1,61):
    c=CAL[day]; ids=c['walk']+[c['lead']]+([ROUTES[day]['id']] if day in ROUTES else [])
    newM=[];newOp=[]
    for oid in ids:
        for it in ORD[oid]['items']:
            if it['menu'] not in seenM: seenM.add(it['menu']); newM.append(it['menu'])
            for op in [c[0] for c in it['changes']]+[f"{k}:{it[k]}" for k in ('toast','pack','cut','label') if it[k] not in ('보통','즉석','통','무표')]+(['press'] if it['press'] else [])+([f"n{len(ORD[oid]['items'])}"]):
                if op not in seenOp: seenOp.add(op); newOp.append(op)
    newP=[ORD[o]['person'] for o in ids if ORD[o]['person'] not in seenP]; seenP|=set(newP)
    ni=[i for i in ING_ORDER if ING[i]['day']==day]
    lp=ORD[c['lead']]['person']; vis=(day-1)//12+1
    tag={1:'선택',2:'회신',3:'선택',4:'회신',5:'결말수첩'}[vis]
    print(day, f"새인물{len(newP)}", '새메뉴'+','.join(newM) if newM else '', '새동작'+','.join(newOp) if newOp else '',
          '재료'+','.join(ni) if ni else '', '예약' if day in ROUTES else '', '행사'+E[day] if day in E else '',
          '만남' if day in EN else '', '도구'+T[day] if day in T else '', '장식' if day in DC else '', lp+tag,
          '인상'+B['priceDays'][str(day)] if str(day) in B['priceDays'] else '')
