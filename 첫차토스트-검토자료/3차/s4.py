import sys
from p3 import *
def run(acc=.9,fast=.7,solo=.6,back='all',shift=True,shift_acc=.9,buy_tools=True,buy_decor=True,routes=True,seed=1,waste=None):
    rng=random.Random(seed); waste=0.08 if waste is None else waste
    cash=B['start']; ch={}; backs=0; handoffs=0; prev=None; lastrep=0; owned=set(); dec=set(); relief=0; log=[]; blocked=0
    for day in range(1,61):
        c=CAL[day]
        rent=B['rent']-(B['discount'] if prev is not None and prev>=B['starsCut'] else 0)
        vis=[c['walk'][0],c['lead']]+c['walk'][1:]+([c['guest']] if c.get('guest') else [])
        sales=tips=ref=cst=bonus=0; stars=[]
        specs_all=[]
        for v in vis: specs_all+= [norm(i,day) for i in compose(ORD[v],ch)]
        cnt=collections.Counter(l for s in specs_all for l in (s['layers'] or ['달걀']))
        free={cnt.most_common(1)[0][0]:B['prep']} if cnt else {}
        for v in vis:
            o=ORD[v]; sp=[norm(i,day) for i in compose(o,ch)]
            p=sum(price(s) for s in sp); sales+=p
            for s in sp:
                for u in units(s): cst+=cost(u,day,free)
                if rng.random()<waste: cst+=cost(s['bread'],day,free)
            sh=c.get('shift'); take=bool(shift and sh and sh['order']==v)
            if rng.random()<(shift_acc if take else acc):
                f=rng.random()<fast
                if not take: tips+=rnd(p*B['rate']*(1 if f else B['half']))
                else: handoffs+=1
                stars.append(B['stars'][2] if f else B['stars'][1])
                if rng.random()<solo: bonus+=B['insight']
                sh=c.get('shift')
                pass
            else: ref+=p; stars.append(B['stars'][0])
        if routes and day in BK:
            o=ORD[BK[day]['id']]; sp=[norm(i,day) for i in o['items']]; p=sum(price(s) for s in sp); sales+=p
            for s in sp:
                for u in units(s): cst+=cost(u,day,free)
            if rng.random()<acc: bonus+=B['pickupPay']
            else: ref+=p
        net=sales+tips+bonus-ref-cst-rent; cash+=net
        if cash<=0: relief+=1; cash=B['relief']
        prev=sum(stars)/len(stars)
        lp=ORD[c['lead']]['person']
        for ci,q in enumerate(THR[lp]['choices']):
            if q['day']==day:
                want = back=='all' or (back=='half' and ci==1) or (back=='first' and ci==0)
                if want and cash-B['grant']>=0: cash-=B['grant']; backs+=1; ch[(lp,ci)]=0
                else:
                    if want: blocked+=1
                    ch[(lp,ci)]=1
        if day-lastrep>=B['spoilDay'] and cash>=B['repair']: cash-=B['repair']; lastrep=day
        if day<60:
            if buy_tools:
                for t in TOOLS:
                    k=B['tool'][t['id']]
                    if t['id'] not in owned and t['day']<=day and cash-k>=0: cash-=k; owned.add(t['id'])
            if buy_decor:
                for d in DECOR:
                    k=B['decor'][d['id']]
                    if d['id'] not in dec and d['day']<=day and cash-k>=0: cash-=k; dec.add(d['id'])
        log.append((day,net,cash,len(owned)))
    end=('both' if backs>=B['roomGoal'] and handoffs>=B['shiftGoal'] else 'lounge' if backs>=B['roomGoal'] else 'handoff' if handoffs>=B['shiftGoal'] else 'counter')
    return dict(cash=cash,backs=backs,blocked=blocked,handoffs=handoffs,end=end,tools=len(owned),decor=len(dec),relief=relief,log=log)
if __name__=='__main__':
    profs={'숙련 후원+교대':dict(acc=.95,fast=.8,back='all',shift=True),
           '보통 후원+교대':dict(acc=.85,fast=.6,back='all',shift=True),
           '초보 후원+교대':dict(acc=.7,fast=.35,back='all',shift=True,shift_acc=.7),
           '절약형(후원X)+교대':dict(acc=.85,fast=.6,back='none',shift=True),
           '이야기형 후원+교대거절':dict(acc=.85,fast=.6,back='all',shift=False),
           '최소참여':dict(acc=.85,fast=.6,back='none',shift=False),
           '초보 후원 절반':dict(acc=.7,fast=.35,back='half',shift=True,shift_acc=.6)}
    for n,p in profs.items():
        for shop in (False,True):
            r=run(**p,buy_tools=shop,buy_decor=shop)
            print(n,'상점' if shop else '무상점',{k:v for k,v in r.items() if k!='log'})
    r=run(acc=.85,fast=.6,back='all',buy_tools=False,buy_decor=False)
    print('cash by day(무상점 보통 후원):',[ (d,c) for d,n,c,t in r['log'] if d in (1,2,3,4,5,6,8,10,12,13,18,24,36,48,60)])
    r=run(acc=.7,fast=.35,back='all',buy_tools=False,buy_decor=False)
    print('cash by day(초보 후원):',[ (d,c) for d,n,c,t in r['log'] if d in (1,2,3,4,5,6,8,10,12,13,18,24,36,48,60)])
    for s in range(1,6):
        r=run(acc=.7,fast=.35,back='all',seed=s); print('seed',s,'초보 상점',r['backs'],r['blocked'],r['end'],r['tools'],r['cash'])
