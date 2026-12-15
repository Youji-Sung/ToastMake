from p3 import *
PEO={p['id']:p for p in L('people')}; ENC={e['day']:e for e in L('encounters')}
V=L('voice'); les=collections.defaultdict(list)
for d,l in zip(V['helpDays'],V['lesson']): les[d].append(l[:12])
seenP=set(); seenMenu=set(); seenIng=set(); seenFeat=set()
choiceDays=collections.defaultdict(list)
for t in THR.values():
    for i,c in enumerate(t['choices']): choiceDays[c['day']].append(f"{t['person']}선택{i+1}"); choiceDays[c['day']+12].append(f"{t['person']}회신{i+1}")
def feats(o,d):
    f=set()
    for it in o['items']:
        s=norm(it,d)
        f.add('메뉴:'+it['menu'])
        for x in it['steps']: f.add('손질:'+x)
        if it['cut']!='통': f.add('절단:'+it['cut'])
        if it['label']!='무표': f.add('라벨')
        if it['press']: f.add('누름')
        if it['toast']!='보통': f.add('굽기:'+it['toast'])
        if it['pack']!='즉석': f.add('포장:'+it['pack'])
        f.add('위치:'+it['position'].split(':')[0])
        for u in (s['layers'] or []): f.add('재료:'+u)
        f.add('빵:'+s['bread'])
    for t in o['tags']: f.add('태그:'+t)
    if len(o['items'])>1: f.add(f'제품{len(o["items"])}')
    if o['recall']: f.add('회상')
    return f
for d in range(1,61):
    vis=visits(d); jobs=vis+([BK[d]['id']] if d in BK else [])
    newp=[PEO[ORD[v]['person']]['name']+'('+ORD[v]['person']+')' for v in vis if ORD[v]['person'] not in seenP]
    seenP|={ORD[v]['person'] for v in vis}
    nf=set()
    for v in jobs: nf|=feats(ORD[v],d)
    new=sorted(nf-seenFeat); seenFeat|=nf
    if d>=21:
        c=CAL[d]
        print(f"{d}: 새얼굴 {newp} | 연작 {c['guest']} | 선택/회신 {choiceDays.get(d,[])} | 마감방문 {ENC[d]['visitor'] if d in ENC else ''} | 예약 {BK[d]['name'] if d in BK else ''} | 행사 {EV[d]['id'] if d in EV else ''} | 교대 {bool(c['shift'])} | 안내 {les.get(d,[])} | 처음 {[x for x in new]}")
