"""첫차 토스트 시제품: 데이터 적재, 주문 합성·정규화, 판정, 60일 영업·정산.
기획서만으로 정해지지 않는 규칙은 RULES에 모아 둔다."""
import json, itertools, os, sys, random

D = sys.argv[1] if len(sys.argv) > 1 else '.'
def L(n):
    with open(os.path.join(D, n + '.json'), encoding='utf-8') as f:
        return json.load(f)

B = L('balance'); ING = {i['id']: i for i in L('ingredients')}; ING_ORDER = [i['id'] for i in L('ingredients')]
MEN = {m['id']: m for m in L('menus')}; ORD = {o['id']: o for o in L('orders')}
CAL = {d['day']: d for d in L('calendar')}; ROUTES = {r['day']: r for r in L('routes')}
THR = {t['person']: t for t in L('threads')}; TOOLS = L('tools'); DECOR = L('decor')

RULES = {
    'markup_scope': 'day_only',   # priceDays 태그 인상이 그날만인지(day_only) 이후 계속인지(persist)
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
    return {'label': item['label'], 'bread': bread, 'layers': layers, 'toast': item['toast'],
            'press': item['press'], 'cut': item['cut'], 'pack': item['pack'], 'menu': item['menu']}

FIELDS = ['label', 'bread', 'layers', 'toast', 'press', 'cut', 'pack']
def field_ok(f, want, got, day):
    if f == 'pack' and want['pack'] == '선택':
        return got['pack'] in ('즉석', '도시락')
    if f == 'layers' and want['layers'] is None:
        ls = got['layers']
        return 1 <= len(ls) <= B['limit'] and all(ING[l]['day'] <= day and ING[l]['kind'] != '빵' for l in ls)
    return want[f] == got[f]

def judge(wants, gots, day):
    if len(wants) != len(gots):
        return False, ('count', len(wants), len(gots))
    best = None
    for perm in itertools.permutations(range(len(gots))):
        mism = sum(not field_ok(f, w, gots[p], day) for w, p in zip(wants, perm) for f in FIELDS)
        if best is None or mism < best[0]:
            best = (mism, perm)
    if best[0] == 0:
        return True, None
    for f in FIELDS:
        for k, (w, p) in enumerate(zip(wants, best[1])):
            if not field_ok(f, w, gots[p], day):
                return False, (f, k, w[f], gots[p][f])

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
    if RULES['markup_scope'] == 'day_only':
        t = B['priceDays'].get(str(day))
        return {t} if t else set()
    return {t for d, t in B['priceDays'].items() if int(d) <= day}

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
