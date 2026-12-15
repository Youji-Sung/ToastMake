"""독립 검토 proto.py 기반. 모든 가격·시간은 balance에서 적재."""
from pathlib import Path
from collections import Counter
import json, itertools, os, sys, random

D = Path(__file__).resolve().parents[1]/'data'
def L(n):
    with open(os.path.join(D, n + '.json'), encoding='utf-8') as f:
        return json.load(f)

B = L('balance'); ING = {i['id']: i for i in L('ingredients')}; ING_ORDER = [i['id'] for i in L('ingredients')]
MEN = {m['id']: m for m in L('menus')}; ORD = {o['id']: o for o in L('orders')}
CAL = {d['day']: d for d in L('calendar')}; BOOKINGS = {r['day']: r for r in L('bookings')}
THR = {t['person']: t for t in L('threads')}; TOOLS = L('tools'); DECOR = L('decor')

RULES = {
    # 기획서의 주문별 허용표. 같은 제품 수를 유지하고 정답 비교에만 적용한다.
    'also': {
        's54': (1, dict(menu='달토끼', changes=['~배'])),
        'g58_2': (0, dict(press=True)),
        'g58_3': (0, dict(press=True)),
        'g22_3': (0, dict(toast='바삭')),
        'g40_3': (0, dict(changes=['+고추','+고추'])),
    },
    'house_default': {'bread': '식빵', 'layers': ['달걀', '햄']},  # 간판 초깃값 '출근'
}

def open_ings(day):
    return [i for i in ING_ORDER if ING[i]['day'] <= day]

def base_spec(menu, day, house):
    if menu in MEN:
        return MEN[menu]['bread'], list(MEN[menu]['layers'])
    tagmap = {'해물전부': '해물', '밭전부': '밭', '고기전부': '고기'}
    if menu in tagmap:
        t = tagmap[menu]
        return '식빵', [i for i in open_ings(day) if t in ING[i]['tags'] and ING[i]['kind'] != '빵']
    if menu == '우리집':
        return house['bread'], list(house['layers'])
    if menu == '자유':
        return '식빵', None   # 1~limit 아무 열린 속
    raise KeyError(menu)

def normalize(item, day, house):
    bread, layers = base_spec(item['menu'], day, house)
    for c in item['changes']:
        op, g = c[0], c[1:]
        if op == '^':
            bread = g
        elif op == '~':
            if layers is None: raise ValueError('자유에 삭제')
            layers.remove(g)  # 아래에서 첫 일치
        elif op == '+':
            if layers is None: raise ValueError('자유에 추가')
            layers.append(g)
    pos=item['position']
    if pos.startswith(('위:', '아래:')):
        g=pos.split(':')[1];layers.remove(g)
        layers.insert(len(layers) if pos.startswith('위:') else 0,g)
    return {'position':pos,'steps':sorted(item['steps']), 'label': item['label'], 'bread': bread, 'layers': layers, 'toast': item['toast'],
            'press': item['press'], 'cut': item['cut'], 'pack': item['pack'], 'menu': item['menu']}

FIELDS = ['label', 'bread', 'layers', 'position', 'toast', 'press', 'cut', 'pack', 'steps']
def field_ok(f, want, got, day):
    if f == 'pack' and want['pack'] == '선택':
        return got['pack'] in ('즉석', '도시락')
    if f == 'layers' and want['layers'] is None:
        ls = got['layers']
        return 1 <= len(ls) <= B['limit'] and all(ING[l]['day'] <= day and ING[l]['kind'] != '빵' for l in ls)
    if f == 'layers':
        return Counter(want[f]) == Counter(got[f])
    if f == 'position':
        a=got['layers']; p=want[f]
        if p=='자유' or want['layers'] is None: return True
        if p=='순서':return a==want['layers']
        if p.startswith('가운데:'):return len(a)==3 and a[1]==p.split(':')[1]
        return bool(a) and a[-1 if p.startswith('위') else 0]==p.split(':')[1]
    if f=='steps':
        return sorted(want[f])==sorted(got[f])
    if f=='toast' and isinstance(got[f],list):
        return got[f]==[want[f]]*4
    return want[f] == got[f]

