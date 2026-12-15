"""시간 민감도. 작성자 검수/proto.py의 판정·주문 합성만 빌려 쓰고 시간식은 여기서 계산한다.
사용: python -X utf8 tm3.py [--h 2 3] [--lag 0 1 2 3] [--choice worst normal]
  h      조작(탭·드래그) 한 번의 초
  lag    굽기 구간(빵 한 면, 판 속 한 묶음)마다 더하는 반응 지연 초
  choice worst = 간판·자유를 판 속 limit층, 선택 포장은 도시락 / normal = 기본 간판, 자유는 한 층
실측값이 생기면 --h, --lag에 넣거나 est()의 항목별 초를 바꿔 다시 돌린다."""
import sys, os, argparse
sys.dont_write_bytecode = True
GAME = os.environ.get('GAME', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '첫차 토스트'))
sys.path.insert(0, os.path.join(GAME, '검수'))
import proto as p
B = p.B
BKID = {b['id'] for b in p.BOOKINGS.values()}

def spec(i, d): return p.normalize(i, d, p.RULES['house_default'])

def est(specs, day, h, lag=0, ask=True, dirty=True, worst=True):
    vent = B['worksVent'] if p.CAL[day]['works'] else B['vent']
    vent = vent + B['repairPenalty'] * dirty
    total = B['ask'] * ask + h
    for s in specs:
        layers = p.sample(s)['layers']
        if worst and s['menu'] in ('우리집', '자유'): layers = ['달걀'] * B['limit']
        heat = sum(p.ING[g]['kind'] == '판' for g in layers)
        crisp = s['toast'] == '바삭'
        dwell = max(B['crisp' if crisp else 'face'], 2 * h) + lag
        total += 2 * h + 2 * dwell
        for j in range(0, heat, 2):
            stagger = min(2, heat - j) * h
            total += stagger + max(B['pan'], stagger) + lag
        total += h * (2 + len(layers) + s['press'] + (s['cut'] != '통') + len(s['steps']) + (s['label'] != '무표') + 1)
        if s['pack'] == '도시락' or (worst and s['pack'] == '선택'): total += vent
    return total

def sweep(h, lag, worst):
    late, over, slow, n, mh, mb = [], [], 0, 0, 1e9, 1e9
    for d in range(1, 61):
        for k in p.jobs(d):
            for items in p.variants(k):
                t = est([spec(i, d) for i in items], d, h, lag, worst=worst)
                if k in BKID:
                    mb = min(mb, p.pickup_limit() - t)
                    if t > p.pickup_limit(): over.append((d, k, t))
                else:
                    q, l = p.thresholds(len(items), 0); n += 1
                    mh = min(mh, l - t); slow += t > q
                    if t > l: late.append((d, k, t))
    return late, over, slow, n, mh, mb

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--h', type=float, nargs='+', default=[2, 3])
    ap.add_argument('--lag', type=float, nargs='+', default=[0, 1, 2, 3])
    ap.add_argument('--choice', nargs='+', default=['worst', 'normal'])
    a = ap.parse_args()
    for c in a.choice:
        for h in a.h:
            for lag in a.lag:
                late, over, slow, n, mh, mb = sweep(h, lag, c == 'worst')
                print(f'{c} h={h} lag={lag}: 홀지각 {late} | 예약초과 {over} | 빠름초과 {slow}/{n} | 최소여유 홀 {mh} 예약 {mb}')
    for e in p.L('events'):
        tot = {h: sum(p.estimate([spec(i, e['day']) for i in p.ORD[z]['items']], e['day'], h, event=e['id'], worst=True)
                      for z in e['orders']) for h in a.h}
        print('행사 총시간(작성자 estimate)', e['day'], e['id'], tot, '한도', B['festivalTime'])
