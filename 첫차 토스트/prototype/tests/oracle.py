"""시제품(JS)의 자동 영업 결과를 검수/proto.py 함수로 독립 재계산해 대조한다.
실행: python -X utf8 -B tests/oracle.py   (먼저 node tests/run.mjs)
proto.py는 읽기만 한다(-B로 바이트코드도 쓰지 않음)."""
import json, sys
from pathlib import Path
sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / '검수'))
import proto  # noqa: E402
from proto import B, ORD, normalize, judge, price, draw_cost, thresholds, rnd, pickup_limit, compose  # noqa: E402

fail = 0
def check(cond, msg):
    global fail
    if not cond:
        fail += 1
        if fail <= 30:
            print('  실패:', msg)

def choices_of(d):
    out = {}
    for k, v in d.items():
        p, i = k.split(':')
        out[(p, int(i))] = v
    return out

def norm_items(items, day, house):
    return [normalize(i, day, house) for i in items]

print('A. 60일 자동 영업 재계산')
runs = json.loads((HERE / 'out' / 'oracle.json').read_text('utf8'))['runs']
for run in runs:
    hits = {}
    prev = None
    cash = B['start']
    shift = 0
    for d in run['days']:
        day = d['day']
        house = d['house']
        ch = choices_of(d['startCarry']['choices'])
        free = {d['prep']: B['prep']} if d['prep'] else {}
        revenue = tips = insight = pickup = refunds = draws = 0
        marks = []
        for j in d['jobs']:
            key = j['key']
            items, _ = compose(ORD[key], ch)
            check(items == j['items'], f"{run['name']} {day} {key} 합성")
            wants = norm_items(items, day, house)
            bill = sum(price(w, day) for w in wants)
            check(bill == j['bill'], f"{run['name']} {day} {key} 판매가 {bill} != {j['bill']}")
            for x in j['draws']:
                ing, cost = x.rsplit(':', 1)
                c = draw_cost(ing, day, free)
                check(c == int(cost), f"{run['name']} {day} {key} 인출 {ing} {c} != {cost}")
                draws += c
            ok = j['res']['kind'] == '정답'
            if j['res']['kind'] in ('정답', '오답'):
                pok = judge(wants, j['submitted'], day, key)[0]
                check(pok == ok, f"{run['name']} {day} {key} 판정 proto={pok} js={ok}")
            revenue += bill
            el = j['elapsed'] / 1000
            person = ORD[key]['person']
            if j['type'] == 'booking':
                if ok and el <= pickup_limit(()):
                    pickup += B['pickupPay']
                else:
                    refunds += bill
                continue
            h = hits.get(person, 0)
            quick, late = thresholds(j['n'], h, (), None)
            if not ok:
                refunds += bill
                marks.append(B['stars'][0])
                continue
            timing = '빠름' if el <= quick else '보통' if el <= late else '지각'
            check(timing == j['res']['timing'], f"{run['name']} {day} {key} 시간 {timing} != {j['res']['timing']}")
            if timing == '지각':
                refunds += rnd(bill * B['lateRate'])
            if j['shift']:
                shift += 1
            else:
                t = rnd(bill * B['rate'] * (1 if timing == '빠름' else B['half'] if timing == '보통' else 0))
                t += B['memberTip'] * (h >= B['sealGoal'] and timing != '지각')
                tips += t
            if not j['asked']:
                insight += B['insight']
            marks.append(B['stars'][2 if timing == '빠름' else 1])
            hits[person] = h + 1
        avg = sum(marks) / len(marks)
        rent = max(0, B['rent'] - B['discount'] * (prev is not None and prev >= B['starsCut']))
        net = revenue + tips + insight + pickup - refunds - draws - rent
        cash += net
        if cash <= 0:
            cash = B['relief']
        prev = avg
        s = d['summary']
        for name, a, b in [('매출', revenue, s['revenue']), ('팁', tips, s['tips']), ('눈썰미', insight, s['insight']),
                           ('예약수당', pickup, s['pickupPay']), ('환불', refunds, s['refunds']), ('인출', draws, s['draws']),
                           ('자리세', rent, s['rent']), ('순익', net, s['net']), ('잔액', cash, s['cash'])]:
            check(a == b, f"{run['name']} {day}일 {name} proto={a} js={b}")
    print(f"  {run['name']}: 60일 대조, 최종 잔액 {cash}, 교대 {shift}")

print('B. 판정 변형 제출 대조')
cases = json.loads((HERE / 'out' / 'judge-cases.json').read_text('utf8'))
house = proto.RULES['house_default']
mism = 0
for c in cases:
    items, _ = compose(ORD[c['key']], choices_of(c['choices']))
    wants = norm_items(items, c['day'], house)
    ok, err = judge(wants, c['gots'], c['day'], c['key'])
    field = None if ok else err[0]
    if ok != c['ok'] or field != c['field']:
        mism += 1
        check(False, f"{c['key']} {c['name']} proto=({ok},{field}) js=({c['ok']},{c['field']})")
print(f"  {len(cases)}건 중 불일치 {mism}, 정답 인정 {sum(c['ok'] for c in cases)}")

print('PASS' if not fail else f'FAIL {fail}')
sys.exit(1 if fail else 0)
