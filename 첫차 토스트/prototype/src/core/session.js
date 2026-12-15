// 하루 영업 상태 기계: 준비 → 손님 순번(홀·예약) → 정산.
// 시간: gameMs(정수 ms)는 조리 중에만 흐른다. 실제 시각은 now()로 기록만 한다.
import { Kitchen } from './kitchen.js';
import { faultText } from './format.js';

export function initialCarry(rules, day, assume = {}) {
  // 원하는 날에 바로 들어갈 때의 이전 상태 가정.
  const hits = {};
  if (assume.priorHits === 'all') {
    // 이전 날짜의 홀 방문이 모두 정답이었다고 가정 (첫 회차 순서)
    for (const d of rules.DAYS) {
      if (d >= day) break;
      for (const k of rules.visits(d)) {
        const p = rules.ORD[k].person;
        hits[p] = (hits[p] || 0) + 1;
      }
    }
  }
  const choices = {};
  if (assume.choice === 0 || assume.choice === 1) {
    for (const t of rules.data.threads) t.choices.forEach((ch, ci) => {
      if (ch.day < day) choices[`${t.person}:${ci}`] = assume.choice;
    });
  }
  return {
    cash: assume.cash ?? rules.B.start,
    prevStars: assume.prevStars ?? null,
    hits,
    shiftCount: assume.shiftCount ?? 0,
    choices,
    choicePolicy: assume.choice ?? null,
  };
}

