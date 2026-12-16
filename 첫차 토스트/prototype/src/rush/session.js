// 러시 한 구간 실험: 손님이 시각표대로 몰려오고, 큰 철판 한 판을 모든 주문이 같이 쓴다.
// 읽기 화면·결과 창 없이 흐른다. 시간은 정수 ms(게임 시간), DOM 없음.
import { Griddle } from './griddle.js';

const sameSet = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

export class RushSession {
  /**
   * @param rules createRules 결과
   * @param cfg rush.json
   * @param o { paceName, sweep, now(), recorder }
   */
  constructor(rules, cfg, o = {}) {
    this.r = rules;
    this.B = rules.B;
    this.cfg = cfg;
    this.day = cfg.day;
    this.paceName = o.paceName ?? '보통';
    this.sweep = !!o.sweep;
    const factor = cfg.pace[this.paceName];
    if (factor === undefined) throw new Error('알 수 없는 간격 ' + this.paceName);
    this.now = o.now || (() => performance.now());
    this.rec = o.recorder || null;
    this.listeners = new Set();
    this.paused = new Set();
    this.phase = 'ready';
    this.t = 0;
    this.busMs = cfg.busAt * 1000;
    this.ledger = { revenue: 0, tips: 0, draws: 0 };
    this.kitchen = new Griddle(rules, {
      cells: cfg.kitchen.cols * cfg.kitchen.rows,
      bags: cfg.kitchen.bags,
      breads: cfg.breads,
      draw: (ing) => {
        const cost = this.cost(ing);
        this.ledger.draws += cost;
        return { cost };
      },
    });
    this.guests = cfg.guests.map((g, i) => {
      const wants = g.items.map((it) => {
        const m = rules.MEN[it.menu];
        if (!m) throw new Error('알 수 없는 메뉴 ' + it.menu);
        return { menu: it.menu, bread: it.coat ? cfg.coatBread : m.bread, layers: [...m.layers] };
      });
      const n = wants.length;
      return {
        no: i + 1, person: g.person, name: rules.PEOPLE[g.person]?.name ?? g.person, say: g.say, thanks: g.thanks ?? '',
        items: g.items, wants, got: wants.map(() => false), n,
        bill: wants.reduce((s, w) => s + this.price(w), 0),
        quickMs: (cfg.quick + (n - 1) * cfg.perExtra) * 1000,
        atMs: Math.round(g.at * 1000 * factor),
        state: 'coming', slot: null, orderedAt: null, servedAt: null, leaveAt: null,
        result: '', rejects: 0, tip: 0, reaction: null,
      };
    });
    this.counter = Array(cfg.counter).fill(null);
    this.line = [];
    this.seq = 0;
    this.actions = 0;
    this.failed = 0;
    this.rejects = 0;
    this.sweepHits = 0;
    this.gaps = [];
    this.stalls = 0;
    this.pausedRealTotal = 0;
    this.summary = null;
    this.runWritten = false;
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  notify(evt) { for (const f of this.listeners) f(evt); }

  // 입힌 빵은 바탕 빵과 입히는 재료 값을 더한다.
  cost(ing) {
    const food = this.B.food, b = this.cfg.breads[ing];
    return this.r.rnd(b ? food[b.base ?? ing] + (b.adds ? food[b.adds] : 0) : food[ing]);
  }
  price(w) {
    return this.r.rnd(this.B.base + 2 * this.cost(w.bread) + w.layers.reduce((s, l) => s + this.B.food[l], 0));
  }

  // 덮은 토스트의 이름: 속 구성이 같은 메뉴가 있으면 그 이름.
  describe(toast) {
    const menu = this.r.openMenus(this.day).find((m) => sameSet(this.r.MEN[m].layers, toast.layers));
    const coat = toast.bread === this.cfg.coatBread;
    const base = menu ?? (toast.layers.length ? toast.layers.map((l) => this.r.ING[l].name).join('·') : '맨빵');
    return { title: (coat ? '입힌 ' : '') + base, layers: toast.layers, coat };
  }

  // ---------- 시간 ----------
  start() {
    if (this.phase !== 'ready') return;
    this.phase = 'rush';
    this.startReal = this.now();
    this.lastAct = 0;
    this.lastActGame = 0;
    this.process();
  }

  // 멈춘 동안은 흐르지 않는 실제 시계(ms)
  activeReal() {
    const pausing = this.paused.size ? this.now() - this.pauseStartReal : 0;
    return (this.endReal ?? this.now()) - this.startReal - this.pausedRealTotal - (this.endReal ? 0 : pausing);
  }

  setPaused(reason, on) {
    const was = this.paused.size > 0;
    if (on) this.paused.add(reason); else this.paused.delete(reason);
    const is = this.paused.size > 0;
    if (this.phase !== 'rush') return;
    if (!was && is) this.pauseStartReal = this.now();
    if (was && !is) this.pausedRealTotal += this.now() - this.pauseStartReal;
  }

  nextEventIn() {
    let n = this.busMs - this.t;
    for (const g of this.guests) {
      if (g.state === 'coming') n = Math.min(n, g.atMs - this.t);
      if (g.state === 'leaving') n = Math.min(n, g.leaveAt - this.t);
    }
    return Math.max(0, n);
  }

  advance(dt) {
    if (this.phase !== 'rush' || this.paused.size) return;
    dt = Math.max(0, Math.round(dt));
    while (dt > 0 && this.phase === 'rush') {
      const next = this.nextEventIn();
      const step = next > 0 ? Math.min(dt, next) : dt;
      this.kitchen.advance(step);
      this.t += step;
      dt -= step;
      this.process();
    }
  }

  process() {
    for (const g of this.guests) {
      if (g.state === 'coming' && g.atMs <= this.t) { g.state = 'line'; this.line.push(g); }
      if (g.state === 'leaving' && g.leaveAt <= this.t) { g.state = 'gone'; this.counter[g.slot] = null; }
      if (g.reaction && g.reaction.until <= this.t) g.reaction = null;
    }
    for (let i = 0; i < this.counter.length && this.line.length; i++) {
      if (this.counter[i]) continue;
      const g = this.line.shift();
      g.state = 'counter'; g.slot = i; g.orderedAt = this.t;
      this.counter[i] = g;
      this.notify({ type: 'order', guest: g });
    }
    if (this.t >= this.busMs) this.finish('버스');
  }

  waitingCount() {
    return this.guests.filter((g) => g.state === 'line' || g.state === 'counter').length;
  }

  // ---------- 건네기 ----------
  rejectText(w, toast) {
    const k = this.kitchen;
    if (w.bread !== toast.bread) {
      return w.bread === this.cfg.coatBread ? '달걀 입힌 빵으로 부탁했어요.' : '달걀은 입히지 말아 주세요.';
    }
    const list = (ls) => (ls.length ? ls.map((l) => k.nameOf(l)).join('·') : '속 없이');
    return `부탁한 건 ${list(w.layers)}, 받은 건 ${list(toast.layers)}.`;
  }

  give(bagIdx, slot, meta = {}) {
    if (this.phase !== 'rush') return { ok: false, err: '영업 중이 아님' };
    const target = `bag:${bagIdx}>cust:${slot}`;
    const g = this.counter[slot];
    const toast = this.kitchen.bags[bagIdx];
    if (!toast) return this.log('건네기', target, { ok: false, err: '빈 봉투 칸' }, meta);
    if (!g || g.state !== 'counter') return this.log('건네기', target, { ok: false, err: '받을 손님이 없어요' }, meta);
    const open = g.wants.map((w, i) => i).filter((i) => !g.got[i]);
    const hit = open.find((i) => g.wants[i].bread === toast.bread && sameSet(g.wants[i].layers, toast.layers));
    if (hit === undefined) {
      const near = open.find((i) => sameSet(g.wants[i].layers, toast.layers)) ?? open[0];
      const text = this.rejectText(g.wants[near], toast);
      g.rejects += 1;
      this.rejects += 1;
      g.reaction = { kind: 'miss', text, until: this.t + this.cfg.rejectS * 1000 };
      const res = this.log('건네기', target, { ok: false, err: text, rejected: true }, meta, g.person);
      this.notify({ type: 'reject', guest: g, text });
      return res;
    }
    this.kitchen.takeBag(bagIdx);
    g.got[hit] = true;
    const res = { ok: true, guest: g, done: g.got.every(Boolean), toast };
    this.log('건네기', target, res, meta, g.person);
    if (res.done) {
      g.servedAt = this.t;
      g.state = 'leaving';
      g.leaveAt = this.t + this.cfg.leaveS * 1000;
      g.reaction = null;
      const quick = g.servedAt - g.orderedAt <= g.quickMs;
      g.result = quick ? '빠름' : '받음';
      g.tip = quick ? this.r.rnd(g.bill * this.B.rate) : 0;
      this.ledger.revenue += g.bill;
      this.ledger.tips += g.tip;
    }
    this.notify({ type: 'served', guest: g, done: res.done, toast });
    if (this.guests.every((x) => x.servedAt !== null)) this.finish('완료');
    return res;
  }

  // ---------- 조리 동작 ----------
  // src: {type:'bin',ing} | {type:'cell',slot} | {type:'bag',slot}
  // dst: {area:'cell',slot} | {area:'bags'} | {area:'trash'} | {area:'cust',slot}
  route(src, dst, meta = {}) {
    if (this.phase !== 'rush') return { ok: false, err: '영업 중이 아님' };
    if (src.type === 'bag' && dst.area === 'cust') return this.give(src.slot, dst.slot, meta);
    const k = this.kitchen;
    const dname = dst.area + (dst.slot !== undefined ? ':' + dst.slot : '');
    let name, target, res;
    if (dst.area === 'trash') {
      name = '폐기'; target = `${src.type}:${src.slot ?? src.ing}`;
      res = src.type === 'bin' ? { ok: false, err: '버릴 것이 아니에요' } : k.discard(src.type, src.slot);
    } else if (src.type === 'bin') {
      name = '놓기'; target = `${src.ing}>${dname}`;
      res = dst.area === 'cell' ? k.place(src.ing, dst.slot) : { ok: false, err: '철판에 놓아요' };
      if (res.ok) name = res.topped ? '올리기' : '깔기';
    } else if (src.type === 'cell') {
      target = `cell:${src.slot}>${dname}`;
      if (dst.area === 'cell') {
        res = k.move(src.slot, dst.slot);
        name = res.closed ? '덮기' : res.topped ? '올리기' : '옮기기';
      } else if (dst.area === 'bags') { name = '포장'; res = k.pack(src.slot); }
      else { name = '옮기기'; res = { ok: false, err: k.cells[src.slot]?.kind === 'toast' ? '봉투 칸에 먼저 담아요' : '놓을 수 없는 곳' }; }
    } else {
      name = '건네기'; target = `bag:${src.slot}>${dname}`; res = { ok: false, err: '봉투는 손님에게 건네요' };
    }
    this.log(name, target, res, meta);
    this.notify({ type: 'kitchen', name, src, dst, res });
    return res;
  }

  tap(op, slot, meta = {}) {
    if (this.phase !== 'rush') return { ok: false, err: '영업 중이 아님' };
    const res = op === '뒤집기' ? this.kitchen.flip(slot) : { ok: false, err: '알 수 없는 동작' };
    this.log(op, `cell:${slot}`, res, meta);
    this.notify({ type: 'kitchen', name: op, res });
    return res;
  }

  // 쓸기: 끄는 도중 지나간 칸에 같은 동작을 한 번씩. 해당 없는 칸은 실패로 세지 않고 건너뛴다.
  // src: {type:'bin',ing} | {type:'tool',id:'flip'}
  sweepAt(src, slot, meta = {}) {
    if (this.phase !== 'rush' || !this.sweep) return { ok: false, skipped: true };
    const k = this.kitchen;
    const m = { ...meta, input: (meta.input ?? '') + '-sweep' };
    if (src.type === 'tool') {
      if (!k.canFlip(slot).ok) return { ok: false, skipped: true };
      this.sweepHits += 1;
      return this.tap('뒤집기', slot, m);
    }
    if (src.type !== 'bin' || !k.canPlace(src.ing, slot).ok) return { ok: false, skipped: true };
    this.sweepHits += 1;
    return this.route(src, { area: 'cell', slot }, m);
  }

  // ---------- 기록 ----------
  log(name, target, res, meta = {}, detail = '') {
    const real = this.activeReal();
    const gap = real - this.lastAct;
    const waiting = this.waitingCount();
    this.actions += 1;
    if (!res.ok) this.failed += 1;
    if (this.actions > 1) {
      this.gaps.push(gap);
      if (gap > this.cfg.stallS * 1000 && waiting > 0) this.stalls += 1;
    }
    this.rec?.row('rush_actions', {
      pace: this.paceName, sweep: this.sweep, seq: ++this.seq, action: name, target, ok: !!res.ok,
      error: res.ok ? '' : res.err || '',
      game_s: this.t / 1000, real_s: real / 1000, gap_real_s: gap / 1000, gap_game_s: (this.t - this.lastActGame) / 1000,
      waiting, drag_ms: meta.dragMs ?? '', input: meta.input ?? '', detail,
    });
    this.lastAct = real;
    this.lastActGame = this.t;
    return res;
  }

  finish(end) {
    if (this.phase !== 'rush') return;
    if (this.paused.size) this.pausedRealTotal += this.now() - this.pauseStartReal;
    this.endReal = this.now();
    this.phase = 'done';
    const k = this.kitchen;
    for (const g of this.guests) if (g.servedAt === null) g.result = '놓침';
    const sorted = [...this.gaps].sort((a, b) => a - b);
    const pick = (q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] / 1000 : null);
    const L = this.ledger;
    const count = (r) => this.guests.filter((g) => g.result === r).length;
    this.summary = {
      end, pace: this.paceName, sweep: this.sweep, guests: this.guests.length,
      served: count('빠름') + count('받음'), quick: count('빠름'), normal: count('받음'), missed: count('놓침'),
      rejects: this.rejects, waste: k.waste, leftover: k.leftoverUnits(),
      gameS: this.t / 1000, busLeftS: Math.max(0, this.busMs - this.t) / 1000,
      realS: this.activeReal() / 1000, pausedS: this.pausedRealTotal / 1000,
      actions: this.actions, failed: this.failed, sweepHits: this.sweepHits,
      gapMedian: pick(0.5), gapP90: pick(0.9), gapMax: sorted.length ? sorted[sorted.length - 1] / 1000 : null,
      stalls: this.stalls, revenue: L.revenue, tips: L.tips, draws: L.draws, net: L.revenue + L.tips - L.draws,
    };
    for (const g of this.guests) {
      this.rec?.row('rush_guests', {
        pace: this.paceName, sweep: this.sweep, no: g.no, person: g.person, name: g.name,
        menus: g.wants.map((w) => (w.bread === this.cfg.coatBread ? '입힌 ' : '') + w.menu).join('+'),
        products: g.n, arrive_s: g.state === 'coming' ? '' : g.atMs / 1000,
        order_s: g.orderedAt === null ? '' : g.orderedAt / 1000,
        served_s: g.servedAt === null ? '' : g.servedAt / 1000,
        wait_s: g.servedAt === null ? '' : (g.servedAt - g.orderedAt) / 1000,
        quick_s: g.quickMs / 1000, result: g.result, rejects: g.rejects, bill: g.servedAt === null ? 0 : g.bill, tip: g.tip,
      });
    }
    this.notify({ type: 'done', end });
  }

  // 한 판의 요약 행. felt: 플레이어가 고른 체감 점수(없으면 빈칸).
  writeRun(felt = '') {
    if (!this.summary || this.runWritten) return;
    this.runWritten = true;
    const m = this.summary;
    this.rec?.row('rush_runs', {
      pace: m.pace, sweep: m.sweep, end: m.end, guests: m.guests, served: m.served, quick: m.quick, normal: m.normal,
      missed: m.missed, rejects: m.rejects, waste_units: m.waste, leftover_units: m.leftover, game_s: m.gameS,
      bus_left_s: m.busLeftS, real_s: m.realS, paused_real_s: m.pausedS, actions: m.actions, failed_actions: m.failed,
      sweep_hits: m.sweepHits, gap_median_s: m.gapMedian ?? '', gap_p90_s: m.gapP90 ?? '', gap_max_s: m.gapMax ?? '',
      stalls: m.stalls, revenue: m.revenue, tips: m.tips, draws: m.draws, net: m.net, felt,
    });
  }
}
