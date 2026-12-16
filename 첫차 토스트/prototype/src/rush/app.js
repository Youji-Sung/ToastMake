// 러시 실험 화면. 본편 화면(src/app.js)과 따로 돌며 규칙·입력·소리만 같이 쓴다.
import { createRules } from '../core/rules.js';
import { DATA_FILES } from '../core/datafiles.js';
import { toCsv } from '../core/recorder.js';
import { installPointer } from '../ui/pointer.js';
import { patch } from '../ui/stage.js';
import * as sound from '../ui/sound.js';
import { RushSession } from './session.js';
import { RushRecorder, RUSH_TABLES } from './record.js';

const app = document.getElementById('app');
const ov = document.getElementById('overlay');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const won = (n) => `${Number(n).toLocaleString('ko-KR')}원`;
const FOOD = ['식빵', '달걀', '햄', '치즈', '채', '딸기', '버터', '소금'];
const foodIdx = (ing) => Math.max(0, FOOD.indexOf(CFG.breads[ing]?.base ?? ing));
const pic = (i, cls = '') => `<img draggable="false" class="${cls}" src="assets/food${i}.webp">`;
const faceIdx = (id) => Number(id.slice(1)) + (id[0] === 'c' ? 8 : -1);

let R = null,
  CFG = null,
  S = null,
  rec = null,
  sel = null,
  paceName = '보통',
  sweepOn = false,
  stroke = null,
  dirty = true,
  shout = null,
  notice = null,
  runNo = 0;
const base = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
// 자동 시험은 ?mode=test 로 열어 사람의 기록과 구분한다.
const mode = new URLSearchParams(location.search).get('mode') || 'manual';
const preloaded = [];

// ---------- 기록 저장 ----------
const outbox = {};
let logState = '대기';
function sink(table, cols, arr) {
  (outbox[table] ||= { cols, rows: [] }).rows.push(arr);
}
async function flush() {
  for (const [table, q] of Object.entries(outbox)) {
    if (!q.rows.length) continue;
    const rows = q.rows.splice(0);
    try {
      const res = await fetch('/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ table, header: q.cols, rows }),
        keepalive: true,
      });
      if (!res.ok) throw new Error(res.status);
      logState = `파일 저장: prototype/logs/${(await res.json()).file}`;
    } catch {
      q.rows.unshift(...rows);
      logState = '서버에 저장하지 못함 → 결과 화면에서 CSV 내려받기';
    }
  }
}
setInterval(flush, 1500);
function downloadCsv() {
  for (const t of Object.keys(RUSH_TABLES)) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + toCsv(RUSH_TABLES[t], rec.rows[t])], { type: 'text/csv' }));
    a.download = `${rec.session}-${t}.csv`;
    a.click();
  }
}

// ---------- 시작 ----------
async function boot() {
  const data = {};
  const get = async (url) => (await fetch(url, { cache: 'no-store' })).json();
  for (const n of DATA_FILES) data[n] = await get(`../data/${n}.json`);
  R = createRules(data, await get('content-extra.json'));
  CFG = await get('rush.json');
  installPointer({
    onDrop,
    onTap,
    onCut: () => {},
    clearSelect: () => {
      if (stroke) return;
      sel = null;
      dirty = true;
    },
  });
  // 쓸기: 재료나 뒤집개를 눌러 든 채 철판을 누르고 그으면, 지나간 칸마다 같은 동작을 한다.
  const cellAt = (e) => {
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop^="cell:"]');
    return hit ? +hit.dataset.drop.split(':')[1] : null;
  };
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (busy() || !S.sweep || !sel || !/^(bin|tool):/.test(sel.id) || e.target.closest('#overlay')) return;
      const c = cellAt(e);
      if (c === null) return;
      stroke = { src: parseSrc(sel.id), done: new Set(), hits: 0, t: sel.t };
      document.body.classList.add('brushing');
      sweepCell(c, e.pointerType || 'mouse');
    },
    true,
  );
  document.addEventListener('pointermove', (e) => {
    if (!stroke || busy()) return;
    const c = cellAt(e);
    if (c !== null) sweepCell(c, e.pointerType || 'mouse');
  });
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => setTimeout(() => stroke && endStroke(null), 0));
  sound.volume({ 3: true });
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sound.unlock(), true);
  document.addEventListener('visibilitychange', () => {
    S?.setPaused('hidden', document.hidden);
    sound.pause(document.hidden || !!S?.paused.size);
    lastT = performance.now();
  });
  addEventListener('pagehide', () => {
    S?.writeRun('');
    flush();
  });
  const names = Array.from({ length: 11 }, (_, i) => 'food' + i);
  for (const g of CFG.guests) for (const pose of ['ask', 'guest', 'miss']) names.push(pose + faceIdx(g.person));
  for (const n of names) {
    const img = new Image();
    img.src = `assets/${n}.webp`;
    img.decode().catch(() => {});
    preloaded.push(img);
  }
  requestAnimationFrame(frame);
  showIntro();
}
boot().catch((e) => {
  app.innerHTML = `<div class="screen"><h2>자료를 읽지 못했습니다</h2><pre>${esc(e.stack || e)}</pre><p>python serve.py 로 실행했는지 확인하세요.</p></div>`;
});

