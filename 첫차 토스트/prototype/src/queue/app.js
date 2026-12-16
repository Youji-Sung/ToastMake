// 검토안 비교판 화면: 둘째 날 한 장면을 조건 A·B·C로 해 본다. 본편 화면(src/app.js)과 따로 돈다.
import { createRules } from '../core/rules.js';
import { DATA_FILES } from '../core/datafiles.js';
import { initialCarry } from '../core/session.js';
import { Recorder, TABLES, toCsv } from '../core/recorder.js';
import { specText } from '../core/format.js';
import { installPointer } from '../ui/pointer.js';
import { patch } from '../ui/stage.js';
import * as sound from '../ui/sound.js';
import { QueueSession } from './session.js';

const RUN_COLS = ['session', 'mode', 'condition', 'gap_s', 'correct', 'quick', 'normal', 'late', 'failed', 'net',
  'waits_s', 'waited', 'max_wait_s', 'opportunity', 'chose', 'pre_placed', 'pre_used', 'pre_wasted', 'pair_cook_s',
  'service_real_s', 'presence', 'burden', 'busiest', 'changed'];

const app = document.getElementById('app');
const ov = document.getElementById('overlay');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const won = (n) => `${Number(n).toLocaleString('ko-KR')}원`;
const sec = (ms) => (ms / 1000).toFixed(1);
const FOOD = ['식빵', '달걀', '햄', '치즈', '채', '딸기', '버터', '소금'];
const pic = (i, cls = '') => `<img draggable="false" class="${cls}" src="assets/food${i}.webp">`;
const faceIdx = (id) => Number(id.slice(1)) + (id[0] === 'c' ? 8 : -1);
const face = (person, pose = 'ask', cls = 'face') =>
  `<img draggable="false" class="${cls}" src="assets/${pose}${faceIdx(person)}.webp">`;

let R = null,
  CFG = null,
  S = null,
  rec = null,
  sel = null,
  modal = null,
  cond = 'A',
  dirty = true,
  notice = null,
  runNo = 0,
  runRows = [];
const base = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
// 자동 시험은 ?mode=test 로 열어 사람의 기록과 구분한다.
const mode = new URLSearchParams(location.search).get('mode') || 'manual';

// ---------- 기록 저장 ----------
const outbox = {};
let logState = '대기';
function sink(table, cols, arr) {
  (outbox['queue_' + table] ||= { cols, rows: [] }).rows.push(arr);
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
  const files = Object.keys(TABLES).map((t) => ['queue_' + t, TABLES[t], rec.rows[t]]);
  files.push(['queue_runs', RUN_COLS, runRows]);
  for (const [name, cols, rows] of files) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + toCsv(cols, rows)], { type: 'text/csv' }));
    a.download = `${rec.session}-${name}.csv`;
    a.click();
  }
}

// ---------- 시작 ----------
async function boot() {
  const data = {};
  const get = async (url) => (await fetch(url, { cache: 'no-store' })).json();
  for (const n of DATA_FILES) data[n] = await get(`../data/${n}.json`);
  R = createRules(data, await get('content-extra.json'));
  CFG = await get('queue.json');
  const asked = new URLSearchParams(location.search).get('c');
  if (CFG.conditions[asked]) cond = asked;
  installPointer({
    onDrop,
    onTap,
    onCut,
    cutPending: () => toast('반대쪽 끝을 누르세요'),
    cutMiss: () => toast('칼을 가이드 반대쪽 끝 표적까지 그어요'),
    clearSelect: () => {
      sel = null;
      dirty = true;
    },
  });
  sound.volume({ 3: true });
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sound.unlock(), true);
  document.addEventListener('visibilitychange', () => {
    S?.setPaused('hidden', document.hidden);
    sound.pause(document.hidden || !!modal);
    lastT = performance.now();
  });
  addEventListener('pagehide', flush);
  for (const n of Array.from({ length: 11 }, (_, i) => 'food' + i)) new Image().src = `assets/${n}.webp`;
  for (const k of R.visits(CFG.day)) for (const pose of ['ask', 'guest', 'miss']) new Image().src = `assets/${pose}${faceIdx(R.ORD[k].person)}.webp`;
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
  notice = setTimeout(() => d.remove(), 1700);
}

