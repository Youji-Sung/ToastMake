// 러시 실험 검사: 순서대로 한 개씩 만드는 자동 입력으로 편성이 풀리는지 보고, 철판 규칙·건네기·버스·정지를 확인한다.
//   node tests/rush.mjs
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadRules, PROTO_DIR } from './load-node.mjs';
import { RushSession } from '../src/rush/session.js';
import { RushRecorder, RUSH_TABLES } from '../src/rush/record.js';

const r = loadRules();
const CFG = JSON.parse(readFileSync(path.join(PROTO_DIR, 'rush.json'), 'utf8'));
const B = r.B;
let failures = 0;
const check = (cond, msg) => { if (!cond) { failures++; console.log('  실패:', msg); } };

function make(cfg = CFG, o = {}) {
  const clock = { t: 0 };
  const rec = new RushRecorder({ session: 'test', mode: 'bot' });
  const S = new RushSession(r, cfg, { paceName: '보통', ...o, now: () => clock.t, recorder: rec });
  const pass = (ms) => { clock.t += ms; S.advance(ms); };
  return { S, rec, clock, pass };
}
const one = (...idx) => ({ ...CFG, guests: idx.map((i, n) => ({ ...CFG.guests[i], at: n })) });
const bin = (ing) => ({ type: 'bin', ing });
const cell = (slot) => ({ area: 'cell', slot });
const from = (slot) => ({ type: 'cell', slot });

// 한 제품: 빈 칸에 빵 두 장과 구울 속을 깔고, 뒤집고, 속을 올리고, 덮어 봉투에 담는다.
// 쓸기를 켜면 빵 두 장 깔기와 뒤집기를 각각 한 동작으로 센다.
function* cook(S, w, o) {
  const k = S.kitchen, h = o.handMs, meta = { input: 'bot' };
  const free = () => k.cells.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
  const [a, b] = free();
  if (S.sweep) { yield h; S.sweepAt(bin(w.bread), a, meta); S.sweepAt(bin(w.bread), b, meta); }
  else for (const s of [a, b]) { yield h; S.route(bin(w.bread), cell(s), meta); }
  const pans = [];
  for (const l of w.layers.filter((x) => k.kindOf(x) === 'pan')) {
    const s = free()[0];
    yield h; S.route(bin(l), cell(s), meta);
    pans.push(s);
  }
  const face = (s) => k.cells[s].faces[k.cells[s].down];
  const until = (ms) => Math.max(h, ms);
  yield until(B.face * 1000 - Math.min(face(a), face(b)));
  if (S.sweep) { S.sweepAt({ type: 'tool', id: 'flip' }, a, meta); S.sweepAt({ type: 'tool', id: 'flip' }, b, meta); }
  else { S.tap('뒤집기', a, meta); yield h; S.tap('뒤집기', b, meta); }
  for (const l of w.layers.filter((x) => k.kindOf(x) === 'cold')) { yield h; S.route(bin(l), cell(a), meta); }
  for (const s of pans) { yield until(B.pan * 1000 - k.cells[s].heat); S.route(from(s), cell(a), meta); }
  yield until(B.face * 1000 - Math.min(face(a), face(b)));
  S.route(from(b), cell(a), meta);
  yield h;
  return S.route(from(a), { area: 'bags' }, meta).bag;
}

function* bot(S, opt = {}) {
  const o = { handMs: 1000, ...opt };
  while (S.phase === 'rush') {
    const g = S.counter.filter((x) => x && x.state === 'counter').sort((a, b) => a.orderedAt - b.orderedAt)[0];
    if (!g) { yield Math.max(1, Math.min(S.nextEventIn(), 500)); continue; }
    const bag = yield* cook(S, g.wants[g.got.indexOf(false)], o);
    yield o.handMs;
    S.route({ type: 'bag', slot: bag }, { area: 'cust', slot: g.slot }, { input: 'bot' });
  }
}

// 버스가 떠나면 만들던 것을 두고 멈춘다.
function run(gen, pass, S) {
  let st;
  for (st = gen.next(); !st.done && S.phase === 'rush'; st = gen.next()) if (st.value > 0) pass(st.value);
  return st.value;
}