function toast(msg) {
  document.querySelectorAll('.toast-msg').forEach((el) => el.remove());
  const d = document.createElement('div');
  d.className = 'toast-msg';
  d.textContent = msg;
  document.body.appendChild(d);
  clearTimeout(notice);
  notice = setTimeout(() => d.remove(), 1500);
}


const menusUsed = () => [...new Set(CFG.guests.flatMap((g) => g.items.map((i) => i.menu)))];
const layerNames = (ls) => (ls.length ? ls.map((l) => esc(R.ING[l].name)).join(' · ') : '속 없음');
const orderText = (items) => items.map((i) => (i.coat ? '입힌 ' : '') + esc(i.menu)).join(' + ');

function showIntro() {
  S = null;
  stroke = null;
  ov.hidden = true;
  sound.scene('street');
  const toasts = CFG.guests.reduce((s, g) => s + g.items.length, 0);
  const K = CFG.kitchen;
  app.innerHTML = `<div class="screen intro">
    <h1>첫차 토스트 · 러시 실험</h1>
    <p>첫차가 떠나기 전 ${Math.floor(CFG.busAt / 60)}분. 손님 ${CFG.guests.length}명이 몰려와 토스트 ${toasts}개를 주문합니다. 본편 기록과 저장에는 영향을 주지 않습니다.</p>
    <div class="row" style="align-items:flex-start;gap:16px">
      <div class="panel"><h3>철판 한 판 (${K.cols}×${K.rows}칸)</h3><ol>
        <li><b>깔기</b> 식빵이나 달걀 입힌 빵을 빈 칸에 끌어다 놓습니다. 달걀·햄도 빈 칸에서 따로 굽습니다.</li>
        <li><b>뒤집기</b> 빵을 누르면 뒤집힙니다. 양면이 다 익어야 쓸 수 있고, 오래 두면 탑니다.</li>
        <li><b>올리기</b> 뒤집은 빵 위에 치즈·양배추·잼을 끌어다 올립니다. 익은 달걀·햄은 철판에서 빵 위로 끕니다.</li>
        <li><b>덮기</b> 다른 빵을 끌어서 속 올린 빵 위에 놓으면 토스트가 됩니다. 덮은 토스트는 더 타지 않습니다.</li>
        <li><b>포장·건네기</b> 토스트를 봉투 칸으로, 봉투를 손님에게 끕니다. 주문과 다르면 손님이 받지 않고 봉투가 남습니다.</li></ol>
        <p class="muted">달걀·햄·토스트·봉투와 재료는 '눌러 고르고 놓을 곳 누르기'로도 옮깁니다. 빵으로 덮는 것은 끌어서만 됩니다. 버릴 것은 폐기로.</p></div>
      <div class="panel"><h3>본편과 다른 점</h3><ul>
        <li>주문 읽기 화면과 결과 창이 없습니다. 손님은 말풍선으로 주문하고 시간은 계속 흐릅니다.</li>
        <li>트레이와 조립 칸이 없습니다. 어느 빵이 누구 것인지는 철판 위 배치가 기억합니다.</li>
        <li>창구에 ${CFG.counter}명까지 서고 나머지는 줄에서 기다립니다. 주문 뒤 ${CFG.quick}초 안에 받으면 '빠름'입니다.</li>
        <li>속의 순서, 누르기, 자르기, 도시락은 이번 실험에서 뺐습니다.</li></ul>
        <h3>오늘 메뉴</h3><p class="menus">${menusUsed().map((m) => `<span><b>${esc(m)}</b> ${layerNames(R.MEN[m].layers)}</span>`).join('')}</p>
        <p class="muted">'달걀 입혀서'는 같은 속을 달걀 입힌 빵 두 장으로 만듭니다.</p></div>
    </div>
    <div class="panel row" style="margin-top:10px"><b>손기술 · 쓸기</b>
      ${[false, true].map((v) => `<button data-sweep="${v ? 1 : 0}" class="${v === sweepOn ? 'primary' : ''}">${v ? '켬' : '끔'}</button>`).join('')}
      <span class="muted">${sweepOn ? '재료나 뒤집개를 눌러서 든 다음, 철판을 누른 채 그으면 지나간 칸마다 놓이거나 뒤집힙니다. 끌어다 놓기는 그대로 한 칸입니다.' : '재료 하나를 한 칸에, 빵은 하나씩 눌러 뒤집습니다.'}</span></div>
    <div class="panel row" style="margin-top:10px"><b>몰리는 정도</b>
      ${Object.keys(CFG.pace).map((p) => `<button data-pace="${p}" class="${p === paceName ? 'primary' : ''}">${p}</button>`).join('')}
      <span class="muted">손님이 오는 간격만 바뀝니다. 토스트 수와 첫차 시각은 같습니다.</span>
      <span style="flex:1"></span><button class="primary" id="go" style="font-size:18px">문 열기</button></div>
    <p class="muted">기록: ${esc(logState)} · <a href="play.html">세 버전 안내로</a></p></div>`;
  app.querySelectorAll('[data-pace]').forEach(
    (b) =>
      (b.onclick = () => {
        paceName = b.dataset.pace;
        showIntro();
      }),
  );
  app.querySelectorAll('[data-sweep]').forEach(
    (b) =>
      (b.onclick = () => {
        sweepOn = b.dataset.sweep === '1';
        showIntro();
      }),
  );
  document.getElementById('go').onclick = startRush;
}