function showIntro() {
  S = null;
  modal = sel = null;
  ov.hidden = true;
  sound.scene('street');
  const day = CFG.day,
    V = R.data.voice;
  const lessons = V.helpDays.map((d, i) => (d === day ? V.lesson[i] : null)).filter(Boolean);
  const names = R.visits(day).map((k) => R.personName(R.ORD[k]));
  app.innerHTML = `<div class="screen intro">
    <h1>첫차 토스트 · 검토안 비교판</h1>
    <p>둘째 날 한 장면(${names.map(esc).join(' → ')})을 세 조건으로 해 봅니다. 손님 순서, 가격, 레시피, 판정은 세 조건 모두 본편과 같습니다. 본편 기록과 저장에는 영향을 주지 않고, 이 판은 저장되지 않습니다.</p>
    <div class="conds">${Object.entries(CFG.conditions)
      .map(
        ([k, c]) =>
          `<button data-cond="${k}" class="cond ${k === cond ? 'primary' : ''}"><b>${k} · ${esc(c.name)}</b><span>${esc(c.desc)}</span></button>`,
      )
      .join('')}</div>
    <div class="row" style="align-items:flex-start;gap:16px;margin-top:10px">
      <div class="panel"><h3>이 비교가 묻는 것</h3><ul>
        <li><b>A와 B</b> — 뒤에 사람이 서 있다는 사실만으로 매점이 살아나는가, 재촉만 늘어나는가.</li>
        <li><b>B와 C</b> — 빈 시간에 다음 손님을 위해 일할 수 있으면 긴장과 성취가 함께 늘어나는가.</li></ul>
        <p class="muted">손님은 조리 시간 기준 ${CFG.gapS}초 간격으로 도착합니다. 주문을 읽거나 결과를 보는 동안에는 철판도, 도착도, 기다림도 멈춥니다. 기다린다고 손님이 떠나거나 돈이 깎이지는 않습니다.</p>
        <p class="muted">세 조건을 차례로 해 보되, 같은 대본을 다시 읽는 효과가 있으니 사람마다 순서를 바꿔 주세요.</p></div>
      <div class="panel"><h3>오늘의 안내</h3><ol>${lessons.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>
        <p class="muted">재료를 철판 칸으로 끌기. 빵은 누르면 뒤집기, '건지기' 버튼. 달걀·햄은 누르면 건지기. 조립 칸에 아랫빵 → 속 → 같은 빵. 완성품을 봉투 칸(즉석)이나 식힘망(도시락)으로. 끌기는 '눌러 고르고 놓을 곳 누르기'로도 됩니다. 메뉴는 조리 중 도감에서 봅니다.</p></div>
    </div>
    <div class="panel row" style="margin-top:10px"><span style="flex:1"></span><button class="primary" id="go" style="font-size:18px">조건 ${cond}로 문 열기</button></div>
    <p class="muted">기록: ${esc(logState)} · <a href="play.html">세 버전 안내로</a></p></div>`;
  app.querySelectorAll('[data-cond]').forEach(
    (b) =>
      (b.onclick = () => {
        cond = b.dataset.cond;
        showIntro();
      }),
  );
  document.getElementById('go').onclick = startDay;
}

function startDay() {
  rec = new Recorder({ session: `${base}-${cond}-${++runNo}`, mode, sink });
  S = new QueueSession(R, {
    day: CFG.day,
    carry: initialCarry(R, CFG.day),
    recorder: rec,
    now: () => performance.now(),
    condition: cond,
    queue: CFG,
  });
  S.on(onEvent);
  S.openDoor();
  sound.unlock();
  app.innerHTML = '<div id="svc"><div id="topbar"></div><div id="left"></div><div id="work"></div><div id="bins"></div></div>';
  lastT = performance.now();
  dirty = true;
  render();
  renderOverlay();
}

// ---------- 시계 ----------
let lastT = performance.now(),
  acc = 0,
  lastRender = 0;
function frame(t) {
  const dt = Math.min(Math.max(t - lastT, 0), 250);
  lastT = t;
  if (S?.phase === 'service') {
    acc += dt;
    const step = Math.floor(acc);
    acc -= step;
    S.advance(step);
  }
  if (S?.phase === 'service' && document.getElementById('svc') && (dirty || t - lastRender > 100)) {
    render();
    dirty = false;
    lastRender = t;
  }
  requestAnimationFrame(frame);
}

