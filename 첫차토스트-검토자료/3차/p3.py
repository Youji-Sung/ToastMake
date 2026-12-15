import json, os, sys, collections, itertools
GAME=os.environ.get('GAME',os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','첫차 토스트'))
D=os.environ.get('TD',os.path.join(GAME,'data'))
def L(n): return json.load(open(os.path.join(D,n+'.json'),encoding='utf-8'))
B=L('balance'); INGL=L('ingredients'); ING={i['id']:i for i in INGL}; ORDER=[i['id'] for i in INGL]
MEN={m['id']:m for m in L('menus')}; OL=L('orders'); ORD={o['id']:o for o in OL}
CAL={d['day']:d for d in L('calendar')}; BK={b['day']:b for b in L('bookings')}
THR={t['person']:t for t in L('threads')}; EV={e['day']:e for e in L('events')}
TAGMENU={'해물전부':'해물','밭전부':'밭','고기전부':'고기'}
def base(menu,day,house=('식빵',['달걀','햄'])):
    if menu in MEN: return MEN[menu]['bread'],list(MEN[menu]['layers'])
    if menu in TAGMENU: return '식빵',[i for i in ORDER if ING[i]['day']<=day and TAGMENU[menu] in ING[i]['tags'] and ING[i]['kind']!='빵']
    if menu=='우리집': return house[0],list(house[1])
    if menu=='자유': return '식빵',None
    raise KeyError(menu)
def norm(it,day):
    b,ls=base(it['menu'],day)
    for c in it['changes']:
        op,g=c[0],c[1:]
        if op=='^': b=g
        elif op=='~': ls.remove(g)
        else: ls.append(g)
    return dict(it,bread=b,layers=ls)
def visits(day):
    c=CAL[day]; return [c['walk'][0],c['lead']]+c['walk'][1:]+([c['guest']] if c.get('guest') else [])
def chap(day): return CAL[day]['chapter']
import random
TOOLS=L('tools'); DECOR=L('decor')
def rnd(x): u=B['roundUnit']; return int((x+u/2)//u*u)
def price(s):
    if s['menu']=='자유': return rnd(B['base']+2*B['food']['식빵']+B['food']['달걀']+B['food']['햄'])
    p=B['base']+2*B['food'][s['bread']]+sum(B['food'][l] for l in s['layers'])
    return rnd(p*(B['house'] if s['menu']=='우리집' else 1))
def marked(day): return {B['priceDays'][str(day)]} if str(day) in B['priceDays'] else set()
def cost(u,day,free):
    if free.get(u,0)>0: free[u]-=1; return 0
    c=B['food'][u]
    if set(ING[u]['tags'])&marked(day): c*=B['markup']
    return rnd(c)
def units(s): return [s['bread']]*2+(s['layers'] if s['layers'] is not None else ['달걀','햄'])
def compose(o,choices):
    items=[dict(i) for i in o['items']]
    t=THR.get(o['person'])
    if t:
        for ci,ch in enumerate(t['choices']):
            if ch['day']+12==o['day'] and (o['person'],ci) in choices:
                op=ch['options'][choices[(o['person'],ci)]]
                if op.get('extra'): items.append(dict(op['extra']))
                if op.get('override'): items[0]={**items[0],**op['override']}
    return items
