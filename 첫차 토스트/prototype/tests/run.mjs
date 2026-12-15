// 자동 입력 검사. python tests/oracle.py 가 out/ 결과를 검수/proto.py 로 다시 계산해 대조한다.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadRules, HERE } from './load-node.mjs';
import { DaySession, initialCarry } from '../src/core/session.js';
import { runBotSync } from '../src/core/bot.js';
import { Recorder, TABLES, toCsv } from '../src/core/recorder.js';
import { LABELS } from '../src/core/rules.js';

const r = loadRules();
const OUT = path.join(HERE, 'out');
mkdirSync(OUT, { recursive: true });
let failures = 0;
const check = (cond, msg) => { if (!cond) { failures++; console.log('  실패:', msg); } };

function runDay(day, carry, botOpt = {}, extra = {}) {
  const clock = { t: 0 };
  const rec = new Recorder({ session: extra.session || 'test', mode: 'bot' });
  const s = new DaySession(r, { day, carry, now: () => clock.t, recorder: rec, ...extra });
  if (extra.prep) s.setPrep(extra.prep);
  s.openDoor();
  runBotSync(s, botOpt, clock);
  return { s, rec };
}

// ---------- 1. 기획서 '정답과 회계' 예시 ----------
let d_count = 0;
console.log('1. 기획서 예시값');
{
  const pre = (s) => { const L = s.ledger; return L.revenue + L.tips + L.insight + L.pickupPay - L.refunds - L.draws; };
  const c = initialCarry(r, 1);
  const a = runDay(1, c, { ask: true }, { jobsOverride: ['g01_1'] }).s;
  console.log('  노을 판매가', a.jobs[0].bill, '되묻고 빠른 정답 팁', a.ledger.tips, '인출', a.ledger.draws, '자리세 전', pre(a));
  check(a.jobs[0].bill === 2440, '노을 2440');
  check(a.ledger.tips === 290 && a.ledger.draws === 640 && pre(a) === 2090, '되묻고 빠르게 2090');
  check(a.results[0].res.timing === '빠름', '빠름 판정');
  const b = runDay(1, c, { ask: false }, { jobsOverride: ['g01_1'] }).s;
  console.log('  스스로 풀었을 때 자리세 전', pre(b), '눈썰미', b.ledger.insight);
  check(pre(b) === 2250, '스스로 2250');
  const d = runDay(1, c, { ask: true, wrong: (job) => (d_count++ === 1 ? 'burnSecond' : null) }, { jobsOverride: ['g01_1', 'g01_1'] }).s;
  console.log('  둘째 노을을 태워 버리고 취소: 매출', d.ledger.revenue, '환불', d.ledger.refunds, '재료비', d.ledger.draws, '팁', d.ledger.tips, '자리세 전', pre(d));
  check(d.ledger.revenue === 4880 && d.ledger.refunds === 2440 && d.ledger.draws === 1280 && d.ledger.tips === 290 && pre(d) === 1450, '태움 취소 1450');
  check(d.results[1].res.kind === '취소' && d.results[1].res.discarded === 3, '두 빵과 달걀 폐기');
}