function onEvent(e) {
  dirty = true;
  const st = S.state;
  if (e.type === 'arrive') {
    sound.fx('door');
    toast(`🔔 ${e.job.name} 도착`);
  } else if (e.type === 'job') sound.scene('street');
  else if (e.type === 'accept') {
    sound.scene('work');
    sound.fx('select');
  } else if (e.type === 'result') {
    sound.scene('street');
    sound.fx(st.result.kind === '정답' ? (st.result.timing === '지각' ? 'late' : 'win') : st.result.kind === '취소' ? 'cancel' : 'wrong');
  } else if (e.type === 'kitchen') {
    const { src, dst, op, res } = e;
    const effect = op
      ? { 뒤집기: 'flip', 건지기: 'take', 누르기: 'press', 되돌리기: 'release' }[op] ||
        (op.startsWith('자르기') ? 'cut' : 'select')
      : dst.area === 'griddle'
        ? src.ing === '달걀'
          ? 'egg'
          : 'bread'
        : { rack: 'rack', bags: 'bag', tray: 'take', trash: 'release' }[dst.area] || src.ing || 'bread';
    sound.fx(res.ok ? effect : 'error');
  }
  if (['job', 'result', 'accept', 'ask'].includes(e.type)) {
    sel = null;
    renderOverlay();
  }
  if (e.type === 'settled') showEnd();
}