function startRush() {
  rec = new RushRecorder({ session: `${base}-${++runNo}`, mode, sink });
  S = new RushSession(R, CFG, { paceName, sweep: sweepOn, recorder: rec });
  S.on(onEvent);
  sel = null;
  shout = null;
  stroke = null;
  app.innerHTML = '<div id="rush"></div>';
  sound.unlock();
  sound.scene('work');
  lastT = performance.now();
  S.start();
  dirty = true;
  render();
}

// ---------- 시계 ----------
let lastT = performance.now(),
  acc = 0,
  lastRender = 0;
function frame(t) {
  const dt = Math.min(Math.max(t - lastT, 0), 250);
  lastT = t;
  if (S?.phase === 'rush') {
    acc += dt;
    const step = Math.floor(acc);
    acc -= step;
    S.advance(step);
  }
  if (S && document.getElementById('rush') && (dirty || t - lastRender > 100)) {
    render();
    dirty = false;
    lastRender = t;
  }
  requestAnimationFrame(frame);
}

function onEvent(e) {
  dirty = true;
  if (e.type === 'order') sound.fx('door');
  else if (e.type === 'reject') sound.fx('wrong');
  else if (e.type === 'served') {
    sound.fx(e.done ? 'win' : 'hand');
    shout = { text: `${S.describe(e.toast).title} 나왔습니다!`, until: performance.now() + 1400 };
  } else if (e.type === 'kitchen') {
    const ing = e.src?.ing;
    const effect =
      {
        뒤집기: 'flip',
        덮기: 'press',
        포장: 'bag',
        폐기: 'release',
        옮기기: 'select',
        깔기: ing === '달걀' ? 'egg' : 'bread',
        올리기: ['딸기', '버터', '소금', '채', '치즈'].includes(ing) ? ing : 'take',
      }[e.name] || 'select';
    sound.fx(e.res.ok ? effect : 'error');
  } else if (e.type === 'done') {
    sound.fx('end');
    sound.scene('street');
    stroke = null;
    shout = { text: e.end === '완료' ? '줄을 다 쳐냈습니다!' : '첫차가 떠났습니다', until: Infinity };
    setTimeout(showSummary, 1700);
  }
}

