// 검토안(review/queue) 비교판: 본편 하루 영업에 '도착'과 '다음 손님 몫 선조리'만 얹는다.
// 순번·판정·정산은 본편 DaySession 그대로다. 조건 A는 표시만 없는 본편, B는 줄이 보이고, C는 지정 장면에서 선조리가 열린다.
import { DaySession } from '../core/session.js';
import { Kitchen } from '../core/kitchen.js';

class QueueKitchen extends Kitchen {
  preCount() {
    return [...this.griddle, ...this.tray].filter((p) => p && p.pre === 'next').length;
  }
  // 다음 손님 몫 빵을 철판 빈 칸에 올린다.
  drawNext(ing, slot) {
    if (!this.preOpen()) return this.fail('지금은 다음 손님 몫을 올릴 수 없어요');
    if (this.griddle[slot]) return this.fail('철판 칸이 차 있어요');
    if (this.preCount() >= this.preMax) return this.fail(`다음 손님 몫은 ${this.preMax}장까지`);
    const p = this.makePart(ing);
    p.pre = 'next';
    const c = this.drawNextFn(ing);
    this.griddle[slot] = p;
    return { ok: true, part: p, cost: c.cost };
  }
  canStack(slot, p) {
    if (p.pre === 'next') return this.fail('다음 손님 몫이라 지금 주문에는 쓰지 않아요');
    return super.canStack(slot, p);
  }
}

export class QueueSession extends DaySession {
  /** o: DaySession 옵션 + { condition: 'A'|'B'|'C', queue: queue.json } */
  constructor(rules, o) {
    super(rules, o);
    this.q = {
      condition: o.condition, gapMs: o.queue.gapS * 1000, pre: o.queue.precook,
      clock: 0, // 조리 경과 + 도착까지 건너뛴 시간. 읽기·결과·정지 중에는 흐르지 않는다.
      announced: 1, waits: [], carry: null, pending: { cost: 0, draws: [] },
      stats: { opportunity: false, placed: 0, used: 0 },
    };
  }

  openDoor() {
    super.openDoor();
    if (this.bookingJob) throw new Error('예약이 있는 날은 이 비교판의 범위 밖');
  }

  arriveAt(i) { return i * this.q.gapMs; }

  // 도착했지만 아직 차례가 아닌 손님
  waiting() {
    const out = [];
    for (let i = this.idx + 1; i < this.jobs.length; i++) if (this.arriveAt(i) <= this.q.clock) out.push(this.jobs[i]);
    return out;
  }

  beginJob() {
    const q = this.q, i = this.idx;
    q.waits[i] = Math.max(0, q.clock - this.arriveAt(i));
    // 다음 사람이 아직 없으면 도착 시각으로 건너뛴다. 기다리는 화면을 만들지 않는다.
    if (q.clock < this.arriveAt(i)) q.clock = this.arriveAt(i);
    q.announced = Math.max(q.announced, i + 1);
    super.beginJob();
  }

  advance(dt) {
    const before = this.gameMs;
    super.advance(dt);
    this.q.clock += this.gameMs - before;
    this.tick();
  }

  tick() {
    if (this.phase !== 'service') return;
    const q = this.q;
    let n = 0;
    while (n < this.jobs.length && this.arriveAt(n) <= q.clock) n++;
    if (n > q.announced) {
      const first = q.announced;
      q.announced = n;
      if (q.condition !== 'A') for (let i = first; i < n; i++) this.notify({ type: 'arrive', job: this.jobs[i] });
    }
    if (!q.stats.opportunity && this.preOpen()) q.stats.opportunity = true;
  }

  // 선조리가 열리는 때: 지정한 주문의 제품이 식힘망에 있고, 지정한 다음 손님이 기본 빵 주문으로 실제 기다리는 동안.
  preOpen() {
    const s = this.state, p = this.q.pre;
    if (this.q.condition !== 'C' || !s || s.phase !== 'cooking' || s.job.key !== p.from) return false;
    const next = this.jobs[this.idx + 1];
    if (!next || next.key !== p.to || this.arriveAt(this.idx + 1) > this.q.clock) return false;
    if (!next.wants.every((w) => w.bread === this.r.extra.plainBread)) return false;
    const k = s.kitchen;
    return k.rack.some(Boolean) && k.asm.every((x) => x === null);
  }