// ---------- 영업 화면 ----------
function render() {
  const live = document.getElementById('svc');
  if (!live || !S || S.phase !== 'service') return;
  const s = S.state,
    job = s.job,
    k = s.kitchen,
    B = R.B,
    q = S.q;
  const isSel = (id) => (sel && sel.id === id ? 'sel' : '');
  let clock = '';
  if (s.phase === 'cooking' || s.phase === 'done') {
    const e = s.elapsed / 1000;
    const th = R.thresholds(job.n, S.carry.hits[job.order.person] || 0, S.perk.time || 0, S.tools);
    clock = `<span class="clock ${e > th.late ? 'over' : e > th.quick ? 'warn' : ''}">${e.toFixed(1)}초</span> 빠름 ≤${th.quick} · 지각 >${th.late}`;
  }
  const waiting = q.condition === 'A' ? [] : S.waiting();
  const line =
    q.condition === 'A'
      ? ''
      : `<div class="line ${waiting.length ? 'has' : ''}"><b>줄 ${waiting.length}명</b>${waiting
          .slice(0, CFG.show)
          .map((j) => `<span>${face(j.order.person)}${esc(j.name)}</span>`)
          .join('')}${waiting.length > CFG.show ? `<span class="more">+${waiting.length - CFG.show}</span>` : ''}</div>`;
  const top = `<b>${S.day}일 · 조건 ${q.condition}</b> <span>${s.no}번째 · ${esc(job.name)} (남은 순번 ${S.jobs.length - S.idx - 1})</span>
    ${clock}${line}<span style="flex:1"></span>${S.paused.size ? '<b>⏸ 멈춤</b>' : ''}<button data-btn="pause">일시정지</button>`;

  const p = R.PEOPLE[job.order.person];
  const left = `<div class="who">${face(job.order.person, 'ask', 'mini')}${esc(job.name)}</div>
    ${p ? `<div class="muted">${esc(p.look)}</div>` : ''}
    <div class="req">${esc(job.order.request)}</div>
    ${s.asked ? `<div class="hint">단서: ${esc(job.order.hint)}</div>` : `<button data-btn="ask">되묻기 (+${B.ask}초, 눈썰미 수당 없음)</button>`}
    <div class="row"><button data-btn="dex">도감 ⏸</button></div>
    <div class="band">말이 없으면: ${esc(R.ING[R.extra.plainBread].name)} 두 장 · 양면 보통 · 통째 · 즉석 · 누르지 않음. 속 순서는 자유.</div>
    <div class="muted">제품 ${job.n}개 · 대금 ${won(job.bill)}${s.preCarried ? ` · 미리 구운 빵 ${s.preCarried}장` : ''}</div>
    <div style="flex:1"></div>
    ${s.phase === 'cooking' ? `<button class="primary" data-btn="deliver" style="font-size:17px">건네기</button><button class="danger" data-btn="cancel">주문 취소</button>` : ''}`;

  let work = `<div class="zone" style="grid-row:1/5;display:flex;align-items:center;justify-content:center;color:#ccc">주문을 읽는 중</div>`;
  let bins = '';
  if (k) {
    const tag = (g) => (g.pre === 'next' ? '<i class="pre">다음 몫</i>' : g.pre === 'mine' ? '<i class="pre mine">미리 구움</i>' : '');
    const breadItem = (g, i) => {
      const max = B.burn * 1.15 * 1000;
      const down = g.faces[g.down],
        up = g.faces[1 - g.down];
      const ds = R.breadFaceState(down / 1000),
        us = R.breadFaceState(up / 1000);
      const fillCol = { 설익음: '#e8dcb5', 보통: '#e2b45a', 바삭: '#a8692a', 탐: '#111' }[ds];
      return `<div class="item bread ${g.pre ? 'pre-' + g.pre : ''}" data-src="grid:${i}" data-tap="flip:${i}">
        ${pic(us === '설익음' ? 0 : 8, 'heat-' + us)}${tag(g)}
        <div class="faces"><span class="face st-${us}">윗면 ${us}</span><span class="face st-${ds}">아랫면 ${ds}</span></div>
        <div class="gauge"><div class="fill" style="width:${Math.min(100, (down / max) * 100)}%;background:${fillCol}"></div>
          ${[B.face, B.crisp, B.burn].map((m) => `<div class="mark" style="left:${((m * 1000) / max) * 100}%"></div>`).join('')}</div>
        </div><button data-btn="take:${i}">건지기</button>`;
    };
    const panItem = (g, i) => {
      const max = B.char * 1.15 * 1000,
        st = R.panState(g.heat / 1000);
      const fillCol = { 설익음: '#e8c9c0', 알맞음: '#d9795f', 탐: '#111' }[st];
      return `<div class="item pan" data-src="grid:${i}" data-tap="take:${i}">${pic(FOOD.indexOf(g.ing), 'heat-' + st)}
        <div class="faces"><b>${esc(R.ING[g.ing].name)}</b><span class="face st-${st}">${st}</span></div>
        <div class="gauge"><div class="fill" style="width:${Math.min(100, (g.heat / max) * 100)}%;background:${fillCol}"></div>
          ${[B.pan, B.char].map((m) => `<div class="mark" style="left:${((m * 1000) / max) * 100}%"></div>`).join('')}</div></div>`;
    };
    const partHtml = (pt) => {
      if (pt.kind === 'bread') {
        const st = pt.faces.map((f) => R.breadFaceState(f / 1000));
        return `${pic(st.every((x) => x === '설익음') ? 0 : 8)}<span>${st.map((x) => `<span class="face st-${x}">${x}</span>`).join('')}${tag(pt)}</span>`;
      }
      if (pt.kind === 'pan') {
        const st = R.panState(pt.heat / 1000);
        return `${pic(FOOD.indexOf(pt.ing))}<span><b>${esc(R.ING[pt.ing].name)}</b> <span class="face st-${st}">${st}</span></span>`;
      }
      return `${pic(FOOD.indexOf(pt.ing))}<span><b>${esc(R.ING[pt.ing].name)}</b></span>`;
    };
    const slots = k.griddle
      .map(
        (g, i) =>
          `<div class="slot" data-drop="griddle:${i}">${!g ? `<span class="place">${i + 1}</span>` : g.kind === 'bread' ? breadItem(g, i) : panItem(g, i)}</div>`,
      )
      .join('');
    const tray = k.tray
      .map(
        (pt) =>
          `<div class="item ${pt.kind} ${k.usable(pt) ? '' : 'bad'} ${isSel('tray:' + pt.uid)}" data-src="tray:${pt.uid}">${partHtml(pt)}</div>`,
      )
      .join('');
    const asm = k.asm
      .map((st, i) => {
        if (!st) return `<div class="asm" data-drop="asm:${i}"><span class="muted">조립 ${i + 1} · 아랫빵부터</span></div>`;
        const ly = (pt) => `<div class="ly ${pt.kind === 'bread' ? 'br' : ''}">${partHtml(pt)}</div>`;
        const status = [st.pressed ? '눌림' : '', st.cut !== '통' ? st.cut + ' 자름' : ''].filter(Boolean).join(' · ');
        const tools = st.covered
          ? `<button data-btn="press:${i}" ${st.pressed || st.cut !== '통' ? 'disabled' : ''}>누르기</button>${st.cut === '통' ? cutPad(i) : ''}`
          : `<button data-btn="unstack:${i}">맨 위 되돌리기</button>`;
        return `<div class="asm" data-drop="asm:${i}"><div class="stackwrap">
          ${st.covered ? `<div class="prodhandle ${isSel('prod:' + i)}" data-src="prod:${i}">완성 ✋ 봉투·식힘망으로${status ? ' · ' + status : ''}</div>` : `<div class="muted">조립 ${i + 1}</div>`}
          <div class="stack">${[st.bottom, ...st.layers, ...(st.top ? [st.top] : [])].map(ly).join('')}</div></div>
          <div class="tools">${tools}</div></div>`;
      })
      .join('');
    const rack = k.rack
      .map((r, i) =>
        r
          ? `<div class="bag ${isSel('rack:' + i)}" data-src="rack:${i}">${pic(9)}<span>김 빼는 중 ${sec(r.remain)}초<div class="ventbar" style="width:${(r.remain / r.total) * 100}%"></div></span></div>`
          : '<span class="muted">빈 망</span>',
      )
      .join('');
    const bags = k.bags
      .map((b, i) =>
        b
          ? `<div class="bag ${isSel('bag:' + i)}" data-src="bag:${i}">${pic(10)}<span><b>${b.pack === '도시락' ? '도시락' : '즉석'}</b><br>${esc(specText(R, b.spec))}</span></div>`
          : '<span class="muted">빈 봉투 칸</span>',
      )
      .join('');
    work = `<div class="zone"><div class="ttl">철판 · 빵은 누르면 뒤집기 / 달걀·햄은 누르면 건지기</div><div class="griddle">${slots}</div></div>
      <div class="zone"><div class="ttl">트레이 (${k.tray.length}/${k.trayCap})</div><div class="tray" data-drop="tray">${tray}</div></div>
      <div class="zone board"><div class="ttl">조립 칸 · 아랫빵 → 속 → 같은 빵으로 덮기</div><div class="asmrow">${asm}</div></div>
      <div class="bottomrow">
        <div class="zone"><div class="ttl">식힘망 (도시락 ${sec(k.ventMs)}초)</div><div class="rack" data-drop="rack">${rack}</div></div>
        <div class="zone"><div class="ttl">완성품 봉투</div><div class="bags" data-drop="bags">${bags}</div></div>
        <div class="zone"><div class="ttl">폐기</div><div class="trash" data-drop="trash">🗑</div></div>
      </div>`;
    const open = S.preOpen();
    const nextName = S.jobs[S.idx + 1]?.name;
    bins =
      R.openIngs(S.day)
        .map((i) => {
          const g = R.ING[i];
          return `<div class="bin k-${g.kind} ${isSel('bin:' + i)}" data-src="bin:${i}">${pic(FOOD.indexOf(i))}<span><b>${esc(g.name)}</b><br><span class="tg2">${g.kind === '빵' || g.kind === '판' ? '철판으로' : '조립 칸으로'}</span></span></div>`;
        })
        .join('') +
      (q.condition === 'C'
        ? `<div class="bin nextbin ${open ? 'open' : 'shut'} ${isSel('next:' + R.extra.plainBread)}" ${open ? `data-src="next:${R.extra.plainBread}"` : ''}>${pic(0)}<span><b>다음 손님 식빵</b><br><span class="tg2">${open ? `${esc(nextName)} 몫 · 철판 빈 칸으로 (${k.preCount()}/${k.preMax})` : '식힘망이 도는 동안, 기다리는 손님이 있을 때'}</span></span></div>`
        : '');
  }
  const next = document.createElement('div');
  next.id = 'svc';
  next.innerHTML = `<div id="topbar">${top}</div><div id="left">${left}</div><div id="work">${work}</div><div id="bins">${bins}</div>`;
  patch(live, next);
  if (s.phase === 'cooking' && k) sound.heat(k.griddle);
}