// ---------- 2. 60일 연속 자동 영업 ----------
console.log('2. 60일 연속 자동 영업');
const oracle = { runs: [] };
const configs = [
  { name: '후원·1초', choice: 0, bot: { handMs: 1000 } },
  { name: '동네·1초', choice: 1, bot: { handMs: 1000 } },
  { name: '후원·2초·되묻기·도시락', choice: 0, bot: { handMs: 2000, ask: true, choicePack: '도시락' }, prep: 'first' },
  { name: '동네·1초·반응1초·예약거절·교대안함', choice: 1, bot: { handMs: 1000, reactMs: 1000, acceptBooking: false, takeShift: false } },
  // 지각·만료·오답 경로를 대조하려는 느린 손. 오답이 나와도 검사 실패로 보지 않는다.
  { name: '후원·4초·반응2초·되묻기', choice: 0, bot: { handMs: 4000, reactMs: 2000, ask: true }, allowWrong: true },
];
const allRows = Object.fromEntries(Object.keys(TABLES).map((t) => [t, []]));
for (const cfg of configs) {
  let carry = initialCarry(r, 1, { choice: cfg.choice });
  const run = { name: cfg.name, choice: cfg.choice, days: [] };
  let notOk = [];
  for (const day of r.DAYS) {
    const startCarry = structuredClone(carry);
    const prep = cfg.prep === 'first' ? r.openFillings(day)[0] : null;
    const { s, rec } = runDay(day, carry, cfg.bot, { prep, session: cfg.name });
    for (const t of Object.keys(TABLES)) allRows[t].push(...rec.rows[t]);
    for (const x of s.results) if (x.res.kind !== '정답' && !(x.job.type === 'booking' && x.res.kind === '만료')) notOk.push(`${day}:${x.job.key}:${x.res.kind}:${x.res.faultText}`);
    run.days.push({
      day, startCarry, prep, house: s.house,
      summary: s.summary,
      jobs: s.results.map((x) => ({
        key: x.job.key, type: x.job.type, items: x.job.items, n: x.job.n, bill: x.job.bill,
        submitted: x.submitted, elapsed: x.elapsed, asked: x.asked, shift: x.shift, draws: x.draws,
        res: { kind: x.res.kind, timing: x.res.timing, tip: x.res.tip, memberTip: x.res.memberTip, refund: x.res.refund, insight: x.res.insight, pickupPay: x.res.pickupPay, stars: x.res.stars },
      })),
    });
    carry = s.carryOut;
  }
  const late = run.days.flatMap((d) => d.jobs.filter((j) => j.res.timing === '지각' || j.res.timing === '만료').map((j) => `${d.day}:${j.key}`));
  const normal = run.days.flatMap((d) => d.jobs.filter((j) => j.res.timing === '보통').map((j) => `${d.day}:${j.key}`));
  console.log(`  ${cfg.name}: 오답·취소 ${notOk.length}, 지각/만료 ${late.length} [${late.join(' ')}], 보통 ${normal.length}, 최종 잔액 ${carry.cash}, 교대 ${carry.shiftCount}`);
  if (!cfg.allowWrong) check(notOk.length === 0, `${cfg.name} 오답 ${notOk.join(', ')}`);
  else console.log(`    (느린 손 오답·취소 ${notOk.length}건은 대조용)`);
  oracle.runs.push(run);
}
writeFileSync(path.join(OUT, 'oracle.json'), JSON.stringify(oracle));

// ---------- 3. 판정 교차 검사용 변형 제출 ----------
console.log('3. 판정 변형 제출 생성');
const cases = [];
const house = r.defaultHouse();
for (const o of r.data.orders) {
  const t = r.THR[o.person];
  const variants = [{}];
  if (t) t.choices.forEach((ch, ci) => { if (ch.day + 12 === o.day) variants.splice(0, 1, ...ch.options.map((_, a) => ({ [`${o.person}:${ci}`]: a }))); });
  for (const choices of variants) {
    const { items } = r.compose(o, choices);
    const wants = items.map((i) => r.normalize(i, o.day, house));
    const alts = r.alternateWants(o.id, items, o.day, house);
    const base = wants.map((w) => ({
      bread: w.bread, layers: w.layers ?? [r.openFillings(o.day)[0]], toast: w.toast, press: w.press, cut: w.cut,
      pack: w.pack === '선택' ? '즉석' : w.pack, label: w.label, steps: [...w.steps],
    }));
    const muts = [['정답', base], ['역순', [...base].reverse()]];
    const m = (f) => base.map((g, i) => (i === base.length - 1 ? f(structuredClone(g)) : g));
    muts.push(['층뒤집기', m((g) => ({ ...g, layers: [...g.layers].reverse() }))]);
    muts.push(['층하나빼기', m((g) => ({ ...g, layers: g.layers.slice(1) }))]);
    muts.push(['달걀추가', m((g) => ({ ...g, layers: [...g.layers, '달걀'] }))]);
    muts.push(['호밀', m((g) => ({ ...g, bread: g.bread === '호밀' ? '식빵' : '호밀' }))]);
    muts.push(['혼합굽기', m((g) => ({ ...g, toast: [g.toast, g.toast, g.toast, g.toast === '보통' ? '바삭' : '보통'] }))]);
    muts.push(['누름반전', m((g) => ({ ...g, press: !g.press }))]);
    muts.push(['절단', m((g) => ({ ...g, cut: g.cut === '통' ? '세로' : '통' }))]);
    muts.push(['포장', m((g) => ({ ...g, pack: g.pack === '즉석' ? '도시락' : '즉석' }))]);
    muts.push(['라벨', m((g) => ({ ...g, label: LABELS[(LABELS.indexOf(g.label) + 1) % 3] }))]);
    muts.push(['손질', m((g) => ({ ...g, steps: g.steps.length ? [] : ['귀떼기'] }))]);
    muts.push(['하나부족', base.slice(1)]);
    if (base.length > 1) muts.push(['내용교환', base.map((g, i) => ({ ...g, label: base[(i + 1) % base.length].label, pack: base[(i + 1) % base.length].pack }))]);
    if (alts.length) {
      const a = alts[0].map((w) => ({ bread: w.bread, layers: w.layers ?? ['달걀'], toast: w.toast, press: w.press, cut: w.cut, pack: w.pack === '선택' ? '즉석' : w.pack, label: w.label, steps: [...w.steps] }));
      muts.push(['대체읽기', a]);
    }
    for (const [name, gots] of muts) {
      const j = r.judge(wants, gots, o.day, alts);
      cases.push({ key: o.id, day: o.day, choices, name, gots, ok: j.ok, field: j.ok ? null : j.fault.field, index: j.ok ? null : j.fault.index });
    }
  }
}
writeFileSync(path.join(OUT, 'judge-cases.json'), JSON.stringify(cases));
console.log(`  ${cases.length}건`);
const altOk = cases.filter((c) => c.name === '대체읽기');
check(altOk.length === 5 && altOk.every((c) => c.ok), '대체 읽기 다섯 주문 정답 인정');

