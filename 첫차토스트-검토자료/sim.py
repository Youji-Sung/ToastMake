import sys, random, collections
D=sys.argv[1]; sys.argv=[sys.argv[0],D]
from proto import *
def run(acc=0.9, fast=0.7, back='all', buy_tools=True, buy_decor=True, repair=True, accept_routes=True,
        markup='day_only', seed=1, verbose=False, house=None):
    RULES['markup_scope']=markup
    rng=random.Random(seed)
    H=house or RULES['house_default']
    cash=B['start']; choices={}; backs=0; lead_ok=0; prev_stars=None; last_repair=0
    owned=set(); decor=set(); log=[]; relief_n=0; spent_tools=0; spent_decor=0; grants=0
    for day in range(1,61):
        cal=CAL[day]
        rent=B['rent'] - (B['discount'] if (prev_stars is not None and prev_stars>=B['starsCut']) else 0)
        sales=tips=refund=cost=bonus=0; stars=[]
        visits=[cal['walk'][0],cal['lead'],cal['walk'][1],cal['walk'][2]]
        # 무료 준비: 오늘 가장 많이 쓰는 속 하나
        allspecs=[]
        for oid in visits+([ROUTES[day]['id']] if day in ROUTES and accept_routes else []):
            items,_=compose(ORD[oid],choices)
            allspecs+= [normalize(i,day,H) for i in items]
        cnt=collections.Counter(l for s in allspecs for l in (s['layers'] or ['달걀']))
        free={}
        if cnt: free={cnt.most_common(1)[0][0]:B['prep']}
        for oid in visits:
            o=ORD[oid]; items,_=compose(o,choices)
            specs=[normalize(i,day,H) for i in items]
            p=sum(price(s,day) for s in specs); sales+=p
            for s in specs:
                for u in units(s,['달걀']): cost+=draw_cost(u,day,free)
            ok=rng.random()<acc
            if ok:
                f=rng.random()<fast
                tip=rnd(p*B['rate']*(1 if f else B['half']))
                tips+=tip; stars.append(B['stars'][2] if f else B['stars'][1])
                if o['person'].startswith('c'): lead_ok+=1
            else:
                refund+=p; stars.append(B['stars'][0])
        if day in ROUTES and accept_routes:
            o=ORD[ROUTES[day]['id']]; specs=[normalize(i,day,H) for i in o['items']]
            p=sum(price(s,day) for s in specs); sales+=p
            for s in specs:
                for u in units(s,['달걀']): cost+=draw_cost(u,day,free)
            if rng.random()<acc: bonus+=B['boardPay']
            else: refund+=p
        net=sales+tips+bonus-refund-cost-rent
        cash+=net
        if cash<=0: cash=B['relief']; relief_n+=1   # '0 이하면 relief까지 채움' 해석
        prev_stars=sum(stars)/len(stars)
        # 선택(첫·셋째 방문)
        lp=ORD[cal['lead']]['person']
        for ci,ch in enumerate(THR[lp]['choices']):
            if ch['day']==day:
                want = 0 if back=='all' else (1 if back=='none' else (0 if ci==0 else 1))
                if want==0 and cash-B['grant']>=0:
                    cash-=B['grant']; grants+=B['grant']; backs+=1; choices[(lp,ci)]=0
                else: choices[(lp,ci)]=1
        # 수리
        if repair and day-last_repair>=B['spoilDay'] and cash>=B['repair']:
            cash-=B['repair']; last_repair=day
        # 상점 (60일엔 상점 없음)
        if day<60:
            if buy_tools:
                for t in TOOLS:
                    c=B['tool'][t['id']]
                    if t['id'] not in owned and t['day']<=day and cash-c>=0:
                        cash-=c; owned.add(t['id']); spent_tools+=c
            if buy_decor:
                for d in DECOR:
                    c=B['decor'][d['id']]
                    if d['id'] not in decor and d['day']<=day and cash-c>=0:
                        cash-=c; decor.add(d['id']); spent_decor+=c
        log.append((day,net,cash,len(owned),len(decor)))
    end = ('both' if backs>=B['boatThreshold'] and lead_ok>=B['tableThreshold'] else
           'boat' if backs>=B['boatThreshold'] else 'table' if lead_ok>=B['tableThreshold'] else 'pier')
    return dict(cash=cash, backs=backs, lead_ok=lead_ok, end=end, tools=len(owned), decor=len(decor),
                relief=relief_n, spent_tools=spent_tools, spent_decor=spent_decor, grants=grants, log=log)
if __name__=='__main__':
    for prof in [dict(acc=1,fast=1),dict(acc=0.9,fast=0.7),dict(acc=0.75,fast=0.4),dict(acc=0.5,fast=0.2),dict(acc=0.0,fast=0)]:
        for bt in [False,True]:
            r=run(**prof,buy_tools=bt,buy_decor=bt)
            print(prof,'shop' if bt else 'noshop',{k:v for k,v in r.items() if k!='log'})
    r=run(acc=0.9,fast=0.7)
    for row in r['log']:
        if row[0] in (1,2,3,4,5,8,12,13,20,24,25,30,36,37,40,45,48,49,55,59,60): print(row)
    r=run(acc=0.9,fast=0.7,buy_tools=False,buy_decor=False)
    print('no shop daily nets', [row[1] for row in r['log']])
    print('persist markup', {k:v for k,v in run(acc=0.9,fast=0.7,markup='persist').items() if k!='log'})