const CUT_POS = { T: [50, 6], B: [50, 94], TL: [6, 6], BR: [94, 94], TR: [94, 6], BL: [6, 94] };
function cutPad(i) {
  const tg = Object.entries(CUT_POS)
    .map(([n, [x, y]]) => `<div class="tg" data-cut="${i}:${n}" style="left:${x}%;top:${y}%"></div>`)
    .join('');
  return `<div class="cutpad" title="가이드 끝에서 반대쪽 끝까지 긋기"><svg viewBox="0 0 100 100" preserveAspectRatio="none">
    <line x1="50" y1="6" x2="50" y2="94" stroke="#8a4a10" stroke-dasharray="5,4" stroke-width="2"/>
    <line x1="6" y1="6" x2="94" y2="94" stroke="#8a4a10" stroke-dasharray="5,4" stroke-width="2"/>
    <line x1="94" y1="6" x2="6" y2="94" stroke="#8a4a10" stroke-dasharray="2,5" stroke-width="1"/></svg>${tg}</div>`;
}

// ---------- 입력 ----------
const parseSrc = (id) => {
  const [t, v] = id.split(':');
  if (t === 'bin' || t === 'next') return { type: t, ing: v };
  if (t === 'tray') return { type: 'tray', uid: +v };
  return { type: t, slot: +v };
};
const parseDst = (id) => {
  const [a, v] = id.split(':');
  return v === undefined ? { area: a } : { area: a, slot: +v };
};
const ZONE = { bin: 'bins', next: 'bins', tray: 'tray', prod: 'asm', bag: 'bags', rack: 'rack', grid: 'griddle' };
const busy = () => !S || S.phase !== 'service' || modal || S.state.phase !== 'cooking';

function report(res) {
  if (res && !res.ok && res.err) toast(res.err);
  dirty = true;
}

function onDrop(srcId, dstId, meta) {
  if (busy()) return;
  sel = null;
  if (!dstId) {
    toast('놓을 곳이 아니에요');
    dirty = true;
    return;
  }
  report(S.route(parseSrc(srcId), parseDst(dstId), meta));
}