// ---------- 4. CSV 기록 내용 ----------
console.log('4. 기록 CSV');
for (const t of Object.keys(TABLES)) writeFileSync(path.join(OUT, `${t}.csv`), '﻿' + toCsv(TABLES[t], allRows[t]));
{
  const col = (t, c) => TABLES[t].indexOf(c);
  const ords = allRows.orders;
  const expectOrders = oracle.runs.reduce((s, run) => s + run.days.reduce((a, d) => a + d.jobs.length, 0), 0);
  check(ords.length === expectOrders, `orders 행 ${ords.length} = 결과 ${expectOrders}`);
  check(allRows.days.length === configs.length * r.DAYS.length, 'days 행 수');
  // cook: delta = heat - target
  const ck = allRows.cook;
  const bad = ck.filter((row) => Math.abs(row[col('cook', 'heat_s')] - row[col('cook', 'target_s')] - row[col('cook', 'delta_s')]) > 1e-6);
  check(ck.length > 0 && bad.length === 0, 'cook delta 계산');
  // 반응 1초 구성은 빵 뒤집기 delta가 정확히 1초
  const flips = ck.filter((row) => row[0].includes('반응1초') && row[col('cook', 'action')] === '뒤집기');
  // 목표 눈금 + 1초에 끝나도록 움직이므로 delta는 1초 이상, 겹치지 않으면 정확히 1초
  const dl = flips.map((row) => row[col('cook', 'delta_s')]);
  check(flips.length > 0 && dl.every((x) => x >= 1 - 1e-6) && dl.filter((x) => Math.abs(x - 1) < 1e-6).length > dl.length / 2, '반응 1초 뒤집기 delta');
  // 하루 순익 = 주문 행 합 - 자리세
  for (const d of allRows.days) {
    const sess = d[0], day = d[col('days', 'day')];
    const rows = ords.filter((o) => o[0] === sess && o[col('orders', 'day')] === day);
    const sum = (c) => rows.reduce((s, o) => s + Number(o[col('orders', c)] || 0), 0);
    const accepted = rows.reduce((s, o) => s + Number(o[col('orders', 'bill')]), 0);
    const net = accepted + sum('tip') + sum('member_tip') + sum('insight') + sum('pickup_pay') - sum('refund') - sum('draw_cost') - d[col('days', 'rent')];
    if (net !== d[col('days', 'net')]) { check(false, `${sess} ${day}일 순익 ${net} ≠ ${d[col('days', 'net')]}`); break; }
  }
  // 동작 기록의 수와 주문 행의 actions 합
  const acts = allRows.actions.filter((a) => a[col('actions', 'order_id')]).length;
  const sumActs = ords.reduce((s, o) => s + o[col('orders', 'actions')], 0);
  check(acts === sumActs, `actions 행 ${acts} = 주문별 합 ${sumActs}`);
  console.log(`  actions ${allRows.actions.length}, cook ${ck.length}, orders ${ords.length}, days ${allRows.days.length}`);
}

console.log(failures ? `JS 검사 실패 ${failures}` : 'JS 검사 통과');
process.exitCode = failures ? 1 : 0;