export class DaySession {
  constructor(rules, o) {
    this.r = rules;
    this.B = rules.B;
    this.day = o.day;
    this.cal = rules.CAL[o.day];
    this.carry = structuredClone(o.carry);
    this.perk = { time: 0, stock: 0, rent: 0, ...(o.perk || {}) };
    this.dirty = !!o.dirty;
    this.tools = o.tools || [];
    this.rec = o.recorder;
    this.now = o.now || (() => performance.now());
    this.jobsOverride = o.jobsOverride || null;
    this.phase = 'morning';
    this.prepIng = null;
    this.house = o.house ? structuredClone(o.house) : rules.defaultHouse();
    this.gameMs = 0;
    this.paused = new Set();
    this.morningReal = this.now();
    this.ledger = { revenue: 0, tips: 0, insight: 0, pickupPay: 0, refunds: 0, draws: 0 };
    this.results = [];
    this.seq = 0;
    this.listeners = new Set();
    this.stepsOpen = new Set(Object.entries(rules.stepUnlock).filter(([, d]) => d <= o.day).map(([s]) => s));
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  notify(evt) { for (const f of this.listeners) f(evt); }

  // ---------- 준비 ----------
  setPrep(ing) {
    if (this.phase !== 'morning') return;
    this.prepIng = ing || null;
  }
  houseEditable() { return this.day >= this.B.houseDay; }
  setHouse(h) {
    if (this.phase !== 'morning' || !this.houseEditable()) return;
    this.house = { bread: h.bread, layers: [...h.layers] };
  }

  openDoor() {
    if (this.phase !== 'morning') throw new Error('이미 영업 중');
    this.phase = 'service';
    this.doorReal = this.now();
    this.free = {};
    if (this.prepIng) this.free[this.prepIng] = this.B.prep + (this.perk.stock || 0);
    const keys = this.jobsOverride || this.r.visits(this.day);
    this.jobs = keys.map((k) => this.mkJob(k, 'hall'));
    const b = this.jobsOverride ? null : this.r.BOOK[this.day];
    this.bookingJob = b ? this.mkJob(b.id, 'booking') : null;
    this.bookingDecision = this.bookingJob ? null : 'none';
    this.idx = 0;
    this.bookingLockReal = 0;
    this.pausedRealTotal = 0;
    this.readingRealTotal = 0;
    this.beginJob();
  }

  mkJob(key, type) {
    const order = this.r.ORD[key];
    const { items, reply, echo } = this.r.compose(order, this.carry.choices);
    const wants = items.map((i) => this.r.normalize(i, this.day, this.house));
    const alts = this.r.alternateWants(key, items, this.day, this.house);
    const bill = wants.reduce((s, w) => s + this.r.price(w, this.day), 0);
    return { key, type, order, items, wants, alts, reply, echo, bill, n: wants.length, name: this.r.personName(order) };
  }

  get cur() { return this.state; }

  beginJob() {
    const job = this.jobs[this.idx];
    this.state = {
      job, no: this.idx + 1,
      phase: job.type === 'hall' ? 'reading' : 'bookingWait',
      asked: false, askPendingMs: 0, elapsed: 0, kitchen: null, shift: null,
      beginReal: this.now(), acceptReal: null, pausedReal: 0, actions: 0, draws: [], drawCost: 0,
      lastActReal: this.now(), lastActGame: 0, result: null,
    };
    this.notify({ type: 'job' });
  }

  needsBookingDecision() {
    return this.phase === 'service' && this.idx === 0 && this.bookingDecision === null && this.state.phase === 'reading';
  }

  isShiftOrder() {
    const s = this.cal.shift;
    return !!(s && this.state.job.type === 'hall' && s.order === this.state.job.key);
  }

  decideBooking(accept, meta = {}) {
    if (!this.needsBookingDecision()) return { ok: false, err: '예약 결정 시점이 아님' };
    this.bookingDecision = accept ? 'accepted' : 'rejected';
    if (accept) {
      this.ledger.revenue += this.bookingJob.bill;
      this.jobs.splice(1, 0, this.bookingJob);
    }
    this.logAction(accept ? '예약수락' : '예약거절', this.bookingJob.key, { ok: true }, meta);
    this.notify({ type: 'booking' });
    return { ok: true };
  }

  // ---------- 시간 ----------
  setPaused(reason, on) {
    const was = this.paused.size > 0;
    if (on) this.paused.add(reason); else this.paused.delete(reason);
    const is = this.paused.size > 0;
    if (!was && is) this.pauseStartReal = this.now();
    if (was && !is && this.pauseStartReal !== undefined) {
      const d = this.now() - this.pauseStartReal;
      this.pausedRealTotal += d;
      if (this.state) this.state.pausedReal += d;
      if (reason === 'reading' || reason === 'notebook') this.readingRealTotal += d;
    }
  }

  limitMs() { return this.r.pickupLimit(this.tools) * 1000; }

  advance(dt) {
    const s = this.state;
    if (!s || s.phase !== 'cooking' || this.paused.size) return;
    dt = Math.max(0, Math.round(dt));
    if (s.job.type === 'booking') {
      // 기한을 넘는 순간에 만료. 같은 순간 전달은 성공.
      const left = this.limitMs() - s.elapsed;
      if (dt > left) {
        const step = Math.max(0, left);
        s.kitchen.advance(step); s.elapsed += step; this.gameMs += step;
        const rest = dt - step;
        s.kitchen.advance(rest); s.elapsed += rest; this.gameMs += rest;
        this.finish('만료');
        return;
      }
    }
    s.kitchen.advance(dt);
    s.elapsed += dt;
    this.gameMs += dt;
  }

  // ---------- 접수 ----------
  ask(meta = {}) {
    const s = this.state;
    if (!s || s.phase === 'done') return { ok: false, err: '지금은 물을 수 없음' };
    if (!s.asked) {
      s.asked = true;
      const ms = this.B.ask * 1000;
      if (s.phase === 'cooking') s.elapsed += ms; else s.askPendingMs = ms;
      this.logAction('되묻기', s.job.key, { ok: true }, meta);
      if (s.phase === 'cooking' && s.job.type === 'booking' && s.elapsed > this.limitMs()) this.finish('만료');
    }
    this.notify({ type: 'ask' });
    return { ok: true, hint: s.job.order.hint };
  }

  openKitchen(restoring = false) {
    const s = this.state;
    s.kitchen = new Kitchen(this.r, {
      day: this.day, nProducts: s.job.n,
      ventMs: Math.round(this.r.ventSeconds(this.day, { dirty: this.dirty, tools: this.tools }) * 1000),
      stepsOpen: this.stepsOpen,
      draw: (ing) => {
        const c = this.r.drawCost(ing, this.day, this.free);
        this.ledger.draws += c.cost;
        s.drawCost += c.cost;
        s.draws.push(`${ing}:${c.cost}`);
        return c;
      },
    });
    // Restoring callbacks must not reopen a settled order or reset its clock.
    if (restoring) return;
    s.elapsed = s.askPendingMs;
    s.acceptReal = this.now();
    s.lastActReal = s.acceptReal;
    s.lastActGame = s.elapsed;
    s.phase = 'cooking';
  }

  accept({ shift = false } = {}, meta = {}) {
    const s = this.state;
    if (s.phase !== 'reading') return { ok: false, err: '수락할 차례가 아님' };
    if (this.needsBookingDecision()) return { ok: false, err: '예약 결정을 먼저 해요' };
    s.shift = this.isShiftOrder() ? !!shift : null;
    this.readingRealTotal += this.now() - s.beginReal;
    this.ledger.revenue += s.job.bill;
    this.openKitchen();
    this.logAction('수락', s.job.key, { ok: true }, meta, s.shift === null ? '' : s.shift ? '교대 맡기' : '직접 수령');
    this.notify({ type: 'accept' });
    return { ok: true };
  }

  startBooking(meta = {}) {
    const s = this.state;
    if (s.phase !== 'bookingWait') return { ok: false, err: '예약 차례가 아님' };
    s.waitReal = this.now() - s.beginReal;
    this.openKitchen();
    this.logAction('예약조리시작', s.job.key, { ok: true }, meta);
    if (s.elapsed > this.limitMs()) this.finish('만료');
    this.notify({ type: 'accept' });
    return { ok: true };
  }

  // ---------- 조리 동작 ----------
  route(src, dst, meta = {}) {
    const s = this.state;
    if (!s || s.phase !== 'cooking') return { ok: false, err: '조리 중이 아님' };
    const k = s.kitchen;
    let name, target, res;
    const dname = dst.area + (dst.slot !== undefined ? ':' + dst.slot : '');
    if (dst.area === 'trash') {
      name = '폐기';
      const ref = { grid: { area: 'griddle', slot: src.slot }, prep: { area: 'prep' }, tray: { area: 'tray', uid: src.uid },
        prod: { area: 'asm', slot: src.slot }, rack: { area: 'rack', slot: src.slot }, bag: { area: 'bag', slot: src.slot } }[src.type];
      target = src.type;
      res = ref ? k.discard(ref) : { ok: false, err: '버릴 수 없음' };
    } else if (src.type === 'bin') {
      name = '인출'; target = `${src.ing}>${dname}`;
      res = k.draw(src.ing, dst);
    } else if (src.type === 'grid') {
      name = '건지기'; target = `grid:${src.slot}>${dname}`;
      res = (dst.area === 'tray' || dst.area === 'asm') ? k.take(src.slot, dst) : { ok: false, err: '놓을 수 없는 곳' };
      if (res.ok) this.logCook('건지기', res.part, res.cook, meta);
    } else if (src.type === 'prep') {
      name = '창틀옮기기'; target = `prep>${dname}`;
      res = dst.area === 'griddle' ? k.prepToGriddle(dst.slot) : { ok: false, err: '창을 낸 빵은 철판으로' };
    } else if (src.type === 'tray') {
      name = '쌓기'; target = `tray>${dname}`;
      res = k.move(src.uid, dst);
    } else if (src.type === 'prod') {
      if (dst.area === 'bags') { name = '즉석포장'; res = k.packNow(src.slot); }
      else if (dst.area === 'rack') { name = '식힘망'; res = k.toRack(src.slot); }
      else { name = '제품이동'; res = { ok: false, err: '봉투 칸이나 식힘망으로 옮겨요' }; }
      target = `asm:${src.slot}>${dname}`;
    } else if (src.type === 'rack') {
      name = '망회수'; target = `rack:${src.slot}`;
      res = dst.area === 'asm' ? k.unrack(src.slot) : { ok: false, err: '조립 칸으로 회수해요' };
    } else {
      name = '이동'; target = `${src.type}>${dname}`; res = { ok: false, err: '놓을 수 없음' };
    }
    this.logAction(name, target, res, meta, res.role || '');
    this.notify({ type: 'kitchen', src,dst,res });
    return res;
  }

  tap(op, arg, meta = {}) {
    const s = this.state;
    if (!s || s.phase !== 'cooking') return { ok: false, err: '조리 중이 아님' };
    const k = s.kitchen;
    let res, name = op;
    switch (op) {
      case '뒤집기': res = k.flip(arg); if (res.ok) this.logCook('뒤집기', res.part, res.cook, meta); break;
      case '건지기': res = k.take(arg, { area: 'tray' }); if (res.ok) this.logCook('건지기', res.part, res.cook, meta); break;
      case '되돌리기': res = k.unstack(arg); break;
      case '귀떼기': res = k.trim(arg); break;
      case '누르기': res = k.press(arg); break;
      case '따로싸기': res = k.wrap(arg); break;
      case '자르기:세로': name = '자르기'; res = k.cut(arg, '세로'); break;
      case '자르기:사선': name = '자르기'; res = k.cut(arg, '사선'); break;
      case '즉석포장': res = k.packNow(arg); break;
      case '식힘망': res = k.toRack(arg); break;
      case '망회수': res = k.unrack(arg); break;
      case '라벨': res = k.label(arg); break;
      default: res = { ok: false, err: '알 수 없는 동작' };
    }
    this.logAction(name, `${op}:${arg}`, res, meta, res.label || '');
    this.notify({ type: 'kitchen', op,arg,res });
    return res;
  }

  // ---------- 전달·취소 ----------
  deliver(force = false, meta = {}) {
    const s = this.state;
    if (!s || s.phase !== 'cooking') return { ok: false, err: '조리 중이 아님' };
    const specs = s.kitchen.bagSpecs();
    if (specs.length < s.job.n && !force) return { ok: false, needConfirm: true, have: specs.length, want: s.job.n };
    this.logAction(s.job.type === 'booking' ? '예약전달' : '건네기', s.job.key, { ok: true }, meta, `${specs.length}/${s.job.n}`);
    const j = this.r.judge(s.job.wants, specs, this.day, s.job.alts);
    s.submitted = specs;
    this.finish(j.ok ? '정답' : '오답', j);
    return { ok: true };
  }

  cancel(meta = {}) {
    const s = this.state;
    if (!s || !['cooking', 'bookingWait', 'reading'].includes(s.phase)) return { ok: false, err: '취소할 수 없음' };
    if (s.phase === 'reading') return { ok: false, err: '수락 전에는 취소가 없어요' };
    this.logAction('주문취소', s.job.key, { ok: true }, meta);
    this.finish('취소');
    return { ok: true };
  }

  finish(kind, judged = null) {
    const s = this.state, job = s.job, B = this.B, r = this.r;
    const endReal = this.now();
    const res = { kind, judged, tip: 0, memberTip: 0, refund: 0, insight: 0, pickupPay: 0, stars: null, timing: '', line: '', faultText: '' };
    const elapsedS = s.elapsed / 1000;
    if (s.kitchen) { res.unused = s.kitchen.leftoverUnits(); res.discarded = s.kitchen.waste; } else { res.unused = 0; res.discarded = 0; }
    const works = !!this.cal.works;
    if (job.type === 'hall') {
      const person = job.order.person;
      const hits = this.carry.hits[person] || 0;
      const th = r.thresholds(job.n, hits, this.perk.time || 0, this.tools);
      res.quick = th.quick; res.late = th.late;
      if (kind === '정답') {
        res.timing = elapsedS <= th.quick ? '빠름' : elapsedS <= th.late ? '보통' : '지각';
        if (res.timing === '지각') res.refund = r.rnd(job.bill * B.lateRate);
        const mult = res.timing === '빠름' ? 1 : res.timing === '보통' ? B.half : 0;
        if (s.shift) {
          this.carry.shiftCount += 1;
        } else {
          res.tip = r.rnd(job.bill * B.rate * mult);
          if (hits >= B.sealGoal && res.timing !== '지각') res.memberTip = B.memberTip;
        }
        if (!s.asked && !s.revealed) res.insight = B.insight;
        res.stars = res.timing === '빠름' ? B.stars[2] : B.stars[1];
        this.carry.hits[person] = hits + 1;
        res.line = res.timing === '지각' ? r.data.voice.late : job.order.thanks;
      } else {
        res.refund = job.bill;
        res.stars = B.stars[0];
        res.timing = kind === '취소' ? '' : (elapsedS <= th.quick ? '빠름' : elapsedS <= th.late ? '보통' : '지각');
        res.line = kind === '취소' ? r.data.voice.skip : '';
      }
      if (s.shift !== null) res.shiftLine = s.shift ? (kind === '정답' ? r.data.voice.shiftOK : r.data.voice.shiftMiss) : '';
    } else {
      res.limit = r.pickupLimit(this.tools);
      if (kind === '정답') {
        res.pickupPay = B.pickupPay;
        res.line = works ? r.data.voice.roadOK : r.data.voice.pickupOK;
        res.timing = '기한내';
      } else {
        res.refund = job.bill;
        res.line = works ? r.data.voice.roadMiss : r.data.voice.pickupMiss;
        res.timing = kind === '만료' ? '만료' : '';
      }
    }
    if (judged && !judged.ok) res.faultText = faultText(r, judged.fault);
    if (kind === '취소') res.faultText = '주문 취소';
    this.ledger.tips += res.tip + res.memberTip;
    this.ledger.refunds += res.refund;
    this.ledger.insight += res.insight;
    this.ledger.pickupPay += res.pickupPay;
    s.result = res;
    s.phase = 'done';
    s.endReal = endReal;
    if (job.type === 'booking') this.bookingLockReal += endReal - s.beginReal;
    this.results.push({ job, res, asked: s.asked, revealed: !!s.revealed, elapsed: s.elapsed, shift: s.shift, submitted: s.submitted || [], draws: [...s.draws] });
    this.rec?.row('orders', {
      day: this.day, job_no: s.no, order_id: job.key, job_type: job.type, person: job.order.person, name: job.name,
      products: job.n, menus: job.items.map((i) => i.menu).join('+'),
      read_real_s: job.type === 'hall' ? ((s.acceptReal ?? endReal) - s.beginReal) / 1000 : '',
      wait_real_s: job.type === 'booking' ? (s.waitReal ?? endReal - s.beginReal) / 1000 : '',
      elapsed_game_s: elapsedS, cook_real_s: s.acceptReal !== null ? (endReal - s.acceptReal) / 1000 : '',
      paused_real_s: s.pausedReal / 1000, ask_used: s.asked,
      quick_s: res.quick ?? '', late_s: res.late ?? '', limit_s: res.limit ?? '',
      timing: res.timing, result: kind, reading: judged?.ok ? (judged.reading === 0 ? '기본' : '대체') : '',
      fault_field: judged && !judged.ok ? judged.fault.field : '', fault_text: res.faultText,
      stars: res.stars ?? '', bill: job.bill, tip: res.tip, member_tip: res.memberTip, refund: res.refund, insight: res.insight,
      pickup_pay: res.pickupPay, draw_cost: s.drawCost, draws: s.draws.join(' '), discarded_units: res.discarded,
      unused_units: res.unused, shift: s.shift === null ? '' : s.shift ? '맡김' : '직접', actions: s.actions,
    });
    this.notify({ type: 'result' });
  }

  next() {
    if (this.state.phase !== 'done') return { ok: false, err: '결과 확인 전' };
    this.idx += 1;
    if (this.idx < this.jobs.length) this.beginJob();
    else this.settle();
    return { ok: true };
  }

  // ---------- 정산 ----------
  settle() {
    const B = this.B, r = this.r;
    const halls = this.results.filter((x) => x.job.type === 'hall');
    const stars = halls.map((x) => x.res.stars);
    const avg = stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : null;
    let rent = B.rent;
    if (this.carry.prevStars !== null && this.carry.prevStars >= B.starsCut) rent -= B.discount;
    rent = Math.max(0, rent - (this.perk.rent || 0));
    const L = this.ledger;
    const net = L.revenue + L.tips + L.insight + L.pickupPay - L.refunds - L.draws - rent;
    let cash = this.carry.cash + net, relief = 0;
    if (cash <= 0) { relief = B.relief - cash; cash = B.relief; }
    // 후기: 별이 가장 낮은 홀(동점은 먼저 온 사람)
    let review = '';
    if (halls.length) {
      let w = halls[0];
      for (const h of halls) if (h.res.stars < w.res.stars) w = h;
      const V = r.data.voice;
      const si = B.stars.indexOf(w.res.stars);
      const moods = V.mood[si];
      review = `${w.job.name}: ${V.review[this.day - 1] ?? ''} ${moods[(this.day - 1) % moods.length]}`;
      const t = r.THR[w.job.order.person];
      if (t) review += ' ' + (w.res.kind === '정답' ? t.reviewOK : t.reviewMiss);
      if (w.res.kind !== '정답') review += ` (${w.res.faultText || w.res.kind})`;
    }
    const endReal = this.now();
    this.summary = {
      day: this.day, rent, net, cash, relief, avg, review, ...L,
      correct: halls.filter((x) => x.res.kind === '정답').length,
      quick: halls.filter((x) => x.res.kind === '정답' && x.res.timing === '빠름').length,
      normal: halls.filter((x) => x.res.kind === '정답' && x.res.timing === '보통').length,
      late: halls.filter((x) => x.res.kind === '정답' && x.res.timing === '지각').length,
      failed: halls.filter((x) => x.res.kind !== '정답').length,
      halls: halls.length, booking: this.bookingDecision,
      bookingResult: this.results.find((x) => x.job.type === 'booking')?.res.kind ?? '',
      dayReal: (endReal - this.morningReal) / 1000, serviceReal: (endReal - this.doorReal) / 1000, gameS: this.gameMs / 1000,
    };
    this.rec?.row('days', {
      day: this.day, chapter: this.cal.chapter, works: !!this.cal.works, hall_orders: halls.length,
      hall_products: halls.reduce((s, x) => s + x.job.n, 0),
      booking: this.bookingDecision === 'none' ? '' : `${this.bookingDecision}${this.summary.bookingResult ? ':' + this.summary.bookingResult : ''}`,
      booking_products: this.bookingJob ? this.bookingJob.n : '',
      day_real_s: this.summary.dayReal, service_real_s: this.summary.serviceReal, game_s: this.summary.gameS,
      paused_real_s: this.pausedRealTotal / 1000, reading_real_s: this.readingRealTotal / 1000,
      booking_lock_real_s: this.bookingLockReal / 1000,
      correct: this.summary.correct, quick: this.summary.quick, normal: this.summary.normal, late: this.summary.late,
      failed: this.summary.failed, avg_stars: avg ?? '', revenue: L.revenue, tips: L.tips, insight: L.insight,
      pickup_pay: L.pickupPay, refunds: L.refunds, draws: L.draws, rent, net, cash_end: cash, relief, review,
    });
    this.phase = 'settled';
    this.carryOut = { ...this.carry, cash, prevStars: avg, hits: { ...this.carry.hits } };
    // 다음 날 회신을 위해 오늘 선택일인 단골의 선택을 정책대로 채운다(이야기 선택 화면은 범위 밖).
    if (this.carry.choicePolicy === 0 || this.carry.choicePolicy === 1) {
      for (const t of r.data.threads) t.choices.forEach((ch, ci) => {
        if (ch.day === this.day) this.carryOut.choices[`${t.person}:${ci}`] = this.carry.choicePolicy;
      });
    }
    this.notify({ type: 'settled' });
    return this.summary;
  }

  // ---------- 기록 ----------
  logAction(name, target, res, meta = {}, detail = '') {
    const s = this.state;
    const realNow = this.now();
    const gameNow = s ? s.elapsed : 0;
    if (s) s.actions += 1;
    this.rec?.row('actions', {
      day: this.day, seq: ++this.seq, job_no: s?.no ?? '', order_id: s?.job.key ?? '', job_type: s?.job.type ?? '',
      action: name, target, ok: !!res.ok, error: res.ok ? '' : res.err || '',
      game_s: gameNow / 1000, real_s: this.doorReal !== undefined ? (realNow - this.doorReal) / 1000 : '',
      gap_real_s: s ? (realNow - s.lastActReal) / 1000 : '', gap_game_s: s ? (gameNow - s.lastActGame) / 1000 : '',
      drag_ms: meta.dragMs ?? '', input: meta.input ?? '', detail,
    });
    if (s) { s.lastActReal = realNow; s.lastActGame = gameNow; }
  }

  // 굽기 반응: 알맞은 순간(목표 눈금 진입)과 실제 조작 순간의 차이
  logCook(action, part, cook, meta = {}) {
    const B = this.B, s = this.state;
    const ing = part.ing;
    let row;
    if (part.kind === 'bread') {
      const wants = s.job.wants.map((w) => w.toast);
      const target = wants.length && wants.every((t) => t === '바삭') ? '바삭' : '보통';
      const tS = target === '바삭' ? B.crisp : B.face;
      const h = cook.heat / 1000;
      row = { kind: 'bread', face: cook.face === 0 ? '앞' : '뒤', target, target_s: tS, heat_s: h, delta_s: h - tS,
        delta_normal_s: h - B.face, delta_crisp_s: h - B.crisp, state: this.r.breadFaceState(h) };
    } else if (part.kind === 'pan') {
      const h = cook.heat / 1000;
      row = { kind: 'pan', face: '', target: '판', target_s: B.pan, heat_s: h, delta_s: h - B.pan, delta_normal_s: '', delta_crisp_s: '', state: this.r.panState(h) };
    } else return;
    this.rec?.row('cook', {
      day: this.day, order_id: s.job.key, action, ingredient: ing, ...row,
      game_s: s.elapsed / 1000, real_s: (this.now() - this.doorReal) / 1000, input: meta.input ?? '',
    });
  }
}