function onTap(el, meta) {
  const btn = el.closest('[data-btn]');
  if (btn) return handleBtn(btn.dataset.btn, meta);
  if (busy()) return;
  const src = el.closest('[data-src]'),
    drop = el.closest('[data-drop]'),
    tap = el.closest('[data-tap]');
  if (tap) {
    const [op, v] = tap.dataset.tap.split(':');
    return report(S.tap({ flip: '뒤집기', take: '건지기' }[op], +v, meta));
  }
  if (sel && drop && !(src && ZONE[sel.id.split(':')[0]] === drop.dataset.drop.split(':')[0])) {
    const s0 = sel;
    sel = null;
    return report(
      S.route(parseSrc(s0.id), parseDst(drop.dataset.drop), {
        input: meta.input + '-tap',
        dragMs: Math.round(performance.now() - s0.t),
      }),
    );
  }
  if (src) {
    const id = src.dataset.src;
    sel = sel && sel.id === id ? null : { id, t: performance.now() };
    sound.fx(sel ? 'select' : 'release');
    dirty = true;
  }
}

function onCut(a, b, meta) {
  document.querySelectorAll('.toast-msg').forEach((x) => x.remove());
  if (busy()) return;
  const [ia, pa] = a.split(':'),
    [ib, pb] = b.split(':');
  if (ia !== ib) return;
  const dir = { 'B-T': '세로', 'BR-TL': '사선', 'BL-TR': '사선' }[[pa, pb].sort().join('-')];
  if (!dir) return toast('가이드 한쪽 끝에서 반대쪽 끝까지 그어요');
  report(S.tap('자르기:' + dir, +ia, meta));
}

function handleBtn(b, meta) {
  const [op, v] = b.split(':');
  if (!S || S.phase !== 'service' || modal) return;
  if (op === 'pause') return openModal('pause');
  if (op === 'dex') return openModal('dex');
  if (op === 'ask') {
    S.ask(meta);
    dirty = true;
    return;
  }
  if (busy()) return;
  if (op === 'deliver') {
    if (S.state.kitchen.rack.some(Boolean)) return toast('김이 다 빠지고 봉투에 담길 때까지 기다려요');
    const r = S.deliver(false, meta);
    if (r.needConfirm) openModal('confirmShort', r);
    return;
  }
  if (op === 'cancel') return openModal('confirmCancel');
  const name = { take: '건지기', unstack: '되돌리기', press: '누르기' }[op];
  if (name) report(S.tap(name, +v, meta));
}

// ---------- 창 ----------
function openModal(kind, arg) {
  modal = kind;
  S.setPaused('modal', true);
  sound.pause(true);
  renderOverlay(arg);
}
function closeModal() {
  modal = null;
  S.setPaused('modal', false);
  sound.pause(document.hidden);
  lastT = performance.now();
  renderOverlay();
}