  openKitchen(restoring = false) {
    super.openKitchen(restoring);
    const s = this.state, k = s.kitchen, q = this.q;
    // 본편이 만든 작업대에 선조리 동작만 더한다.
    Object.setPrototypeOf(k, QueueKitchen.prototype);
    k.preMax = q.pre.max;
    k.preOpen = () => this.preOpen();
    k.drawNextFn = (ing) => {
      const c = this.r.drawCost(ing, this.day, this.free);
      this.ledger.draws += c.cost;
      q.pending.cost += c.cost;
      q.pending.draws.push(`${ing}:${c.cost}`);
      q.stats.placed += 1;
      return c;
    };
    if (restoring || !q.carry || s.job.key !== q.pre.to) return;
    // 앞 주문에서 넘어온 빵을 같은 칸과 트레이에 되돌려 이어서 굽는다. 원가는 이 주문에 붙인다.
    for (const { slot, part } of q.carry.griddle) { part.pre = 'mine'; k.griddle[slot] = part; }
    for (const part of q.carry.tray) { part.pre = 'mine'; k.tray.push(part); }
    s.drawCost += q.carry.cost;
    s.draws.push(...q.carry.draws);
    s.preCarried = q.carry.griddle.length + q.carry.tray.length;
    q.carry = null;
  }

  route(src, dst, meta = {}) {
    if (src.type !== 'next') {
      const res = super.route(src, dst, meta);
      this.tick();
      return res;
    }
    const s = this.state;
    if (!s || s.phase !== 'cooking') return { ok: false, err: '조리 중이 아님' };
    const res = dst.area === 'griddle' ? s.kitchen.drawNext(src.ing, dst.slot) : { ok: false, err: '다음 손님 몫은 철판 빈 칸에 올려요' };
    this.logAction('선조리', `${src.ing}>${dst.area}${dst.slot !== undefined ? ':' + dst.slot : ''}`, res, meta);
    this.notify({ type: 'kitchen', src: { type: 'bin', ing: src.ing }, dst, res });
    return res;
  }

  finish(kind, judged = null) {
    const s = this.state, k = s.kitchen, q = this.q;
    let spend = 0;
    if (k) {
      if (s.job.key === q.pre.to) {
        q.stats.used = k.bags.filter(Boolean)
          .reduce((n, b) => n + [b.stack.bottom, b.stack.top].filter((p) => p.pre === 'mine').length, 0);
      }
      // 다음 몫으로 표시한 빵과 그 익힘만 남긴다. 나머지는 본편대로 이 주문과 함께 치운다.
      const griddle = [], tray = [];
      k.griddle.forEach((p, i) => { if (p?.pre === 'next') { griddle.push({ slot: i, part: p }); k.griddle[i] = null; } });
      k.tray = k.tray.filter((p) => (p.pre === 'next' ? (tray.push(p), false) : true));
      spend = q.pending.cost;
      if (griddle.length + tray.length) q.carry = { griddle, tray, cost: q.pending.cost, draws: q.pending.draws };
      q.pending = { cost: 0, draws: [] };
    }
    // 결과 알림이 나가기 전에 채워 둔다.
    s.preSpend = spend;
    s.preKept = q.carry && s.job.key === q.pre.from ? q.carry.griddle.length + q.carry.tray.length : 0;
    super.finish(kind, judged);
  }

  queueStats() {
    const q = this.q, st = q.stats;
    const waits = q.waits.map((w) => w / 1000);
    const pair = this.results.filter((x) => x.job.key === q.pre.from || x.job.key === q.pre.to);
    return {
      condition: q.condition, gapS: q.gapMs / 1000, waits,
      waited: waits.filter((w) => w > 0).length, maxWait: Math.max(0, ...waits),
      opportunity: st.opportunity, chose: st.placed > 0, placed: st.placed, used: st.used, wasted: st.placed - st.used,
      pairCookS: pair.reduce((s, x) => s + x.elapsed, 0) / 1000,
    };
  }
}
