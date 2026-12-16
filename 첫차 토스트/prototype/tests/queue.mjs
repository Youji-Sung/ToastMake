// 검토안 비교판 검사: 조건 A·B가 본편과 같은 장부를 내는지, 도착·대기 계산, 조건 C의 선조리와 원가 귀속을 확인한다.
//   node tests/queue.mjs
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadRules, PROTO_DIR } from './load-node.mjs';
import { DaySession, initialCarry } from '../src/core/session.js';
import { runBotSync } from '../src/core/bot.js';
import { QueueSession } from '../src/queue/session.js';

const r = loadRules();
const CFG = JSON.parse(readFileSync(path.join(PROTO_DIR, 'queue.json'), 'utf8'));
const DAY = CFG.day;
let failures = 0;
const check = (cond, msg) => { if (!cond) { failures++; console.log('  실패:', msg); } };

function make(condition, extra = {}, queue = CFG) {
  const clock = { t: 0 };
  const events = [];
  const S = new QueueSession(r, { day: DAY, carry: initialCarry(r, DAY), now: () => clock.t, condition, queue, ...extra });
  S.on((e) => events.push(e));
  S.openDoor();
  return { S, clock, events, pass: (ms) => { clock.t += ms; S.advance(ms); } };
}

// ---------- 1. 본편과 같은 하루 ----------
console.log('1. 자동 입력으로 본 하루: 본편과 조건 A·B·C');
const baseClock = { t: 0 };
const base = new DaySession(r, { day: DAY, carry: initialCarry(r, DAY), now: () => baseClock.t });
base.openDoor();
runBotSync(base, { handMs: 1000 }, baseClock);
const money = (m) => [m.revenue, m.tips, m.insight, m.refunds, m.draws, m.rent, m.net, m.cash, m.correct, m.quick, m.normal, m.late, m.gameS].join();
console.log('  본편:', money(base.summary));
check(base.bookingDecision === 'none' && base.jobs.length === 4, '둘째 날은 예약 없이 네 손님');
for (const c of ['A', 'B', 'C']) {
  const { S, clock, events } = make(c);
  runBotSync(S, { handMs: 1000 }, clock);
  check(money(S.summary) === money(base.summary), `조건 ${c}: 선조리를 하지 않으면 장부·등급·조리 시간이 본편과 같음`);
  const st = S.queueStats();
  // review/queue/replay.py 와 같은 식으로 다시 계산
  let free = 0;
  const again = S.results.map((x, i) => {
    const arrival = i * CFG.gapS * 1000, start = Math.max(free, arrival);
    free = start + x.elapsed;
    return (start - arrival) / 1000;
  });
  check(st.waits.join() === again.join(), `조건 ${c}: 대기 계산이 도착 간격 재계산과 같음`);
  const arrivals = events.filter((e) => e.type === 'arrive').map((e) => e.job.key);
  check(c === 'A' ? arrivals.length === 0 : arrivals.join() === S.jobs.slice(1).map((j) => j.key).join(), `조건 ${c}: 도착 알림 ${c === 'A' ? '없음' : '세 번'}`);
  if (c === 'A') console.log(`  손 1초 자동 입력의 대기(초): ${st.waits.map((w) => w.toFixed(1)).join(' ')} · 기다린 손님 ${st.waited}명`);
  if (c === 'C') check(st.placed === 0 && st.used === 0, '자동 입력은 선조리를 하지 않음');
}

// ---------- 2. 건너뛰기 ----------
console.log('2. 다음 손님이 아직 없을 때');
{
  const { S, clock } = make('B', {}, { ...CFG, gapS: 1000 });
  runBotSync(S, { handMs: 1000 }, clock);
  const st = S.queueStats();
  check(st.waits.every((w) => w === 0) && S.q.clock >= 3000 * 1000, '도착 시각으로 건너뛰고 아무도 기다리지 않음');
  check(money(S.summary) === money(base.summary), '건너뛰어도 장부와 조리 시간은 그대로');
}