// ---------- 화면 ----------
function render() {
  const live = document.getElementById('rush');
  if (!live || !S) return;
  const k = S.kitchen,
    B = R.B,
    t = S.t,
    K = CFG.kitchen;
  const isSel = (id) => (sel && sel.id === id ? 'sel' : '');
  const left = Math.max(0, S.busMs - t);
  const served = S.guests.filter((g) => g.servedAt !== null).length;
  const top = `<div id="rtop"><b>첫차 출발까지</b>
    <span class="clock ${left < 30000 ? 'over' : left < 60000 ? 'warn' : ''}">${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}</span>
    <div class="busbar"><i style="width:${Math.min(100, (t / S.busMs) * 100)}%"></i></div>
    <span>받아 간 손님 <b>${served}</b>/${S.guests.length}</span><span class="muted">${esc(S.paceName)} · 쓸기 ${S.sweep ? '켬' : '끔'}</span>
    <button data-btn="pause">일시정지</button></div>`;

  const seat = (g, i) => {
    if (!g) return `<div class="seat empty" data-drop="cust:${i}"></div>`;
    const leaving = g.state === 'leaving',
      miss = g.reaction?.kind === 'miss';
    const wait = (leaving ? g.servedAt : t) - g.orderedAt;
    const pips = g.n > 1 ? `<span class="pips">${g.got.map((x) => `<i class="${x ? 'on' : ''}"></i>`).join('')}</span>` : '';
    return `<div class="seat ${leaving ? 'leaving' : ''} ${miss ? 'miss' : ''} ${!leaving && wait > g.quickMs ? 'slow' : ''}" data-drop="cust:${i}">
      <img class="face" draggable="false" src="assets/${leaving ? 'guest' : miss ? 'miss' : 'ask'}${faceIdx(g.person)}.webp">
      <div class="talk"><b>${esc(g.name)}${pips}</b><p>${esc(leaving ? g.thanks : miss ? g.reaction.text : g.say)}</p>
      <div class="wait"><i style="width:${Math.min(100, (wait / g.quickMs) * 100)}%"></i></div></div></div>`;
  };
  const queue = `<div class="queue"><b>줄 ${S.line.length}명</b><div>${S.line
    .slice(0, 4)
    .map((g) => `<span><img draggable="false" src="assets/ask${faceIdx(g.person)}.webp">${esc(g.name)}</span>`)
    .join('')}</div></div>`;
  const board = `<div class="board"><b>메뉴</b><div class="list">${menusUsed()
    .map((m) => `<span><b>${esc(m)}</b> ${R.MEN[m].layers.map((l) => esc(R.ING[l].name.slice(0, 2))).join('·') || '빵만'}</span>`)
    .join('')}</div></div>`;
  if (shout && shout.until < performance.now()) shout = null;
  const windowHtml = `<div id="window">${queue}${S.counter.map(seat).join('')}${board}${shout ? `<div class="shout">${esc(shout.text)}</div>` : ''}</div>`;

  const gauge = (ms, marks, max, col) =>
    `<div class="gauge"><div class="fill" style="width:${Math.min(100, (ms / max) * 100)}%;background:${col}"></div>${marks.map((m) => `<div class="mark" style="left:${((m * 1000) / max) * 100}%"></div>`).join('')}</div>`;
  const tops = (ls) => `<div class="tops">${ls.map((l) => pic(foodIdx(l))).join('')}</div>`;
  const cellHtml = (p, i) => {
    if (!p) return `<span class="place">${i + 1}</span>`;
    if (p.kind === 'toast') {
      const d = S.describe(p);
      return `<div class="piece toast ${d.coat ? 'coat' : ''} ${isSel('cell:' + i)}" data-src="cell:${i}">${pic(9)}<b>${esc(d.title)}</b>${tops(p.layers)}<small>봉투로</small></div>`;
    }
    if (p.kind === 'pan') {
      const st = R.panState(p.heat / 1000);
      return `<div class="piece pan ${st === '알맞음' ? 'ready' : ''} ${st === '탐' ? 'burnt' : ''} ${isSel('cell:' + i)}" data-src="cell:${i}">${pic(foodIdx(p.ing), 'heat-' + st)}
        <b>${esc(k.nameOf(p.ing))} <span class="face st-${st}">${st}</span></b>
        ${gauge(p.heat, [B.pan, B.char], B.char * 1150, { 설익음: '#e8c9c0', 알맞음: '#d9795f', 탐: '#111' }[st])}</div>`;
    }
    const down = p.faces[p.down],
      up = p.faces[1 - p.down];
    const ds = R.breadFaceState(down / 1000),
      us = R.breadFaceState(up / 1000);
    const coat = p.ing === CFG.coatBread;
    return `<div class="piece bread ${coat ? 'coat' : ''} ${k.breadOk(p) ? 'ready' : ''} ${k.burnt(p) ? 'burnt' : ''}" data-src="cell:${i}" data-tap="flip:${i}">
      ${pic(us === '설익음' ? 0 : 8, 'heat-' + us)}${tops(p.tops)}
      <b>${coat ? '입힌 빵' : '빵'} <span class="face st-${us}">위 ${us}</span></b>
      ${gauge(down, [B.face, B.burn], B.burn * 1150, { 설익음: '#e8dcb5', 보통: '#e2b45a', 바삭: '#c98a3a', 탐: '#111' }[ds])}</div>`;
  };
  const plate = `<div class="plate" style="grid-template-columns:repeat(${K.cols},1fr);grid-template-rows:repeat(${K.rows},1fr)">${k.cells
    .map((p, i) => `<div class="cell" data-drop="cell:${i}">${cellHtml(p, i)}</div>`)
    .join('')}</div>`;
  const bags = k.bags
    .map((b, i) => {
      if (!b) return '<span class="bagslot"></span>';
      const d = S.describe(b);
      return `<div class="bag ${isSel('bag:' + i)}" data-src="bag:${i}">${pic(10)}<span><b>${esc(d.title)}</b>${tops(b.layers)}</span></div>`;
    })
    .join('');
  const work = `<div id="rwork">
    <div class="zone iron"><div class="ttl">철판 · 빵은 누르면 뒤집기 · 빵을 끌어 다른 빵 위에 놓으면 덮기</div>${plate}</div>
    <div class="side">
      ${S.sweep ? `<div class="zone"><div class="tool ${isSel('tool:flip')}" data-src="tool:flip">뒤집개 · 눌러 들고 빵 위를 긋기</div></div>` : ''}
      <div class="zone grow"><div class="ttl">봉투 · 손님에게 끌어다 건네기</div><div class="bags" data-drop="bags">${bags}</div></div>
      <div class="zone"><div class="ttl">폐기</div><div class="trash" data-drop="trash">🗑</div></div>
    </div></div>`;
  const bins = `<div id="rbins">${CFG.bins
    .map((i) => {
      const kind = k.kindOf(i);
      return `<div class="bin kind-${kind} ${i === CFG.coatBread ? 'coat' : ''} ${isSel('bin:' + i)}" data-src="bin:${i}">${pic(foodIdx(i))}<span><b>${esc(k.nameOf(i))}</b><br><span class="tg2">${kind === 'cold' ? '빵 위로' : '빈 칸으로'}</span></span></div>`;
    })
    .join('')}</div>`;

  const next = document.createElement('div');
  next.id = 'rush';
  next.className = S.phase === 'done' ? 'over' : '';
  next.innerHTML = top + windowHtml + work + bins;
  patch(live, next);
  if (S.phase === 'rush') sound.heat(k.cells);
}

