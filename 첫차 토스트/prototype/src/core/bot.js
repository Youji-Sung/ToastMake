// 자동 입력. 사람이 쓰는 것과 같은 session.route / session.tap 을 부른다.
// 제너레이터가 다음 동작 전까지 기다릴 게임 ms를 내놓고, 구동기가 그만큼 시간을 흘린 뒤 동작한다.
// 한 동작은 handMs가 걸리고, 굽기는 목표 눈금 진입 후 reactMs 뒤에 조작이 끝난다.
import { LABELS } from './rules.js';

export const BOT_DEFAULTS = {
  handMs: 1000, reactMs: 0, ask: false, acceptBooking: true, takeShift: true, freeLayers: null, choicePack: '즉석',
  wrong: null, // 테스트용: (job) => 'burnSecond' 등
};

export function* botDay(session, opt = {}) {
  const o = { ...BOT_DEFAULTS, ...opt };
  const meta = { input: 'bot' };
  const h = o.handMs;
  while (session.phase === 'service') {
    const s = session.state;
    if (s.phase === 'reading') {
      if (session.needsBookingDecision()) { yield h; session.decideBooking(o.acceptBooking, meta); }
      if (o.ask) { yield h; session.ask(meta); }
      yield h; session.accept({ shift: o.takeShift }, meta);
      yield* cookJob(session, o, meta);
    } else if (s.phase === 'bookingWait') {
      if (o.ask) { yield h; session.ask(meta); }
      yield h; session.startBooking(meta);
      yield* cookJob(session, o, meta);
    } else if (s.phase === 'done') {
      session.next();
    } else {
      throw new Error('자동 입력: 예상하지 못한 단계 ' + s.phase);
    }
  }
}

