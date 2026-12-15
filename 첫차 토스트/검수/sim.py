"""60일 연속 장부 검사. 성향에 따른 선택과 일정한 간격의 조작 오류."""
from proto import *
Q=json.loads(Path(__file__).with_name('시험조건.json').read_text('utf8'))
CLOSE={x['day']:x for x in L('encounters')}

def run(facility,solo,mistake=0,shop=True):
    cash=B['start']; choices={}; stars=None; last=0
    owned=set(); decor=set(); hits=Counter(); perk={}; log=[]
    backed=taken=handed=relief=count=0
    for day,cal in CAL.items():
        rent=max(0,B['rent']-B['discount']*(stars is not None and stars>=B['starsCut'])-perk.get('rent',0))
        net=-rent
        marks=[]
        free={'달걀':B['prep']+perk.get('stock',0)}
        for key in jobs(day):
            count+=1
            o=ORD[key];person=o['person']
            items,_=compose(o,choices)
            w=[normalize(i,day,RULES['house_default']) for i in items]
            g=[sample(i) for i in w]
            bill=sum(price(i,day) for i in w)
            for s in g:
                for u in units(s,[]):net-=draw_cost(u,day,free)
            if count%Q['wasteEvery']==0:net-=draw_cost(g[0]['bread'],day,free)
            ask=count%Q['askEvery']==0
            elapsed=estimate(w,day,Q['guaranteeThrough'],owned,dirty=day-last>B['spoilDay'],ask=ask)
            take=bool(cal['shift'] and key==cal['shift']['order'] and (len(w)==1)==solo)
            taken+=take
            if mistake and count%mistake==0:g.pop()
            ok=judge(w,g,day,key)[0]
            if person=='dispatch':
                if ok and elapsed<=pickup_limit(owned):net+=bill+B['pickupPay']
                continue
            if not ok:
                marks.append(B['stars'][0])
                continue
            net+=bill+B['insight']*(not ask)
            quick,late=thresholds(len(w),hits[person],owned,perk)
            if elapsed>late:net-=rnd(bill*B['lateRate'])
            elif not take:
                net+=rnd(bill*B['rate']*(1 if elapsed<=quick else B['half']))+B['memberTip']*(hits[person]>=B['sealGoal'])
            handed+=take
            marks.append(B['stars'][2 if elapsed<=quick else 1]);hits[person]+=1
        stars=sum(marks)/len(marks)
        cash+=net
        if cash<=0:cash=B['relief'];relief+=1
        p=ORD[cal['lead']]['person']
        for i,ch in enumerate(THR[p]['choices']):
            if ch['day']==day:
                fund=(ch['options'][0]['label'] in Q['facility'])==facility and cash>=B['grant']
                choices[p,i]=int(not fund)
                if fund:cash-=B['grant'];backed+=1
        perk={}
        if day in CLOSE:
            kind=min((r['perk'] for r in CLOSE[day]['paths']),key=['rent','stock','time'].index)
            perk[kind]=B['support'][str(day)][kind]
        if day<max(CAL):
            if day-last>=B['spoilDay'] and cash>=B['repair']:
                cash-=B['repair'];last=day
            if shop:
                for rows,prices,bag in [(TOOLS,B['tool'],owned),(DECOR,B['decor'],decor)]:
                    for row in rows:
                        k=row['id']
                        if k not in bag and row['day']<=day and cash>=prices[k]:
                            cash-=prices[k];bag.add(k)
        log.append((day,net,cash,len(owned),len(decor)))
    return dict(cash=cash,backed=backed,taken=taken,handed=handed,end=outcome(backed,handed),
                tools=len(owned),decor=len(decor),relief=relief,log=log)

def profiles():
    for mistake in Q['mistakeEvery']:
        for facility in (True,False):
            for solo in (False,True):
                yield mistake,('고정설비' if facility else '생활비품')+('·한 개' if solo else '·여럿'),run(facility,solo,mistake)

if __name__=='__main__':
    for a,t,r in profiles():print(a,t,{k:v for k,v in r.items() if k!='log'})