function renderOverlay(arg) {
  if (!S || S.phase !== 'service') {
    ov.hidden = true;
    return;
  }
  const s = S.state,
    job = s.job,
    B = R.B,
    q = S.q;
  let html = '';
  const btns = [];
  if (modal === 'pause') {
    html = `<h2>⏸ 일시정지</h2><p>철판·시계·손님 도착이 모두 멈췄습니다.</p>`;
    btns.push(['계속', closeModal, 'primary'], ['그만두고 처음으로', () => { sound.pause(false); showIntro(); }]);
  } else if (modal === 'dex') {
    html = `<h2>도감 ⏸</h2><h3>메뉴 (아래 → 위)</h3><p>${R.openMenus(S.day)
      .map((m) => `<b>${esc(m)}</b> ${R.MEN[m].layers.map((l) => esc(R.ING[l].name)).join(' → ') || '속 없음'}`)
      .join('<br>')}</p>
      <h3>굽기</h3><p>빵 면: ${B.face}초 미만 설익음 · ${B.crisp}초 미만 보통 · ${B.burn}초 미만 바삭 · 이후 탐. 달걀·햄: ${B.pan}~${B.char}초.</p>`;
    btns.push(['닫기', closeModal, 'primary']);
  } else if (modal === 'confirmShort') {
    html = `<h2>봉투가 ${arg.have}개입니다</h2><p>주문은 ${arg.want}개입니다. 이대로 건네면 오답으로 확정됩니다.</p>`;
    btns.push(['그래도 건네기', () => { modal = null; S.setPaused('modal', false); sound.pause(false); S.deliver(true, { input: 'confirm' }); }, 'danger'], ['돌아가기', closeModal, 'primary']);
  } else if (modal === 'confirmCancel') {
    html = `<h2>주문을 취소할까요?</h2><p>대금 ${won(job.bill)}을 환불하고, 쓴 재료비는 돌아오지 않습니다.</p>`;
    btns.push(['취소 확정', () => { modal = null; S.setPaused('modal', false); sound.pause(false); S.cancel({ input: 'confirm' }); }, 'danger'], ['돌아가기', closeModal, 'primary']);
  } else if (s.phase === 'reading') {
    const p = R.PEOPLE[job.order.person];
    const waited = q.waits[S.idx] / 1000;
    html = `<div class="guest">${face(job.order.person)}<div><h2>${esc(job.name)}</h2><p class="muted">${p ? esc(p.look) : ''}</p>
      ${q.condition !== 'A' && waited > 0 ? `<p class="muted">줄에서 ${waited.toFixed(0)}초 기다렸습니다.</p>` : ''}
      <p class="req" style="font-size:17px">${esc(job.order.request)}</p>
      ${q.carry && job.key === q.pre.to ? `<p class="hint">미리 구운 식빵 ${q.carry.griddle.length + q.carry.tray.length}장이 이 손님 몫으로 남아 있습니다.</p>` : ''}
      <p>${s.asked ? `<span class="hint">단서: ${esc(job.order.hint)}</span>` : `<button id="ov-ask">되묻기 (+${B.ask}초, 눈썰미 수당 없음)</button>`} 제품 ${job.n}개 · ${won(job.bill)}</p></div></div>`;
    btns.push(['수락하고 조리 시작', () => { const r = S.accept({}, { input: 'click' }); if (!r.ok) toast(r.err); }, 'primary']);
  } else if (s.phase === 'done') {
    const r = s.result,
      good = r.kind === '정답';
    const rows = [['대금', job.bill], ['팁', r.tip], ['눈썰미 수당', r.insight], ['환불', -r.refund], ['이 주문 재료비', -s.drawCost], ['다음 손님 몫 선지출', -s.preSpend]].filter(([, v]) => v);
    html = `<div class="guest">${face(job.order.person, good ? 'guest' : 'miss')}<div>
      <h2 class="${good ? 'ok' : 'ng'}">${r.kind}${r.timing ? ' · ' + r.timing : ''}</h2>
      <p>걸린 시간 ${sec(s.elapsed)}초 (빠름 ≤${r.quick}초 · 지각 >${r.late}초)${s.asked ? ' · 되묻기 사용' : ''}</p>
      ${r.line ? `<p class="req">${esc(r.line)}</p>` : ''}${r.faultText && r.kind !== '취소' ? `<p class="ng">${esc(r.faultText)}</p>` : ''}
      <table class="led">${rows.map(([n, v]) => `<tr><td>${n}</td><td>${won(v)}</td></tr>`).join('')}</table>
      <p class="muted">폐기 ${r.discarded}단위 · 남은 물품 ${r.unused}단위는 버립니다.${s.preKept ? ` 다음 손님 몫 빵 ${s.preKept}장은 남겨 둡니다.` : ''}</p></div></div>`;
    btns.push([S.idx >= S.jobs.length - 1 ? '마감' : '다음 손님', () => S.next(), 'primary']);
  } else {
    ov.hidden = true;
    return;
  }
  ov.innerHTML = `<div class="card">${html}<div class="row" style="margin-top:12px" id="ov-btns"></div></div>`;
  const box = document.getElementById('ov-btns');
  for (const [label, fn, cls] of btns) {
    const b = document.createElement('button');
    b.textContent = label;
    if (cls) b.className = cls;
    b.onclick = () => {
      if (b.isConnected) fn();
    };
    box.appendChild(b);
  }
  document.getElementById('ov-ask')?.addEventListener('click', () => {
    S.ask({ input: 'click' });
    renderOverlay();
  });
  ov.hidden = false;
}