// ---------- 3. 조건 C: 선조리 ----------
console.log('3. 선조리');
const bin = (ing) => ({ type: 'bin', ing });
const nextBread = { type: 'next', ing: r.extra.plainBread };
const grid = (slot) => ({ area: 'griddle', slot });
// 출근(식빵·달걀·햄)을 조립 칸 0에 덮는 데까지. breads: 미리 구운 빵이 있으면 그 칸 번호.
function cover(S, pass, carried) {
  if (!carried) { S.route(bin('식빵'), grid(0)); S.route(bin('식빵'), grid(1)); }
  S.route(bin('달걀'), grid(2)); S.route(bin('햄'), grid(3));
  const k = S.state.kitchen;
  pass(Math.max(0, 4000 - k.griddle[0].faces[0]));
  S.tap('뒤집기', 0); S.tap('뒤집기', 1);
  pass(4000);
  S.tap('건지기', 0); S.tap('건지기', 1);
  pass(Math.max(0, 6000 - k.griddle[2].heat));
  S.tap('건지기', 2); S.tap('건지기', 3);
  const uid = (f) => k.tray.find(f).uid;
  S.route({ type: 'tray', uid: uid((p) => p.kind === 'bread') }, { area: 'asm', slot: 0 });
  S.route({ type: 'tray', uid: uid((p) => p.ing === '달걀') }, { area: 'asm', slot: 0 });
  S.route({ type: 'tray', uid: uid((p) => p.ing === '햄') }, { area: 'asm', slot: 0 });
  S.route({ type: 'tray', uid: uid((p) => p.kind === 'bread') }, { area: 'asm', slot: 0 });
}
function pairDay(condition, precook) {
  const x = make(condition, { jobsOverride: [CFG.precook.from, CFG.precook.to] });
  const { S, pass } = x;
  S.accept();
  const k = S.state.kitchen;
  if (precook) check(!S.route(nextBread, grid(3)).ok, '식힘망에 올리기 전에는 선조리가 열리지 않음');
  cover(S, pass, false);
  S.tap('식힘망', 0);
  if (precook) {
    check(S.q.clock === 8000 && !S.preOpen() && !S.route(nextBread, grid(0)).ok, '다음 손님이 아직 오지 않았으면 열리지 않음');
    pass(4000);
    check(S.preOpen() && S.q.stats.opportunity && S.waiting().map((j) => j.key).join() === CFG.precook.to, '다음 손님이 도착하고 망이 도는 동안 열림');
    check(S.route(nextBread, grid(0)).ok && S.route(nextBread, grid(1)).ok && !S.route(nextBread, grid(2)).ok, '두 장까지');
    check(!S.route({ type: 'grid', slot: 0 }, { area: 'asm', slot: 0 }).ok, '다음 몫 빵은 지금 주문에 쌓지 못함');
    check(S.ledger.draws === 320 + 320 + 320 + 410 && S.state.drawCost === 320 + 320 + 410, '선조리 값은 하루 장부에는 바로, 지금 주문 원가에는 넣지 않음');
    pass(2000);
    check(!S.preOpen() && !S.route(nextBread, grid(2)).ok, '망이 끝나면 닫힘');
    pass(1000);
  } else pass(7000);
  check(S.deliver().ok && S.state.result.kind === '정답', `${condition}: 해원 도시락 정답`);
  if (precook) {
    check(S.state.preSpend === 320 && S.state.preKept === 2 && S.state.result.unused === 0, '결과에 선지출과 넘긴 빵 두 장, 남은 물품에는 세지 않음');
    pass(60000);
  }
  S.next();
  if (precook) check(S.q.waits[1] === 3000, '윤달의 대기는 조리 경과로만 셈(결과·읽기 중에는 멈춤)');
  S.accept();
  const k2 = S.state.kitchen;
  if (precook) {
    check(k2.griddle[0]?.faces[0] === 3000 && k2.griddle[1]?.faces[0] === 3000, '넘어온 빵이 같은 칸에서 굽던 만큼 이어짐');
    check(S.state.drawCost === 320 && S.ledger.draws === 320 + 320 + 320 + 410, '윤달 주문 원가에 한 번만 붙음');
  }
  cover(S, pass, precook);
  S.tap('자르기:세로', 0);
  S.tap('식힘망', 0);
  pass(6000);
  check(S.deliver().ok && S.state.result.kind === '정답', `${condition}: 윤달 도시락 정답`);
  S.next();
  return x;
}
const plain = pairDay('B', false), pre = pairDay('C', true);
{
  const a = plain.S.summary, b = pre.S.summary, st = pre.S.queueStats();
  check(a.draws === b.draws && a.revenue === b.revenue && a.correct === 2 && b.correct === 2, '미리 구운 빵을 다 쓰면 재료비와 매출이 같음');
  check(st.opportunity && st.chose && st.placed === 2 && st.used === 2 && st.wasted === 0, '기회 1, 선택, 올린 두 장을 모두 씀');
  check(pre.S.results[1].elapsed < plain.S.results[1].elapsed, '윤달 주문의 조리 시간이 줄어듦');
  console.log(`  윤달 조리: 선조리 없음 ${plain.S.results[1].elapsed / 1000}초 → 있음 ${pre.S.results[1].elapsed / 1000}초 · 두 주문 합 ${plain.S.queueStats().pairCookS}초 → ${st.pairCookS}초`);
  const bst = plain.S.queueStats();
  check(!bst.opportunity && bst.placed === 0, '조건 B에는 선조리 기회가 없음');
}

console.log(failures ? `실패 ${failures}건` : '모두 통과');
process.exit(failures ? 1 : 0);