def readings(key, items):
    """한 주문의 동등한 읽기. 회신 분기나 추가 제품으로 세지 않는다."""
    yield items
    if key in RULES['also']:
        idx, patch = RULES['also'][key]
        other = list(items)
        other[idx] = {**items[idx], **patch}
        yield other

def answer_sets(wants, day, key=None):
    yield wants
    # 단일 제품 검사에는 주문 전체가 정확히 대응할 때만 추가 답을 인정한다.
    for k in RULES['also']:
        o = ORD[k]
        if (key is not None and k != key) or day != o['day']:
            continue
        original, other = readings(k, o['items'])
        if wants == [normalize(i,day,RULES['house_default']) for i in original]:
            yield [normalize(i,day,RULES['house_default']) for i in other]
            return

def judge(wants, gots, day, key=None):
    if len(wants) != len(gots):
        return False, ('count', len(wants), len(gots))
    best = None
    for answer in answer_sets(wants,day,key):
        for perm in itertools.permutations(range(len(gots))):
            mism = sum(not field_ok(f,w,gots[p],day) for w,p in zip(answer,perm) for f in FIELDS)
            if not mism:
                return True, None
            if best is None or mism < best[0]:
                best = (mism,perm,answer)
    for f in FIELDS:
        for k, (w,p) in enumerate(zip(best[2],best[1])):
            if not field_ok(f,w,gots[p],day):
                return False, (f,k,w[f],gots[p]['layers' if f=='position' else f])

def compose(order, choices):
    """threads 선택을 다음 방문 주문에 합성. choices: {(person, choice_idx): option_idx}"""
    items = [dict(i) for i in order['items']]
    reply = None
    t = THR.get(order['person'])
    if t:
        for ci, ch in enumerate(t['choices']):
            if ch['day'] + 12 == order['day'] and (order['person'], ci) in choices:
                opt = ch['options'][choices[(order['person'], ci)]]
                reply = opt['reply']
                if opt.get('extra'):
                    items.append(dict(opt['extra']))
                if opt.get('override'):
                    items[0] = {**items[0], **opt['override']}
    if t and order['day']==t['choices'][1]['day'] and (order['person'],0) in choices:
        reply=t['echo'][choices[order['person'],0]]
    return items, reply