// ---------- 입력 ----------
function parseSrc(id) {
  const [t, v] = id.split(':');
  if (t === 'bin') return { type: 'bin', ing: v };
  if (t === 'tool') return { type: 'tool', id: v };
  return { type: t, slot: +v };
}
const parseDst = (id) => {
  const [a, v] = id.split(':');
  return v === undefined ? { area: a } : { area: a, slot: +v };
};
const busy = () => !S || S.phase !== 'rush' || S.paused.size > 0;

function report(res) {
  if (res && !res.ok && res.err && !res.rejected) toast(res.err);
  dirty = true;
}

function sweepCell(slot, input) {
  if (stroke.done.has(slot)) return;
  stroke.done.add(slot);
  if (S.sweepAt(stroke.src, slot, { input }).ok) stroke.hits += 1;
  dirty = true;
}

// 그은 칸에 하나도 놓이지 않았으면 뗀 자리 한 칸에 보통대로 해서 이유를 알려 준다. 든 것은 내려놓는다.
function endStroke(dstId, meta = {}) {
  const st = stroke;
  stroke = null;
  sel = null;
  dirty = true;
  document.body.classList.remove('brushing');
  if (st.hits || busy()) return;
  const dst = dstId ? parseDst(dstId) : null;
  if (dst?.area !== 'cell') return;
  const m = { input: (meta.input ?? '') + '-tap', dragMs: Math.round(performance.now() - st.t) };
  report(st.src.type === 'tool' ? S.tap('뒤집기', dst.slot, m) : S.route(st.src, dst, m));
}