function* cookJob(session, o, meta) {
  const s = session.state;
  const r = session.r, B = r.B, h = o.handMs;
  const alive = () => s.phase === 'cooking';
  const k = () => s.kitchen;
  const plan = (o.wrong && o.wrong(s.job)) || null;
  const bagOf = [];
  const slots = k().griddle.length;
  const freeLayers = o.freeLayers || [r.openFillings(session.day)[0]];

  for (let pi = 0; pi < s.job.wants.length; pi++) {
    const w = s.job.wants[pi];
    const layers = w.layers ?? freeLayers;
    const pack = w.pack === '선택' ? o.choicePack : w.pack;
    const windowed = w.steps.includes('창내기');
    const breadTarget = (w.toast === '바삭' ? B.crisp : B.face) * 1000 + o.reactMs;
    const panTarget = B.pan * 1000 + o.reactMs;

    // 1. 빵 두 장(창을 낼 빵은 0번 칸)
    if (windowed) {
      yield h; session.route({ type: 'bin', ing: w.bread }, { area: 'prep' }, meta);
      yield h; session.route({ type: 'prep' }, { area: 'griddle', slot: 0 }, meta);
    } else {
      yield h; session.route({ type: 'bin', ing: w.bread }, { area: 'griddle', slot: 0 }, meta);
    }
    yield h; session.route({ type: 'bin', ing: w.bread }, { area: 'griddle', slot: 1 }, meta);
    if (!alive()) return;

    // 2. 굽기: 빵 뒤집기·건지기, 판 속 넣기·건지기를 준비된 순서대로
    const panQueue = layers.filter((l) => r.kindOf(l) === 'pan');
    const burnSecond = plan === 'burnSecond' && pi === 0;
    for (;;) {
      if (!alive()) return;
      const G = k().griddle;
      // 손이 h 안에 닿는 것 중 마감(다음 눈금)이 가장 급한 것부터. 판 속 넣기는 빈 시간에.
      const items = [];
      G.forEach((g, i) => {
        if (!g) return;
        if (g.kind === 'bread') {
          const heat = g.faces[g.down];
          const tgt = burnSecond ? B.burn * 1000 + 1 : breadTarget;
          const upper = burnSecond ? Infinity : (w.toast === '바삭' ? B.burn : B.crisp) * 1000;
          items.push({ wait: tgt - heat, deadline: upper - heat, act: 'bread', i });
        } else {
          items.push({ wait: panTarget - g.heat, deadline: B.char * 1000 - g.heat, act: 'pan', i });
        }
      });
      const freePan = panQueue.length ? G.findIndex((g, i) => i >= 2 && !g) : -1;
      if (freePan >= 0) items.push({ wait: 0, deadline: Infinity, act: 'placePan', i: freePan });
      if (!items.length) break;
      const ready = items.filter((x) => x.wait <= h);
      const best = ready.length
        ? ready.reduce((a, b) => (b.deadline < a.deadline ? b : a))
        : items.reduce((a, b) => (b.wait < a.wait ? b : a));
      yield Math.max(h, best.wait);
      if (!alive()) return;
      const g = k().griddle[best.i];
      if (best.act === 'placePan') {
        session.route({ type: 'bin', ing: panQueue.shift() }, { area: 'griddle', slot: best.i }, meta);
      } else if (g.kind === 'bread') {
        if (g.faces[1 - g.down] === 0) session.tap('뒤집기', best.i, meta);
        else session.tap('건지기', best.i, meta);
      } else {
        session.tap('건지기', best.i, meta);
      }
    }
    if (burnSecond) {
      // 기획서 예시: 둘째 노을을 태워 두 빵과 달걀 모두 버리고 취소
      for (const p of [...k().tray]) { yield h; session.route({ type: 'tray', uid: p.uid }, { area: 'trash' }, meta); }
      yield h; session.cancel(meta);
      return;
    }

    // 3. 조립: 아랫빵 → 속(아래부터) → 윗빵
    const tray = () => k().tray;
    const bottom = tray().find((p) => p.kind === 'bread' && !p.window);
    yield h; session.route({ type: 'tray', uid: bottom.uid }, { area: 'asm', slot: pi }, meta);
    for (const l of layers) {
      if (!alive()) return;
      if (r.kindOf(l) === 'pan') {
        const p = tray().find((x) => x.ing === l);
        yield h; session.route({ type: 'tray', uid: p.uid }, { area: 'asm', slot: pi }, meta);
      } else {
        yield h; session.route({ type: 'bin', ing: l }, { area: 'asm', slot: pi }, meta);
      }
    }
    const top = tray().find((p) => p.kind === 'bread');
    yield h; session.route({ type: 'tray', uid: top.uid }, { area: 'asm', slot: pi }, meta);

    // 4. 손질 순서: 귀떼기 → 누르기 → 절단 → 따로싸기
    if (w.steps.includes('귀떼기')) { yield h; session.tap('귀떼기', pi, meta); }
    if (w.press) { yield h; session.tap('누르기', pi, meta); }
    if (w.cut !== '통') { yield h; session.tap('자르기:' + w.cut, pi, meta); }
    if (w.steps.includes('따로싸기')) { yield h; session.tap('따로싸기', pi, meta); }
    if (!alive()) return;

    // 5. 포장
    if (pack === '도시락') {
      const busy = () => k().rack.every((x) => x !== null);
      if (busy()) yield Math.max(...k().rack.map((x) => x.remain)) ;
      if (!alive()) return;
      yield h; const res = session.route({ type: 'prod', slot: pi }, { area: 'rack' }, meta);
      bagOf[pi] = res.bag;
    } else {
      yield h; const res = session.route({ type: 'prod', slot: pi }, { area: 'bags' }, meta);
      bagOf[pi] = res.bag;
    }
  }
  // 배기 끝날 때까지 기다린 뒤 라벨
  const remain = Math.max(0, ...k().rack.filter(Boolean).map((x) => x.remain));
  if (remain > 0) yield remain;
  if (!alive()) return;
  for (let pi = 0; pi < s.job.wants.length; pi++) {
    const taps = LABELS.indexOf(s.job.wants[pi].label);
    for (let t = 0; t < taps; t++) { yield h; session.tap('라벨', bagOf[pi], meta); }
  }
  yield h;
  if (alive()) session.deliver(true, meta);
}

// 동기 구동: 기다림을 즉시 흘려보낸다. clock은 session.now가 읽는 가상 시계.
export function runBotSync(session, opt = {}, clock = null) {
  const g = botDay(session, opt);
  for (let st = g.next(); !st.done; st = g.next()) {
    const w = st.value || 0;
    if (clock) clock.t += w;
    if (w > 0) session.advance(w);
  }
}