def rnd(x):
    u = B['roundUnit']
    return int((x + u / 2) // u * u)

def price(spec, day):
    if spec['menu'] == '자유':
        p = B['base'] + 2 * B['food']['식빵'] + B['food']['달걀'] + B['food']['햄']
        return rnd(p)
    p = B['base'] + 2 * B['food'][spec['bread']] + sum(B['food'][l] for l in spec['layers'])
    if spec['menu'] == '우리집':
        p *= B['house']
    return rnd(p)

def marked(day):
    return {B['priceDays'][str(day)]} if str(day) in B['priceDays'] else set()

def draw_cost(ing, day, free):
    if free.get(ing, 0) > 0:
        free[ing] -= 1; return 0
    c = B['food'][ing]
    if set(ING[ing]['tags']) & marked(day):
        c *= B['markup']
    return rnd(c)

def units(spec, free_pick):
    us = [spec['bread']] * 2 + list(spec['layers'] if spec['layers'] is not None else free_pick)
    return us

def sample(want):
    """구현에서 만든 한 가지 가능한 제출품. 판정은 position 값을 제출품에서 읽지 않는다."""
    return dict(want,layers=want['layers'] if want['layers'] is not None else ['달걀'],
                pack='즉석' if want['pack']=='선택' else want['pack'])

def visits(day,seed=0):
    c=CAL[day]
    w=c['walk'][:B['regularPerDay']]
    tail=w[1:]+([c['guest']] if c['guest'] else [])
    if seed and day>1:random.Random(seed*1000+day).shuffle(tail)
    return w[:1]+[c['lead']]+tail

def aid(state,key,ask=False,access=False):
    row=state.setdefault(key,{'asked':False,'shown':False,'time':0})
    row['shown'] |= access
    if ask and not row['asked']:
        row.update(asked=True,time=B['ask'])
    return (ORD[key]['hint'] if row['asked'] else None,row['time'],not (row['asked'] or row['shown']))

def display_fault(result):
    ok,error=result
    if ok:return None
    if error[0]=='count':return error
    f,k,w,g=error
    if f=='toast' and isinstance(g,list):
        g=' / '.join('·'.join(n+' '+v for n,v in zip(('앞','뒤'),g[j:j+2])) for j in (0,2))
        g='아랫빵 '+g.replace(' / ',' / 윗빵 ')
    return f,k,w,g


def jobs(day, accept=True, seed=0):
    keys = visits(day,seed)
    if day in BOOKINGS and accept:
        keys.insert(1, BOOKINGS[day]['id'])
    return keys

def variants(key):
    o=ORD[key]
    for i,c in enumerate(THR.get(o['person'],{}).get('choices',[])):
        if c['day']+12==o['day']:
            for a in range(len(c['options'])):
                yield compose(o,{(o['person'],i):a})[0]
            return
    yield o['items']

def load(items):
    defaults=dict(toast='보통',cut='통',pack='즉석',press=False,label='무표')
    return sum(sum(i[k]!=v for k,v in defaults.items())+len(i['steps'])+len(i['changes']) for i in items)

def pickup_limit(tools=()):
    return B['pickupTime'] + B['pickupGrace']*('bell' in tools)

def thresholds(n,hits,tools=(),perk=None):
    add=B['grace']*(hits>=B['friend'])+B['serviceExtension']*('rest' in tools)+(perk or {}).get('time',0)
    return B['quick']+(n-1)*B['perExtra']+add, B['late']+(n-1)*B['lateExtra']+add

def outcome(room,shift):
    return {(True,True):'both',(True,False):'lounge',(False,True):'handoff',(False,False):'counter'}[room>=B['roomGoal'],shift>=B['shiftGoal']]

class Queue:
    """입장 순서와 예약 시간. pending은 해당 예약에서 이미 물어본 비용."""
    def __init__(self, day, accept=True, tools=()):
        self.keys=jobs(day,accept)
        self.booking=BOOKINGS.get(day,{}).get('id')
        self.limit=pickup_limit(tools)
        self.started=False
        self.elapsed=0
        self.pending=0
        self.expired=False
    def require(self,key):
        if not self.keys or self.keys[0]!=key:
            raise ValueError('차례가 아님')
    def ask(self,key):
        self.require(key)
        if key==self.booking and not self.pending:
            self.pending=B['ask']
            if self.started:self.tick(self.pending)
    def start(self,key):
        self.require(key)
        if self.started:raise ValueError('이미 시작')
        self.started=True
        if key==self.booking:self.tick(self.pending)
    def tick(self,seconds):
        if seconds<0:raise ValueError('역행')
        if self.started and self.keys[0]==self.booking:
            self.elapsed+=seconds
            if self.elapsed>self.limit:
                self.expired=True
                self.finish(self.booking)
    def prep(self,key):
        self.require(key)
        if not self.started:raise ValueError('시작 전 조리 불가')
    def finish(self,key):
        self.prep(key)
        self.keys.pop(0)
        self.started=False

def estimate(specs,day,h,tools=(),event=None,dirty=False,ask=True,worst=False):
    """두 칸만 사용. 시차를 둔 투입, 뒤집기, 회수. 한 동작이 끝날 때 적용."""
    if event in ('bare','relay'): tools=()
    vent=B['worksVent'] if not event and CAL[day]['works'] else B['vent']
    vent=(vent+B['repairPenalty']*dirty)/(B['ventDivisor'] if 'fan' in tools else 1)
    total=B['ask']*ask+h # 전달
    for s in specs:
        layers=sample(s)['layers']
        if worst and s['menu'] in ('우리집','자유'):
            layers=['달걀']*B['limit']
        heat=sum(ING[g]['kind']=='판' for g in layers)
        crisp=s['toast']=='바삭'
        dwell=max(B['crisp' if crisp else 'face'],2*h)
        if dwell>=B['burn' if crisp else 'crisp']:raise ValueError('빵 시간')
        total+=2*h+2*dwell
        for j in range(0,heat,2):
            stagger=min(2,heat-j)*h
            hold=max(B['pan'],stagger)
            if hold>=B['char']:raise ValueError('판 시간')
            total+=stagger+hold
        total+=h*(2+len(layers)+s['press']+(s['cut']!='통')+len(s['steps'])+(s['label']!='무표')+1)
        if s['pack']=='도시락' or (worst and s['pack']=='선택'): total+=vent
    return total