function onDrop(srcId, dstId, meta) {
  if (stroke) return endStroke(dstId, meta);
  if (busy()) return;
  sel = null;
  const src = parseSrc(srcId);
  const dst = dstId ? parseDst(dstId) : null;
  if (src.type === 'tool') {
    if (dst?.area !== 'cell') return toast('뒤집개를 빵 위에 놓아요');
    return report(S.tap('뒤집기', dst.slot, meta));
  }
  if (!dst) {
    toast('놓을 곳이 아니에요');
    dirty = true;
    return;
  }
  report(S.route(src, dst, meta));
}

function onTap(el, meta) {
  const btn = el.closest('[data-btn]');
  if (btn) return btn.dataset.btn === 'pause' ? pause(true) : undefined;
  if (stroke) return endStroke(el.closest('[data-drop]')?.dataset.drop, meta);
  if (busy()) return;
  const src = el.closest('[data-src]'),
    drop = el.closest('[data-drop]'),
    tap = el.closest('[data-tap]');
  // 고른 것이 있으면 놓기가 먼저. 봉투끼리는 고르기를 바꾼다.
  if (sel && drop && !(src && sel.id.startsWith('bag:') && drop.dataset.drop === 'bags')) {
    const s0 = sel,
      src0 = parseSrc(s0.id),
      dst = parseDst(drop.dataset.drop),
      m = { input: meta.input + '-tap', dragMs: Math.round(performance.now() - s0.t) };
    sel = null;
    if (src0.type === 'tool') return report(dst.area === 'cell' ? S.tap('뒤집기', dst.slot, m) : { ok: false, err: '뒤집개를 빵 위에 놓아요' });
    return report(S.route(src0, dst, m));
  }
  if (tap) return report(S.tap('뒤집기', +tap.dataset.tap.split(':')[1], meta));
  if (src) {
    const id = src.dataset.src;
    sel = sel && sel.id === id ? null : { id, t: performance.now() };
    sound.fx(sel ? 'select' : 'release');
    dirty = true;
  }
}

function pause(on) {
  if (!S || S.phase !== 'rush') return;
  S.setPaused('user', on);
  sound.pause(on || document.hidden);
  lastT = performance.now();
  ov.hidden = !on;
  if (on) {
    ov.innerHTML = `<div class="card"><h2>⏸ 일시정지</h2><p>철판·손님·첫차 시계가 모두 멈췄습니다. 멈춘 시간은 기록에서 뺍니다.</p>
      <div class="row"><button class="primary" id="p-go">계속</button><button id="p-quit">그만두고 처음으로</button></div></div>`;
    document.getElementById('p-go').onclick = () => pause(false);
    document.getElementById('p-quit').onclick = () => {
      sound.pause(false);
      showIntro();
    };
  }
  dirty = true;
}