// ---------- 1. 편성이 풀리는가 ----------
console.log('1. 한 개씩 순서대로 만드는 자동 입력 (쓸기 끔/켬)');
for (const [paceName, handMs] of [['보통', 1000], ['보통', 1500], ['보통', 2000], ['빠듯', 1500]]) {
  for (const sweep of [false, true]) {
    const { S, pass } = make(CFG, { paceName, sweep });
    S.start();
    run(bot(S, { handMs }), pass, S);
    const m = S.summary;
    console.log(`  ${paceName} · 손 ${handMs / 1000}초 · 쓸기 ${sweep ? '켬' : '끔'}: ${m.end} ${m.gameS.toFixed(0)}초, 받음 ${m.served}/${m.guests} (빠름 ${m.quick}), 놓침 ${m.missed}, 동작 ${m.actions}`);
    check(m.rejects === 0 && m.failed === 0, `${paceName} ${handMs} ${sweep}: 자동 입력이 거절·실패 없이 진행`);
    if (handMs <= 1500) check(m.missed === 0 && m.end === '완료', `${paceName} 손 ${handMs / 1000}초 쓸기 ${sweep}에 전원 수령`);
  }
}

// ---------- 2. 철판 규칙 ----------
console.log('2. 철판 규칙');
{
  const { S, pass } = make(one(1));
  const k = S.kitchen;
  S.start();
  pass(1);
  check(k.cells.length === 12 && k.bags.length === 6, '철판 12칸, 봉투 6칸');
  check(!S.route(bin('치즈'), cell(0)).ok, '찬 속은 빈 칸에 놓지 못함');
  check(S.route(bin('식빵'), cell(0)).ok && S.route(bin('식빵'), cell(1)).ok && S.route(bin('햄'), cell(2)).ok, '빵 두 장과 햄을 깖');
  check(!S.route(bin('치즈'), cell(0)).ok, '뒤집기 전에는 속을 올리지 못함');
  check(!S.route(from(1), cell(0)).ok, '덜 익은 빵으로는 덮지 못함');
  pass(4000);
  check(S.tap('뒤집기', 0).ok && S.tap('뒤집기', 1).ok && !S.tap('뒤집기', 2).ok, '빵만 뒤집힘');
  check(S.route(bin('치즈'), cell(0)).ok && k.cells[0].tops.join() === '치즈', '뒤집은 빵 위에 치즈');
  check(!S.tap('뒤집기', 0).ok, '속을 올린 빵은 뒤집지 못함');
  check(!S.route(from(2), cell(0)).ok, '덜 익은 햄은 올리지 못함');
  check(!S.route(from(1), cell(0)).ok, '둘째 면이 덜 익으면 덮지 못함');
  pass(2000);
  check(S.route(from(2), cell(0)).ok && k.cells[2] === null && k.cells[0].tops.join() === '치즈,햄', '익은 햄을 빵 위로');
  check(S.route(from(1), cell(5)).ok && k.cells[5] && k.cells[1] === null, '빈 칸으로 자리 옮기기');
  pass(2000);
  const c = S.route(from(5), cell(0));
  check(c.ok && c.closed && k.cells[0].kind === 'toast' && k.cells[5] === null, '빵으로 덮으면 토스트');
  check(S.describe(k.cells[0]).title === '짝꿍', '속 순서와 무관하게 메뉴 이름');
  pass(60000);
  check(S.route(from(0), { area: 'bags' }).ok && k.bags[0] && k.cells[0] === null, '덮은 토스트는 철판에서 더 타지 않고 봉투로');
  check(S.route({ type: 'bag', slot: 0 }, { area: 'cust', slot: 0 }).ok && S.summary.end === '완료', '건네면 끝');
  // 탄 빵
  const t = make(one(8));
  t.S.start(); t.pass(1);
  t.S.route(bin('식빵'), cell(0)); t.S.route(bin('식빵'), cell(1));
  t.pass(4000); t.S.tap('뒤집기', 0); t.S.tap('뒤집기', 1);
  t.pass(B.burn * 1000);
  check(!t.S.route(from(1), cell(0)).ok && t.S.kitchen.burnt(t.S.kitchen.cells[0]), '탄 빵은 덮지 못함');
  check(t.S.route(from(0), { area: 'trash' }).ok && t.S.kitchen.waste === 1, '탄 빵은 폐기');
}