// ---------- 결과와 질문 ----------
function showEnd() {
  ov.hidden = true;
  modal = null;
  sound.scene('street');
  const m = S.summary,
    st = S.queueStats(),
    c = CFG.conditions[st.condition];
  const rows = S.results
    .map(
      (x, i) =>
        `<tr><td>${esc(x.job.name)}</td><td>${x.res.kind}</td><td>${x.res.timing}</td><td>${sec(x.elapsed)}초</td><td>${st.waits[i].toFixed(0)}초</td><td class="muted">${esc(x.res.faultText)}</td></tr>`,
    )
    .join('');
  const scale = (id, lo, hi) =>
    `<div class="row scale" data-scale="${id}">${[1, 2, 3, 4, 5].map((n) => `<button data-v="${n}">${n}</button>`).join('')}<span class="muted">1 ${lo} · 5 ${hi}</span></div>`;
  app.innerHTML = `<div class="screen intro"><h2>조건 ${st.condition} · ${esc(c.name)} 마감</h2>
    <div class="row" style="align-items:flex-start;gap:16px">
      <div class="panel"><table class="led"><tr><td><b>손님</b></td><td>결과</td><td>등급</td><td>조리</td><td>줄에서 기다림</td><td></td></tr>${rows}</table>
        <p class="muted">기다림은 조리 시간 기준 ${st.gapS}초 간격 도착으로 계산한 값이고, 조건 A에서는 화면에 보이지 않았습니다.</p></div>
      <div class="panel">정답 ${m.correct}/${m.halls} (빠름 ${m.quick} · 보통 ${m.normal} · 지각 ${m.late}) · 순익 ${won(m.net)}<br>
        기다린 손님 ${st.waited}명 · 가장 긴 기다림 ${st.maxWait.toFixed(0)}초<br>
        ${st.condition === 'C' ? `선조리: ${st.opportunity ? `기회 있음 · ${st.chose ? `${st.placed}장 올려 ${st.used}장 씀, ${st.wasted}장 버림` : '하지 않음'}` : '기회 없음'}<br>` : ''}
        해원·윤달 두 주문의 조리 시간 합 ${st.pairCookS.toFixed(1)}초</div>
    </div>
    <div class="panel" style="margin-top:10px"><h3>방금 판에 대해</h3>
      <p><b>어디가 가장 바빴나요?</b><br><input id="q-busiest" style="width:100%"></p>
      <p><b>뒤 손님 때문에 무엇을 바꿨나요?</b> <span class="muted">(없으면 비워 두세요)</span><br><input id="q-changed" style="width:100%"></p>
      <p><b>현장감</b> — 매점이 살아 있다고 느꼈나요?</p>${scale('presence', '전혀', '확실히')}
      <p><b>부담</b> — 쫓기거나 재촉받는다고 느꼈나요?</p>${scale('burden', '전혀', '많이')}
      <div class="row" style="margin-top:10px"><button class="primary" id="save">답을 남기고 끝내기</button><span class="muted" id="saved"></span></div></div>
    <div class="row" style="margin-top:10px"><button id="again">다른 조건으로 다시</button><button id="dl">CSV 내려받기</button><a href="play.html">세 버전 안내로</a></div>
    <p class="muted" id="logst">기록: ${esc(logState)}</p></div>`;
  const picked = {};
  app.querySelectorAll('.scale button').forEach(
    (b) =>
      (b.onclick = () => {
        const box = b.closest('.scale');
        picked[box.dataset.scale] = +b.dataset.v;
        box.querySelectorAll('button').forEach((x) => x.classList.toggle('primary', x === b));
      }),
  );
  let written = false;
  const write = () => {
    if (written) return;
    written = true;
    const full = {
      session: rec.session, mode, condition: st.condition, gap_s: st.gapS, correct: m.correct, quick: m.quick,
      normal: m.normal, late: m.late, failed: m.failed, net: m.net, waits_s: st.waits.map((w) => w.toFixed(1)).join(' '),
      waited: st.waited, max_wait_s: st.maxWait, opportunity: st.opportunity ? 1 : 0, chose: st.chose ? 1 : 0,
      pre_placed: st.placed, pre_used: st.used, pre_wasted: st.wasted, pair_cook_s: st.pairCookS,
      service_real_s: Math.round(m.serviceReal), presence: picked.presence ?? '', burden: picked.burden ?? '',
      busiest: document.getElementById('q-busiest')?.value ?? '', changed: document.getElementById('q-changed')?.value ?? '',
    };
    const arr = RUN_COLS.map((k) => full[k]);
    runRows.push(arr);
    (outbox.queue_runs ||= { cols: RUN_COLS, rows: [] }).rows.push(arr);
    flush().then(() => {
      const el = document.getElementById('logst');
      if (el) el.textContent = '기록: ' + logState;
    });
  };
  document.getElementById('save').onclick = () => {
    write();
    document.getElementById('saved').textContent = '남겼습니다.';
    document.getElementById('save').disabled = true;
  };
  document.getElementById('again').onclick = () => {
    write();
    showIntro();
  };
  document.getElementById('dl').onclick = () => {
    write();
    downloadCsv();
  };
}

// 화면 자동 시험용 읽기 핸들
window.__queue = {
  get S() {
    return S;
  },
  get rec() {
    return rec;
  },
  get runs() {
    return runRows;
  },
  flush,
};