// ---------- 결과 ----------
function showSummary() {
  if (!S || S.phase !== 'done' || !document.getElementById('rush')) return;
  const m = S.summary;
  const f1 = (x) => (x === null ? '-' : x.toFixed(1));
  const rows = S.guests
    .map(
      (g) =>
        `<tr><td>${esc(g.name)}</td><td>${orderText(g.items)}</td><td>${g.servedAt === null ? '-' : ((g.servedAt - g.orderedAt) / 1000).toFixed(0) + '초'}</td><td class="${g.result === '놓침' ? 'ng' : g.result === '빠름' ? 'ok' : ''}">${g.result}</td><td>${g.rejects ? '잘못 건넴 ' + g.rejects : ''}</td></tr>`,
    )
    .join('');
  app.innerHTML = `<div class="screen intro">
    <h2>${m.end === '완료' ? `줄을 다 쳐냈습니다 · 첫차까지 ${m.busLeftS.toFixed(0)}초 남음` : '첫차가 떠났습니다'}</h2>
    <div class="row" style="align-items:flex-start;gap:16px">
      <div class="panel"><table class="led"><tr><td><b>손님</b></td><td>주문</td><td>기다림</td><td>결과</td><td></td></tr>${rows}</table></div>
      <div class="panel"><h3>손님</h3>받아 감 <b>${m.served}/${m.guests}</b> (빠름 ${m.quick}) · 놓침 ${m.missed}<br>잘못 건넴 ${m.rejects}회 · 버린 재료 ${m.waste}단위 · 남긴 것 ${m.leftover}단위
        <h3>손 (${esc(m.pace)} · 쓸기 ${m.sweep ? '켬' : '끔'})</h3>동작 ${m.actions}회 (안 된 동작 ${m.failed}회${m.sweep ? ` · 쓸기로 ${m.sweepHits}회` : ''}) · ${m.realS.toFixed(0)}초 동안<br>
        동작 간격: 중앙 ${f1(m.gapMedian)}초 · 90% ${f1(m.gapP90)}초 · 최대 ${f1(m.gapMax)}초<br>
        손님이 기다리는데 ${CFG.stallS}초 넘게 손이 멈춘 횟수 <b>${m.stalls}</b>${m.pausedS ? `<br>일시정지 ${m.pausedS.toFixed(0)}초(제외)` : ''}
        <h3>장부</h3>매출 ${won(m.revenue)} + 팁 ${won(m.tips)} − 재료 ${won(m.draws)} = <b>${won(m.net)}</b></div>
    </div>
    <div class="panel" style="margin-top:10px"><b>방금 판에서 “내가 줄을 쳐내고 있다”고 느꼈나요?</b>
      <div class="row" id="felt">${[1, 2, 3, 4, 5].map((n) => `<button data-felt="${n}">${n}</button>`).join('')}<span class="muted">1 전혀 · 5 확실히</span></div></div>
    <div class="row" style="margin-top:10px"><button class="primary" id="again">다시 하기</button><button id="dl">CSV 내려받기</button><a href="play.html">세 버전 안내로</a></div>
    <p class="muted" id="logst">기록: ${esc(logState)}</p></div>`;
  const run = S;
  app.querySelectorAll('[data-felt]').forEach(
    (b) =>
      (b.onclick = () => {
        if (run.runWritten) return;
        run.writeRun(+b.dataset.felt);
        b.classList.add('primary');
        app.querySelectorAll('[data-felt]').forEach((x) => (x.disabled = true));
        flush().then(() => {
          const el = document.getElementById('logst');
          if (el) el.textContent = '기록: ' + logState;
        });
      }),
  );
  document.getElementById('again').onclick = () => {
    run.writeRun('');
    flush();
    showIntro();
  };
  document.getElementById('dl').onclick = () => {
    run.writeRun('');
    downloadCsv();
  };
}

// 화면 자동 시험용 읽기 핸들
window.__rush = {
  get S() {
    return S;
  },
  get R() {
    return R;
  },
  get rec() {
    return rec;
  },
  flush,
};