// ---------- 3. 건네기 ----------
console.log('3. 건네기');
{
  const { S, pass, rec } = make(one(1, 3, 4));
  S.start();
  pass(2001);
  check(S.counter.map((g) => g?.person).join() === 'g02,c02,g06', '세 손님이 창구에');
  const plain = run(cook(S, S.guests[0].wants[0], { handMs: 500 }), pass, S);
  const rej = S.route({ type: 'bag', slot: plain }, { area: 'cust', slot: 1 });
  check(!rej.ok && rej.rejected && S.kitchen.bags[plain] && S.guests[1].rejects === 1, '입힌 빵 주문에 그냥 빵은 거절, 봉투가 남음');
  console.log('  거절 대사:', rej.err);
  const half = S.route({ type: 'bag', slot: plain }, { area: 'cust', slot: 2 });
  check(half.ok && !half.done && S.guests[2].state === 'counter', '두 개 주문은 하나 받고 계속 기다림');
  const egg = run(cook(S, S.guests[1].wants[0], { handMs: 500 }), pass, S);
  const rej2 = S.route({ type: 'bag', slot: egg }, { area: 'cust', slot: 0 });
  check(!rej2.ok && rej2.rejected, '그냥 빵 주문에 입힌 빵은 거절');
  console.log('  거절 대사:', rej2.err);
  check(S.route({ type: 'bag', slot: egg }, { area: 'cust', slot: 1 }).ok && S.guests[1].state === 'leaving', '맞는 손님이 받아 감');
  check(S.guests[1].bill > S.guests[0].bill, '입힌 빵 메뉴가 더 비쌈');
  pass(CFG.leaveS * 1000);
  check(S.guests[1].state === 'gone' && S.counter[1] === null, '받은 손님이 자리를 비움');
  check(rec.rows.rush_actions.every((a) => a.length === RUSH_TABLES.rush_actions.length), '동작 행 열 수');
}

// ---------- 4. 쓸기 ----------
console.log('4. 쓸기');
{
  const off = make(one(8));
  off.S.start(); off.pass(1);
  check(off.S.sweepAt(bin('식빵'), 0).skipped && off.S.kitchen.cells[0] === null, '쓸기를 끄면 동작하지 않음');
  const { S, pass } = make(one(1), { sweep: true });
  const k = S.kitchen;
  S.start(); pass(1);
  for (let i = 0; i < 4; i++) S.sweepAt(bin('식빵'), i);
  check(k.cells.slice(0, 4).every((p) => p?.ing === '식빵') && S.sweepHits === 4, '지나간 네 칸에 빵');
  check(S.sweepAt(bin('식빵'), 0).skipped && S.failed === 0, '찬 칸은 실패 없이 건너뜀');
  pass(4000);
  for (let i = 0; i < 6; i++) S.sweepAt({ type: 'tool', id: 'flip' }, i);
  check(k.cells.slice(0, 4).every((p) => p.down === 1) && S.sweepHits === 8, '뒤집개로 지나간 빵이 뒤집힘');
  S.sweepAt(bin('치즈'), 0); S.sweepAt(bin('치즈'), 2); S.sweepAt(bin('치즈'), 5);
  check(k.cells[0].tops.length === 1 && k.cells[2].tops.length === 1 && k.cells[5] === null, '지나간 빵마다 치즈 한 장');
  check(S.sweepAt({ type: 'tool', id: 'flip' }, 0).skipped, '속 올린 빵은 뒤집개가 건너뜀');
}

// ---------- 5. 버스와 정지 ----------
console.log('5. 버스·정지');
{
  const { S, pass, rec, clock } = make();
  S.start();
  pass(50000);
  check(S.counter.every(Boolean) && S.line.length === 4, '50초에 창구 3명, 줄 4명');
  S.setPaused('user', true);
  clock.t += 30000; S.advance(30000);
  check(S.t === 50000, '멈춘 동안 게임 시간이 흐르지 않음');
  S.setPaused('user', false);
  check(Math.round(S.activeReal()) === 50000, '멈춘 실제 시간은 뺌');
  pass(CFG.busAt * 1000);
  const m = S.summary;
  check(S.phase === 'done' && m.end === '버스' && m.missed === CFG.guests.length && m.served === 0, '버스가 떠나면 전원 놓침으로 끝남');
  check(S.t === CFG.busAt * 1000, '버스 시각에 정확히 끝남');
  check(Math.round(m.pausedS) === 30, '정지 30초 기록');
  S.writeRun(4); S.writeRun(5);
  check(rec.rows.rush_runs.length === 1 && rec.rows.rush_guests.length === CFG.guests.length, '요약 한 행, 손님 행 전원');
  check(rec.rows.rush_runs[0].length === RUSH_TABLES.rush_runs.length && rec.rows.rush_guests[0].length === RUSH_TABLES.rush_guests.length, '요약·손님 행 열 수');
  check(S.route(bin('식빵'), cell(0)).ok === false, '끝난 뒤에는 조작 불가');
}

console.log(failures ? `실패 ${failures}건` : '모두 통과');
process.exit(failures ? 1 : 0);
