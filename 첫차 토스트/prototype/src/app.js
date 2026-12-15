import { read, write as storeValue, valid } from './ui/storage.js';
import * as sound from './ui/sound.js';
import { patch, player, toastArt, controls, keyboard } from './ui/stage.js';
let pointer, backFocus, revision, notice, cutStart;
function resetScene() {
  pointer?.resetCut();
  cutStart = null;
  clearTimeout(notice);
  document.querySelectorAll('.toast-msg,.ghost').forEach((el) => el.remove());
}
// 시제품 화면. 버려도 되는 계층: 규칙·조리·정산은 core/에 있다.
import { createRules, LABELS } from './core/rules.js';
import { DATA_FILES } from './core/datafiles.js';
import { DaySession, initialCarry } from './core/session.js';
import { botDay } from './core/bot.js';
import { Recorder, TABLES, toCsv } from './core/recorder.js';
import { specText } from './core/format.js';
import { installPointer } from './ui/pointer.js';

const app = document.getElementById('app');
const ov = document.getElementById('overlay');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const won = (n) => `${Number(n).toLocaleString('ko-KR')}원`;
const sec = (ms) => (ms / 1000).toFixed(1);

let R = null; // rules
let S = null; // 현재 DaySession
let rec = null; // 브라우저 세션 기록
let sel = null; // 탭-선택된 출처 {id, t}
let modal = null; // 조리 중 열린 창: notebook | dex | pause | confirmShort | confirmCancel
let botRun = null;
let lastSummary = null;
const ui = {
  day: 1,
  assume: { priorHits: 'none', choice: 0, prevStars: 'none', perk: '', dirty: false, cash: null, shiftCount: 0 },
  bot: { hand: 1, react: 0, ask: false, speed: 4 },
};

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
      const j = await res.json();
      logState = `파일 저장: prototype/logs/${j.file}`;
    } catch (e) {
      q.rows.unshift(...rows);
      logState = '서버에 저장하지 못함 → 정산 화면에서 CSV 내려받기';
    }
  }
}
setInterval(flush, 1500);
function downloadCsv() {
  for (const t of Object.keys(TABLES)) {
    const blob = new Blob(['﻿' + toCsv(TABLES[t], rec.rows[t])], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${rec.session}-${t}.csv`;
    a.click();
  }
}

// ---------- 시작 ----------
async function boot() {
  const data = {};
  for (const n of DATA_FILES) data[n] = await (await fetch(`../data/${n}.json`, { cache: 'no-store' })).json();
  const extra = await (await fetch('content-extra.json', { cache: 'no-store' })).json();
  R = createRules(data, extra);
  const id = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  rec = new Recorder({ session: id, mode: 'manual', sink });
  pointer = installPointer({
    onDrop,
    onTap,
    onCut,
    cutPending: (c) => {
      cutStart = c;
      save();
      toast('반대쪽 끝을 누르세요');
    },
    cutMiss: () => toast('칼을 가이드 반대쪽 끝 표적까지 그어요'),
    clearSelect: (id) => {
      sel = demo && id ? { id, t: performance.now() } : null;
      dirty = true;
    },
  });
  document.addEventListener('visibilitychange', () => S?.setPaused('hidden', document.hidden));
  requestAnimationFrame(frame);
  if (demo) {
    addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => {
      lastT = performance.now();
      save();
    });
    keyboard();
    for (const ev of ['pointerdown', 'keydown'])
      addEventListener(
        ev,
        () => {
          if (!modal) sound.unlock();
        },
        true,
      );
    document.addEventListener('click', (e) => {
      if (e.detail === 0 && e.target.dataset.btn) handleBtn(e.target.dataset.btn, { input: 'keyboard' });
    });
    const rotate = () => {
      if (innerHeight > innerWidth && S?.state?.phase === 'cooking' && !modal) openModal('pause');
    };
    addEventListener('resize', rotate);
    document.addEventListener('visibilitychange', () => sound.pause(document.hidden || !!modal));
    for (const name of [
      'window0',
      'dawn0',
      ...['food', 'ask', 'miss', 'guest'].flatMap((n) => Array.from({ length: 12 }, (_, i) => n + i)),
    ]) {
      const img = new Image();
      img.src = 'assets/' + name + '.webp';
      img.decode().catch(() => {});
    }
    home();
  } else showSelect();
}
boot().catch((e) => {
  app.innerHTML = `<div class="screen"><h2>자료를 읽지 못했습니다</h2><pre>${esc(e.stack || e)}</pre><p>python serve.py 로 실행했는지 확인하세요.</p></div>`;
});

function toast(msg) {
  const d = document.createElement('div');
  d.className = 'toast-msg';
  d.textContent = msg;
  document.body.appendChild(d);
  clearTimeout(notice);
  document.querySelectorAll('.toast-msg').forEach((el) => {
    if (el !== d) el.remove();
  });
  notice = setTimeout(() => d.remove(), 1700);
}

// ---------- 날짜 선택 ----------
function dayLoad(day) {
  const keys = [...R.visits(day)];
  if (R.BOOK[day]) keys.push(R.BOOK[day].id);
  let load = 0,
    products = 0;
  for (const k of keys)
    for (const i of R.ORD[k].items) {
      products++;
      load +=
        (i.toast !== '보통') +
        (i.pack !== '즉석') +
        (i.cut !== '통') +
        (i.label !== '무표') +
        (i.press ? 1 : 0) +
        i.steps.length +
        i.changes.length +
        (i.position !== '자유');
    }
  return { load, products, halls: R.visits(day).length };
}

function showSelect() {
  S = null;
  ov.hidden = true;
  modal = null;
  const loads = R.DAYS.map((d) => ({ d, ...dayLoad(d) }));
  const top = [...loads]
    .sort((a, b) => b.load - a.load)
    .slice(0, 6)
    .map((x) => x.d);
  const a = ui.assume,
    B = R.B;
  const prev = ui.day - 1;
  const perkOpts = B.support[String(prev)] ? Object.entries(B.support[String(prev)]) : [];
  app.innerHTML = `<div class="screen">
    <h1>첫차 토스트 · 조리 시제품</h1>
    <p class="muted">날짜를 고르고 시작합니다. 칸의 숫자: 홀 방문 / 제품 수(예약 포함) / 요구 수. 요구 수 상위 6일은 색으로 표시. 보라 '예'는 예약일.</p>
    <div class="days">${loads
      .map(
        (
          x,
        ) => `<div class="day ${x.d === ui.day ? 'sel' : ''} ${top.includes(x.d) ? 'heavy' : ''}" data-day="${x.d}">
      <b>${x.d}</b>${R.CAL[x.d].chapter}장 ${R.BOOK[x.d] ? '<span class="bk">예</span>' : ''}${R.CAL[x.d].works ? ' 공사' : ''}<br>${x.halls}명 / ${x.products}개 / 요구 ${x.load}</div>`,
      )
      .join('')}</div>
    <div class="row" style="align-items:flex-start;gap:16px">
    <div class="panel"><h3>${ui.day}일 앞의 상태 가정</h3>
      <div class="form">
        <label>이전 방문 정답</label><select id="a-hits"><option value="none">없음(친분 혜택 0)</option><option value="all">모두 정답</option></select>
        <label>단골 선택(회신)</label><select id="a-choice"><option value="0">첫째 선택(후원)</option><option value="1">둘째 선택(동네 방식)</option><option value="-1">선택 없음</option></select>
        <label>전날 평균 별</label><select id="a-stars"><option value="none">할인 없음</option><option value="5">${B.starsCut} 이상(자리세 할인)</option></select>
        <label>전날 마감 혜택</label><select id="a-perk"><option value="">없음</option>${perkOpts.map(([k, v]) => `<option value="${k}">${esc(R.data.voice.perks[k])} ${v}</option>`).join('')}</select>
        <label>망 미수리</label><input type="checkbox" id="a-dirty" ${a.dirty ? 'checked' : ''}>
        <label>시작 잔액</label><input id="a-cash" type="number" value="${a.cash ?? B.start}" style="width:110px">
        <label>교대 성공 누적</label><input id="a-shift" type="number" value="${a.shiftCount}" style="width:70px">
      </div>
      <p class="muted">이야기 선택·상점·행사는 이번 범위 밖입니다. 회신은 위 선택으로 합성합니다.</p>
    </div>
    <div class="panel"><h3>시작</h3>
      <button class="primary" id="go" style="font-size:18px">${ui.day}일 시작</button>
      <p class="muted">기록: ${esc(logState)}<br>세션 ${esc(rec.session)}</p>
    </div></div></div>`;
  const setv = (id, v) => {
    document.getElementById(id).value = v;
  };
  setv('a-hits', a.priorHits);
  setv('a-choice', String(a.choice));
  setv('a-stars', a.prevStars);
  if (perkOpts.some(([k]) => k === a.perk)) setv('a-perk', a.perk);
  app.querySelectorAll('[data-day]').forEach(
    (el) =>
      (el.onclick = () => {
        readAssume();
        ui.day = +el.dataset.day;
        showSelect();
      }),
  );
  document.getElementById('go').onclick = () => {
    readAssume();
    startDay();
  };
}
function readAssume() {
  const g = (id) => document.getElementById(id);
  const a = ui.assume;
  a.priorHits = g('a-hits').value;
  a.choice = +g('a-choice').value;
  a.prevStars = g('a-stars').value;
  a.perk = g('a-perk').value;
  a.dirty = g('a-dirty').checked;
  a.cash = +g('a-cash').value;
  a.shiftCount = +g('a-shift').value;
}

function startDay(carry = null, house = null) {
  const a = ui.assume,
    B = R.B;
  const day = ui.day;
  if (!carry) {
    carry = initialCarry(R, day, {
      priorHits: a.priorHits,
      choice: a.choice >= 0 ? a.choice : null,
      cash: a.cash,
      prevStars: a.prevStars === 'none' ? null : B.starsCut,
      shiftCount: a.shiftCount,
    });
  }
  const perk = {};
  if (a.perk && B.support[String(day - 1)]?.[a.perk] !== undefined)
    perk[a.perk] = B.support[String(day - 1)][a.perk];
  rec.mode = 'manual';
  S = new DaySession(R, { day, carry, perk, dirty: a.dirty, recorder: rec, now: () => performance.now(), house });
  S.on(onSessionEvent);
  showMorning();
}

// ---------- 아침 ----------
function showMorning() {
  const day = S.day,
    cal = S.cal,
    V = R.data.voice,
    B = R.B;
  const chStart = R.chapterStartDay(cal.chapter) === day;
  const lessons = V.helpDays.map((d, i) => (d === day ? V.lesson[i] : null)).filter(Boolean);
  const newIng = R.data.ingredients.filter((i) => i.day === day);
  const newMenu = R.data.menus.filter((m) => m.day === day);
  const tag = R.markedTag(day);
  const bk = R.BOOK[day];
  const fills = R.openFillings(day);
  const prevNote =
    lastSummary && lastSummary.day === day - 1
      ? `전날 결과: 정답 ${lastSummary.correct}/${lastSummary.halls} · ${esc(lastSummary.review)}`
      : day === 1
        ? esc(V.firstReport)
        : '';
  app.innerHTML = `<div class="screen">
    <div class="row"><h2>${day}일 · ${cal.chapter}장${chStart ? ` 「${esc(V.chapter[cal.chapter - 1])}」` : ''}</h2><button id="back">날짜 선택</button></div>
    ${day === 1 ? `<p class="panel">${esc(V.open)}</p>` : ''}
    ${prevNote ? `<p class="muted">${prevNote}</p>` : ''}
    <p class="panel"><b>솔잠결동 모닝콜</b> ${esc(cal.news)}</p>
    ${cal.works ? `<p class="panel">🚧 ${esc(V.weather)} (배기 ${B.worksVent}초)</p>` : ''}
    ${lessons.length ? `<div class="panel"><b>오늘의 안내</b><ol>${lessons.map((l) => `<li>${esc(l)}</li>`).join('')}</ol></div>` : ''}
    ${newIng.length || newMenu.length ? `<p class="panel">새 재료: ${newIng.map((i) => `${esc(i.name)}(${esc(i.art)}, ${i.kind}${i.tags.length ? ', ' + i.tags.join('·') : ''})`).join(', ') || '없음'}<br>새 메뉴: ${newMenu.map((m) => `${m.id}(${R.ING[m.bread].name}: ${m.layers.map((l) => R.ING[l].name).join('→')})`).join(', ') || '없음'}</p>` : ''}
    ${
      tag
        ? `<p class="panel">📈 오늘 '${esc(tag)}' 표지 유상 인출 ×${B.markup}: ${R.openIngs(day)
            .filter((i) => R.ING[i].tags.includes(tag))
            .map((i) => `${R.ING[i].name} ${won(R.rnd(B.food[i]))} → ${won(R.rnd(B.food[i] * B.markup))}`)
            .join(', ')}</p>`
        : ''
    }
    ${bk ? `<p class="panel">🔔 예약 · ${esc(bk.name)}: “${esc(R.ORD[bk.id].request)}” — 첫 손님 수락 전에 받을지 정합니다. 조리 시작부터 ${R.pickupLimit()}초 안에 전달.</p>` : ''}
    ${cal.shift ? `<p class="panel">🤝 교대 제안: ${esc(R.personName(R.ORD[cal.shift.order]))}의 주문을 ${esc(cal.shift.recipient)}에게. 현재 ${S.carry.shiftCount}/${B.shiftGoal}</p>` : ''}
    <div class="panel"><b>공동 부엌 준비</b> (한 가지 속, ${B.prep}${S.perk.stock ? '+' + S.perk.stock : ''}단위 무료)
      <select id="prep"><option value="">준비 안 함</option>${fills.map((i) => `<option value="${i}">${esc(R.ING[i].name)} (${won(B.food[i])})</option>`).join('')}</select></div>
    ${S.houseEditable() ? houseEditor() : ''}
    <div class="panel row" style="margin-top:10px">
      <button class="primary" id="open" style="font-size:18px">문 열기</button>
      <span style="width:30px"></span>
      <b>자동 입력</b> 손 <input id="b-hand" type="number" step="0.5" value="${ui.bot.hand}" style="width:50px">초
      반응 <input id="b-react" type="number" step="0.5" value="${ui.bot.react}" style="width:50px">초
      <label><input type="checkbox" id="b-ask" ${ui.bot.ask ? 'checked' : ''}>되묻기</label>
      <select id="b-speed"><option value="0">즉시</option><option value="1">보면서 ×1</option><option value="4">보면서 ×4</option></select>
      <button id="bot">자동으로 하루 진행</button>
    </div>
    <p class="muted">기록: ${esc(logState)}</p></div>`;
  document.getElementById('b-speed').value = String(ui.bot.speed);
  document.getElementById('back').onclick = showSelect;
  document.getElementById('prep').onchange = (e) => S.setPrep(e.target.value);
  if (S.houseEditable()) bindHouse();
  document.getElementById('open').onclick = () => {
    S.openDoor();
    showService();
  };
  document.getElementById('bot').onclick = () => {
    ui.bot.hand = +document.getElementById('b-hand').value;
    ui.bot.react = +document.getElementById('b-react').value;
    ui.bot.ask = document.getElementById('b-ask').checked;
    ui.bot.speed = +document.getElementById('b-speed').value;
    rec.mode = 'bot';
    S.openDoor();
    startBot();
  };
}

function houseEditor() {
  const day = S.day;
  return `<div class="panel"><b>간판 ‘우리집’</b> (빵 한 종 + 속 1~${R.B.limit}개, 아래부터) 현재: ${esc(R.ING[S.house.bread].name)} | ${S.house.layers.map((l) => esc(R.ING[l].name)).join(' → ')}
    <div class="row">빵 <select id="h-bread">${R.openBreads(day)
      .map((b) => `<option value="${b}" ${b === S.house.bread ? 'selected' : ''}>${esc(R.ING[b].name)}</option>`)
      .join('')}</select>
    속 추가 ${R.openFillings(day)
      .map((i) => `<button data-hadd="${i}">${esc(R.ING[i].name)}</button>`)
      .join('')}
    <button id="h-pop">맨 위 빼기</button></div></div>`;
}
function bindHouse() {
  document.getElementById('h-bread').onchange = (e) => {
    S.setHouse({ ...S.house, bread: e.target.value });
    showMorning();
  };
  app.querySelectorAll('[data-hadd]').forEach(
    (b) =>
      (b.onclick = () => {
        if (S.house.layers.length >= R.B.limit) return toast(`속은 ${R.B.limit}개까지`);
        S.setHouse({ ...S.house, layers: [...S.house.layers, b.dataset.hadd] });
        showMorning();
      }),
  );
  document.getElementById('h-pop').onclick = () => {
    if (S.house.layers.length <= 1) return toast('속은 1개 이상');
    S.setHouse({ ...S.house, layers: S.house.layers.slice(0, -1) });
    showMorning();
  };
}

// ---------- 자동 입력 ----------
function startBot() {
  const opt = {
    handMs: Math.round(ui.bot.hand * 1000),
    reactMs: Math.round(ui.bot.react * 1000),
    ask: ui.bot.ask,
  };
  const gen = botDay(S, opt);
  if (!ui.bot.speed) {
    for (let st = gen.next(); !st.done; st = gen.next()) if (st.value > 0) S.advance(st.value);
    botRun = null;
    showSettle();
    return;
  }
  showService();
  botRun = { gen };
  const step = () => {
    if (!botRun) return;
    const st = gen.next();
    if (st.done) {
      botRun = null;
      if (S.phase === 'settled') showSettle();
      return;
    }
    const w = st.value || 0;
    const go = () => {
      if (!botRun) return;
      if (S.paused.size) {
        setTimeout(go, 100);
        return;
      }
      S.advance(w);
      step();
    };
    setTimeout(go, w / ui.bot.speed);
  };
  step();
}

// ---------- 시계 ----------
let lastT = performance.now(),
  acc = 0,
  dirty = true,
  lastRender = 0;
function advance(t) {
  t = Math.max(t, lastT);
  const dt = Math.min(t - lastT, 250);
  lastT = t;
  if (S && S.phase === 'service' && !botRun) {
    acc += dt * (demo && prefs[0] ? R.B.slow : 1);
    const step = Math.floor(acc);
    acc -= step;
    S.advance(step);
  }
}
function frame(t) {
  advance(t);
  if (
    S &&
    S.phase === 'service' &&
    (!demo || dirty || (!modal && S.state.phase === 'cooking')) &&
    document.getElementById('svc') &&
    (dirty || t - lastRender > 100)
  ) {
    renderService();
    dirty = false;
    lastRender = t;
  }
  requestAnimationFrame(frame);
}

function answerText(job) {
  return [job.wants, ...job.alts].map((items) => items.map((w) => specText(R, w)).join('<br>')).join('<br>또는 ');
}

function onSessionEvent(evt) {
  if (demo) {
    const st = S.state;
    if (['job', 'accept', 'result'].includes(evt.type)) {
      resetScene();
      sound.scene(evt.type === 'accept' ? 'work' : 'street');
      sound.fx(
        evt.type === 'job'
          ? 'door'
          : evt.type === 'accept'
            ? 'select'
            : st.result.kind === '정답'
              ? st.result.timing === '지각'
                ? 'late'
                : 'win'
              : st.result.kind === '취소'
                ? 'cancel'
                : 'wrong',
      );
    }
    if (evt.type === 'kitchen') {
      const { src, dst, op, res, arg } = evt;
      let effect = op
        ? { 뒤집기: 'flip', 건지기: 'take', 누르기: 'press', 되돌리기: 'release' }[op] ||
          (op.startsWith('자르기') ? 'cut' : 'select')
        : dst.area === 'griddle'
          ? src.ing === '달걀'
            ? 'egg'
            : 'bread'
          : { rack: 'rack', bags: 'bag', tray: 'take', trash: 'release' }[dst.area] || src.ing || 'bread';
      sound.fx(res.ok ? effect : 'error');
      if (res.ok) {
        if ((op === '건지기' || src?.type === 'grid') && !prefs[4]) {
          const slot = document.querySelector('[data-drop="griddle:' + (arg ?? src.slot) + '"]');
          slot?.animate([{ boxShadow: 'inset 0 0 36px #f8a34388' }, { boxShadow: 'none' }], 850);
        }
        const el = op
          ? document.querySelector('[data-src="grid:' + arg + '"] img')
          : document.querySelector(
              '[data-drop="' + dst.area + (dst.slot === undefined ? '' : ':' + dst.slot) + '"]',
            );
        if (el && !prefs[4])
          el.animate(
            effect === 'flip'
              ? [
                  { transform: 'rotateX(0)' },
                  { transform: 'translateY(-13px) rotateX(95deg)', filter: 'drop-shadow(0 5px #994b20)' },
                  { transform: 'rotateX(180deg)' },
                ]
              : [{ translate: '0 -4px' }, { translate: '0 2px' }, { translate: '0' }],
            190,
          );
      }
    }
  }

  if (demo && evt.type === 'job' && prefs[1]) S.state.revealed = true;
  dirty = true;
  if (['job', 'result', 'booking', 'accept', 'ask'].includes(evt.type)) {
    pair = null;
    sel = null;
    renderOverlay();
  }
  if (evt.type === 'settled' && !botRun) {
    ov.hidden = true;
    if (demo) screen('settle');
    else showSettle();
  }
  if (demo && evt.type === 'result' && S.state.result.kind === '정답') {
    const stamps = (run.stamps ??= []);
    if (!S.state.asked && !S.state.revealed && !stamps.includes(S.state.job.key)) stamps.push(S.state.job.key);
  }
  if (demo && scene === 'service') save();
}

// ---------- 영업 화면 ----------
function showService() {
  app.innerHTML = `<div id="svc"><div id="topbar"></div><div id="left"></div><div id="work"></div><div id="bins"></div></div>`;
  dirty = true;
  renderService();
  renderOverlay();
}

function stateClass(s) {
  return `st-${s}`;
}

function renderService() {
  const live = window.document.getElementById('svc');
  if (!live) return;
  const document = demo ? window.document.implementation.createHTMLDocument('') : window.document;
  if (demo)
    document.body.innerHTML =
      '<div id="svc"><div id="topbar"></div><div id="left"></div><div id="work"></div><div id="bins"></div></div>';

  const s = S.state;
  if (!s) return;
  const scroll = demo
    ? ['left', 'plate', 'board', 'paper'].map((id) => [id, document.getElementById(id)?.scrollTop || 0])
    : [];
  if (demo) window.document.body.classList.toggle('counter', s.phase !== 'cooking');
  const job = s.job,
    k = s.kitchen,
    B = R.B;
  // 상단
  let clock = '';
  if (s.phase === 'cooking' || s.phase === 'done') {
    const e = s.elapsed / 1000;
    if (job.type === 'hall') {
      const th = R.thresholds(job.n, S.carry.hits[job.order.person] || 0, S.perk.time || 0, S.tools);
      clock = `<span class="clock ${e > th.late ? 'over' : e > th.quick ? 'warn' : ''}">${e.toFixed(1)}초</span> 빠름 ≤${th.quick} · 지각 >${th.late}`;
    } else {
      const lim = R.pickupLimit(S.tools);
      clock = `<span class="clock ${e > lim * 0.8 ? 'warn' : ''}">예약 ${e.toFixed(1)} / ${lim}초</span>`;
    }
  }
  const jobsLeft = S.jobs.length - S.idx - 1;
  document.getElementById('topbar').innerHTML =
    `<b>${S.day}일</b> <span>${s.no}번째 · ${job.type === 'booking' ? '예약 ' : ''}${esc(job.name)} (남은 순번 ${jobsLeft})</span>
    ${clock} <span style="flex:1"></span>${S.paused.size ? '<b>⏸ 멈춤</b>' : ''} ${botRun ? '<b>🤖 자동 입력</b>' : ''}
    <button data-btn="pause">일시정지</button>`;
  // 왼쪽
  const p = R.PEOPLE[job.order.person];
  document.getElementById('left').innerHTML = `
    <div class="who">${job.type === 'booking' ? '🔔 ' : ''}${esc(job.name)}</div>
    ${p ? `<div class="muted">${esc(p.look)}</div>` : ''}
    <div class="req">${job.echo ? `“${esc(job.echo)}”<br>` : ''}${esc(job.order.request)}${job.reply ? `<br>${esc(job.reply)}` : ''}</div>
    ${s.asked ? `<div class="hint">단서: ${esc(job.order.hint)}</div>` : `<button data-btn="ask">되묻기 (+${B.ask}초${job.type === 'hall' ? ', 눈썰미 수당 없음' : ''})</button>`}
    <div class="row"><button data-btn="notebook">수첩 ⏸</button><button data-btn="dex">도감 ⏸</button></div>
    <div class="band">말이 없으면: ${esc(R.ING[R.extra.plainBread].name)} 두 장 · 네 면 보통 · 통째 · 즉석 · 무표 · 누르지 않음 · 손질 없음. 위치를 말하지 않으면 속 순서는 자유.</div>
    <div class="muted">제품 ${job.n}개 · 대금 ${won(job.bill)}${s.shift === true ? ' · 교대 맡김' : ''}</div>
    <div style="flex:1"></div>
    ${
      s.phase === 'cooking'
        ? `<button class="primary" data-btn="deliver" style="font-size:17px">${job.type === 'booking' ? '예약 전달' : '건네기'}</button>
    <button class="danger" data-btn="cancel">주문 취소</button>`
        : ''
    }`;
  // 작업대
  const W = document.getElementById('work');
  if (!k) {
    W.innerHTML = `<div class="zone" style="grid-row:1/5;display:flex;align-items:center;justify-content:center;color:#ccc">${job.type === 'booking' ? '예약 대기 중: 다음 손님은 예약이 끝난 뒤에 받습니다' : '주문을 읽는 중'}</div>`;
  } else {
    const isSel = (id) => (sel && sel.id === id ? 'sel' : '');
    const breadItem = (g, src, tapAttr) => {
      const max = B.burn * 1.15 * 1000;
      const down = g.faces[g.down],
        up = g.faces[1 - g.down];
      const ds = R.breadFaceState(down / 1000),
        us = R.breadFaceState(up / 1000);
      const fillCol = { 설익음: '#e8dcb5', 보통: '#e2b45a', 바삭: '#a8692a', 탐: '#111' }[ds];
      return `<div class="item ${isSel(src)}" data-src="${src}" ${tapAttr}>
        <b>${esc(R.ING[g.ing].name)}</b>${g.window ? ' ▢창' : ''}
        <div>윗면 <span class="face ${stateClass(us)}">${us}</span></div>
        <div class="gauge"><div class="fill" style="width:${Math.min(100, (down / max) * 100)}%;background:${fillCol}"></div>
          ${[B.face, B.crisp, B.burn].map((m) => `<div class="mark" style="left:${((m * 1000) / max) * 100}%"></div>`).join('')}</div>
        <div>굽는 면 <span class="face ${stateClass(ds)}">${ds}</span></div></div>`;
    };
    const panItem = (g, src, tapAttr) => {
      const max = B.char * 1.15 * 1000,
        st = R.panState(g.heat / 1000);
      const fillCol = { 설익음: '#e8c9c0', 알맞음: '#d9795f', 탐: '#111' }[st];
      return `<div class="item pan ${isSel(src)}" data-src="${src}" ${tapAttr}><b>${esc(R.ING[g.ing].name)}</b>
        <div class="gauge"><div class="fill" style="width:${Math.min(100, (g.heat / max) * 100)}%;background:${fillCol}"></div>
        ${[B.pan, B.char].map((m) => `<div class="mark" style="left:${((m * 1000) / max) * 100}%"></div>`).join('')}</div>
        <span class="face ${stateClass(st)}">${st}</span></div>`;
    };
    const slots = k.griddle
      .map(
        (g, i) =>
          `<div class="slot" data-drop="griddle:${i}">${
            !g
              ? '<span class="muted">빈 칸</span>'
              : g.kind === 'bread'
                ? breadItem(g, `grid:${i}`, `data-tap="flip:${i}"`) +
                  `<button data-btn="take:${i}">건지기</button>`
                : panItem(g, `grid:${i}`, `data-tap="take:${i}"`)
          }</div>`,
      )
      .join('');
    const prep = S.stepsOpen.has('창내기')
      ? `<div class="prepboard" data-drop="prep"><div class="ttl" style="font-size:12px;color:#fff">창내기 틀</div>${k.prep ? `<div class="item ${isSel('prep')}" data-src="prep"><b>${esc(R.ING[k.prep.ing].name)}</b> ▢창<br><span class="muted">철판으로</span></div>` : ''}</div>`
      : '';
    const tray = k.tray
      .map(
        (p) =>
          `<div class="item ${p.kind} ${k.usable(p) ? '' : 'bad'} ${isSel('tray:' + p.uid)}" data-src="tray:${p.uid}">${partHtml(k, p)}</div>`,
      )
      .join('');
    const asm = k.asm.map((st, i) => asmHtml(k, st, i, isSel)).join('');
    const rack = k.rack
      .map((r, i) =>
        r
          ? `<div class="bag ${isSel('rack:' + i)}" data-src="rack:${i}">💧 배기 ${sec(r.remain)}초<div class="ventbar" style="width:${(r.remain / r.total) * 100}%"></div><span class="muted">끌어서 회수</span></div>`
          : '<span class="muted">빈 망</span>',
      )
      .join('');
    const bags = k.bags
      .map((b, i) =>
        b
          ? `<div class="bag ${isSel('bag:' + i)}" data-src="bag:${i}" data-tap="label:${i}"><b>${b.pack === '도시락' ? '🍱 도시락' : '🛍 즉석'}</b> <span class="lb">${{ 무표: '무표', 시장: '시장○', 병원: '병원□' }[b.label]}</span><br>${esc(specText(R, b.spec))}</div>`
          : `<span class="muted">빈 봉투 칸</span>`,
      )
      .join('');
    W.innerHTML = `
      <div class="zone"><div class="ttl">철판 (빵: 탭=뒤집기 / 판 속: 탭=건지기 / 끌어서 트레이·조립 칸)</div><div class="griddle">${slots}${prep}</div></div>
      <div class="zone"><div class="ttl">트레이 (${k.tray.length}/${k.trayCap})</div><div class="tray" data-drop="tray">${tray}</div></div>
      <div class="zone" style="min-height:0;overflow:auto"><div class="ttl">조립 칸 (아랫빵 → 속 → 같은 빵으로 덮기)</div><div class="asmrow">${asm}</div></div>
      <div class="bottomrow">
        <div class="zone"><div class="ttl">식힘망 (도시락 ${sec(k.ventMs)}초)</div><div class="rack" data-drop="rack">${rack}</div></div>
        <div class="zone"><div class="ttl">완성품 봉투 (탭=라벨 바꾸기)</div><div class="bags" data-drop="bags">${bags}</div></div>
        <div class="zone"><div class="ttl">폐기</div><div class="trash" data-drop="trash">🗑</div></div>
      </div>`;
  }
  // 재료함
  const day = S.day;
  const tag = R.markedTag(day);
  document.getElementById('bins').innerHTML = R.openIngs(day)
    .map((i) => {
      const g = R.ING[i];
      const mk = tag && g.tags.includes(tag);
      const free = S.free?.[i] || 0;
      const cost = R.rnd(B.food[i] * (mk ? B.markup : 1));
      return `<div class="bin k-${g.kind} ${mk ? 'mk' : ''} ${sel && sel.id === 'bin:' + i ? 'sel' : ''}" data-src="bin:${i}"><b>${esc(g.name)}</b> <span class="tg2">${g.kind}</span><br>
      <span class="tg2">${esc(g.art)}${g.tags.length ? ' · ' + g.tags.join('·') : ''}</span><br>${free ? `무료 ${free}` : won(cost)}</div>`;
    })
    .join('');
  if (demo && k) {
    paint(k, s, document);
    for (const [id, y] of scroll) if (y) document.getElementById(id).scrollTop = y;
  }
  if (demo) {
    const root = document.getElementById('svc');
    controls(root);
    const active = window.document.activeElement;
    const key = ['src', 'drop', 'btn', 'cut'].find((k) => active?.dataset[k]);
    const identity = key && active.dataset[key];
    patch(live, root);
    if (key && (!active.isConnected || (live.contains(active) && active.dataset[key] !== identity))) {
      const next = live.querySelector(`[data-${key}="${CSS.escape(identity)}"]`);
      (next || live.querySelector('[data-drop="asm:0"]'))?.focus({ preventScroll: true });
    }
    if (s.phase === 'cooking') sound.heat(k.griddle);
  }
}

function partHtml(k, p) {
  if (p.kind === 'bread')
    return `<b>${esc(R.ING[p.ing].name)}</b>${p.window ? '▢창' : ''} ${p.faces.map((f) => `<span class="face ${stateClass(R.breadFaceState(f / 1000))}">${R.breadFaceState(f / 1000)}</span>`).join('')}`;
  if (p.kind === 'pan')
    return `<b>${esc(R.ING[p.ing].name)}</b> <span class="face ${stateClass(R.panState(p.heat / 1000))}">${R.panState(p.heat / 1000)}</span>`;
  return `<b>${esc(R.ING[p.ing].name)}</b>`;
}

function asmHtml(k, st, i, isSel) {
  if (!st)
    return `<div class="asm" data-drop="asm:${i}"><span class="muted">조립 ${i + 1}: 아랫빵을 놓으세요</span></div>`;
  const ly = (p, br) => `<div class="ly ${br ? 'br' : ''}">${partHtml(k, p)}</div>`;
  const stack = [ly(st.bottom, true), ...st.layers.map((p) => ly(p)), ...(st.top ? [ly(st.top, true)] : [])].join(
    '',
  );
  const status = [
    st.steps.includes('귀떼기') ? '귀 뗌' : '',
    st.pressed ? '눌림' : '',
    st.cut !== '통' ? st.cut + ' 자름' : '',
    st.steps.includes('따로싸기') ? '따로 쌈' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const tools = [];
  if (!st.covered) tools.push(`<button data-btn="unstack:${i}">맨 위 되돌리기</button>`);
  else {
    if (S.stepsOpen.has('귀떼기'))
      tools.push(
        `<button data-btn="trim:${i}" ${st.steps.includes('귀떼기') || st.pressed || st.cut !== '통' ? 'disabled' : ''}>귀떼기</button>`,
      );
    tools.push(`<button data-btn="press:${i}" ${st.pressed || st.cut !== '통' ? 'disabled' : ''}>누르기</button>`);
    if (S.stepsOpen.has('따로싸기'))
      tools.push(
        `<button data-btn="wrap:${i}" ${st.cut === '통' || st.steps.includes('따로싸기') ? 'disabled' : ''}>따로싸기</button>`,
      );
    if (st.cut === '통') tools.push(cutPad(i));
  }
  return `<div class="asm" data-drop="asm:${i}"><div class="stackwrap">
    ${st.covered ? `<div class="prodhandle ${isSel('prod:' + i)}" data-src="prod:${i}">토스트 ${i + 1} ✋ 봉투·식힘망으로</div>` : `<div class="muted" style="color:#eee">조립 ${i + 1}</div>`}
    <div class="stack">${stack}</div>${status ? `<div style="font-size:12px">${status}</div>` : ''}</div>
    <div class="tools">${tools.join('')}</div></div>`;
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

// ---------- 입력 처리 ----------
const parseSrc = (id) => {
  const [t, v] = id.split(':');
  if (t === 'bin') return { type: 'bin', ing: v };
  if (t === 'prep') return { type: 'prep' };
  if (t === 'tray') return { type: 'tray', uid: +v };
  return { type: t, slot: +v };
};
const parseDst = (id) => {
  const [a, v] = id.split(':');
  return v === undefined ? { area: a } : { area: a, slot: +v };
};
const busy = () => !S || S.phase !== 'service' || botRun || modal || !ov.hidden;

function report(res) {
  if (demo && res && !res.ok) {
    const recovery = /가득/.test(res.err)
      ? '트레이에서 조립 칸으로 옮기거나 폐기하세요'
      : /익|탄|타서|구운/.test(res.err)
        ? '못 쓰는 재료는 폐기하고 다시 구워요'
        : '재료를 다시 고르고 표시된 칸에 놓아요';
    if (!prefs[4])
      document
        .querySelector('.sel')
        ?.animate([{ translate: '-6px' }, { translate: '6px' }, { translate: '0' }], 170);
    toast(res.err + ' · ' + recovery);
    dirty = true;
    return;
  }
  if (res && !res.ok && res.err) toast(res.err + (demo ? ' · 다시 선택해 표시된 칸에 놓아요' : ''));
  dirty = true;
}

function onDrop(srcId, dstId, meta) {
  if (demo) advance(performance.now());
  if (busy()) return;
  if (!dstId) {
    sel = null;
    report({ ok: false, err: '놓을 곳이 아니에요' });
    return;
  }
  report(S.route(parseSrc(srcId), parseDst(dstId), meta));
  sel = null;
}

function onTap(el, meta) {
  if (demo && modal) return;
  if (demo) advance(performance.now());
  if (!S || S.phase !== 'service' || botRun) return;
  const btn = el.closest('[data-btn]');
  if (btn) return handleBtn(btn.dataset.btn, meta);
  if (busy()) return;
  const tap = el.closest('[data-tap]');
  if (tap) {
    const [op, v] = tap.dataset.tap.split(':');
    const name = { flip: '뒤집기', take: '건지기', label: '라벨' }[op];
    sel = null;
    if (demo && op === 'flip' && pair !== null) {
      if (pair === -1) {
        pair = +v;
        toast('다른 빵을 누르세요');
        return;
      }
      if (pair === +v) return;
      if (safeBread(pair)) S.tap(name, pair, meta);
      pair = null;
    }
    return report(S.tap(name, +v, meta));
  }
  const src = el.closest('[data-src]');
  if (src) {
    const id = src.dataset.src;
    sel = sel && sel.id === id ? null : { id, t: performance.now() };
    if (demo) sound.fx(sel ? 'select' : 'release');
    dirty = true;
    return;
  }
  const drop = el.closest('[data-drop]');
  if (drop && sel) {
    const m = { input: meta.input + '-tap', dragMs: Math.round(performance.now() - sel.t) };
    const s0 = sel;
    sel = null;
    report(S.route(parseSrc(s0.id), parseDst(drop.dataset.drop), m));
  }
}

function onCut(a, b, meta) {
  cutStart = null;
  document.querySelectorAll('.toast-msg').forEach((x) => x.remove());
  if (demo) advance(performance.now());
  if (busy()) return;
  const [ia, pa] = a.split(':'),
    [ib, pb] = b.split(':');
  if (ia !== ib) return;
  const pair = [pa, pb].sort().join('-');
  const dir = { 'B-T': '세로', 'BR-TL': '사선', 'BL-TR': '사선' }[pair];
  if (!dir) return toast('가이드 한쪽 끝에서 반대쪽 끝까지 그어요');
  report(S.tap('자르기:' + dir, +ia, meta));
}

function handleBtn(b, meta) {
  const [op, v] = b.split(':');
  if (op === 'guide') {
    run.guide = !run.guide;
    run.help = (run.help || 0) + 1;
    dirty = true;
    save();
    return;
  }
  if (op === 'clear') {
    if (demo) sound.fx('release');
    sel = null;
    dirty = true;
    return;
  }
  if (op === 'pair') {
    pair = pair === null ? -1 : null;
    dirty = true;
    return;
  }
  if (op === 'pause') {
    openModal('pause');
    return;
  }
  if (busy()) return;
  const s = S.state;
  switch (op) {
    case 'ask':
      S.ask(meta);
      dirty = true;
      break;
    case 'notebook':
      openModal('notebook');
      break;
    case 'dex':
      openModal('dex');
      break;
    case 'deliver': {
      if (demo && s.kitchen.rack.some(Boolean)) return toast('김이 다 빠지고 봉투에 담길 때까지 기다려요');
      if (demo && s.kitchen.bags.some(Boolean)) sound.fx('hand');
      const r = S.deliver(false, meta);
      if (r.needConfirm) openModal('confirmShort', r);
      break;
    }
    case 'cancel':
      openModal('confirmCancel');
      break;
    case 'take':
      report(S.tap('건지기', +v, meta));
      break;
    case 'unstack':
      report(S.tap('되돌리기', +v, meta));
      break;
    case 'trim':
      report(S.tap('귀떼기', +v, meta));
      break;
    case 'press':
      report(S.tap('누르기', +v, meta));
      break;
    case 'wrap':
      report(S.tap('따로싸기', +v, meta));
      break;
    default:
      break;
  }
  void s;
}

// ---------- 창 ----------
function openModal(kind, arg) {
  if (demo) {
    backFocus = document.activeElement;
    pointer.resetCut();
    sound.fx('book');
    sound.pause(true);
  }
  modal = kind;
  S.setPaused('modal', true);
  renderOverlay(arg);
  ov.querySelector('button')?.focus();
}
function closeModal() {
  modal = null;
  if (demo) {
    sound.pause(false);
    app.inert = false;
    backFocus?.focus();
    backFocus = null;
    pointer.restoreCut(cutStart);
    lastT = performance.now();
  }
  S.setPaused('modal', false);
  renderOverlay();
}

function recallHtml(ids, depth = 0) {
  if (!ids.length || depth > 4) return '';
  return `<ul>${ids
    .map((id) => {
      const o = R.ORD[id];
      return `<li>${o.day}일 · ${esc(R.personName(o))}: “${esc(o.request)}”${recallHtml(o.recall, depth + 1)}</li>`;
    })
    .join('')}</ul>`;
}

function renderOverlay(arg) {
  if (demo) app.inert = !!modal;
  if (demo && !modal && !document.hidden) sound.pause(false);
  if (!S || S.phase !== 'service') {
    ov.hidden = true;
    return;
  }
  const s = S.state,
    job = s.job,
    B = R.B,
    V = R.data.voice;
  let html = '';
  const btns = [];
  if (modal === 'pause') {
    html = `<h2>⏸ 일시정지</h2><p>철판·시계·예약 기한이 모두 멈췄습니다.</p>`;
    btns.push(
      ['계속', closeModal, 'primary'],
      [
        demo ? '저장 후 타이틀' : '이 날 그만두고 날짜 선택',
        () => {
          if (demo) {
            save();
            home();
            return;
          }
          modal = null;
          botRun = null;
          showSelect();
        },
      ],
    );
  } else if (modal === 'notebook') {
    const past = R.data.orders.filter((o) => o.person === job.order.person && o.day < S.day);
    html = `<h2>수첩 ⏸</h2><h3>이 주문이 가리키는 말</h3>${recallHtml(job.order.recall) || '<p class="muted">없음</p>'}
      <h3>${esc(job.name)}의 지난 방문</h3>${past.length ? `<ul>${past.map((o) => `<li>${o.day}일: “${esc(o.request)}”</li>`).join('')}</ul>` : '<p class="muted">처음 온 손님</p>'}`;
    btns.push(['닫기', closeModal, 'primary']);
  } else if (modal === 'dex') {
    html = `<h2>도감 ⏸</h2><h3>재료</h3><p>${R.openIngs(S.day)
      .map((i) => {
        const g = R.ING[i];
        return `<b>${esc(g.name)}</b>(${esc(g.art)}, ${g.kind}${g.tags.length ? ', ' + g.tags.join('·') : ''})`;
      })
      .join(' · ')}</p>
      <h3>메뉴 (아래 → 위)</h3><p>${R.openMenus(S.day)
        .map(
          (m) =>
            `<b>${m}</b> ${esc(R.ING[R.MEN[m].bread].name)}: ${R.MEN[m].layers.map((l) => esc(R.ING[l].name)).join('→') || '속 없음'}`,
        )
        .join('<br>')}</p>
      ${S.houseEditable() ? `<p><b>우리집</b> ${esc(R.ING[S.house.bread].name)}: ${S.house.layers.map((l) => esc(R.ING[l].name)).join('→')}</p>` : ''}
      <h3>굽기</h3><p>빵 면: ${B.face}초 미만 설익음 · ${B.crisp}초 미만 보통 · ${B.burn}초 미만 바삭 · 이후 탐. 판 속: ${B.pan}~${B.char}초.</p>`;
    btns.push(['닫기', closeModal, 'primary']);
  } else if (modal === 'confirmShort') {
    html = `<h2>봉투가 ${arg.have}개입니다</h2><p>주문은 ${arg.want}개입니다. 이대로 건네면 오답으로 확정됩니다.</p>`;
    btns.push(
      [
        '그래도 건네기',
        () => {
          modal = null;
          S.setPaused('modal', false);
          S.deliver(true, { input: 'confirm' });
        },
        'danger',
      ],
      ['돌아가기', closeModal, 'primary'],
    );
  } else if (modal === 'confirmCancel') {
    html = `<h2>주문을 취소할까요?</h2><p>대금 ${won(job.bill)}을 환불하고, 쓴 재료비는 돌아오지 않습니다.</p>`;
    btns.push(
      [
        '취소 확정',
        () => {
          modal = null;
          S.setPaused('modal', false);
          S.cancel({ input: 'confirm' });
        },
        'danger',
      ],
      ['돌아가기', closeModal, 'primary'],
    );
  } else if (s.phase === 'reading') {
    const p = R.PEOPLE[job.order.person];
    const visitNo = R.data.orders.filter((o) => o.person === job.order.person && o.day <= S.day).length;
    const shift = S.isShiftOrder() ? S.cal.shift : null;
    html = `<h2>${esc(job.name)}</h2><p class="muted">${p ? esc(p.look) : ''} · ${visitNo <= 1 ? '처음 온 손님' : visitNo + '번째 방문'}</p>
      ${job.echo ? `<p>“${esc(job.echo)}”</p>` : ''}<p class="req" style="font-size:17px">${esc(job.order.request)}${job.reply ? `<br>${esc(job.reply)}` : ''}</p>
      ${job.order.recall.length ? `<details><summary>수첩: 이 주문이 가리키는 말</summary>${recallHtml(job.order.recall)}</details>` : ''}
      <p>${s.asked ? `<span class="hint">단서: ${esc(job.order.hint)}</span>` : `<button id="ov-ask">되묻기 (+${B.ask}초, 눈썰미 수당 없음)</button>`} 제품 ${job.n}개 · ${won(job.bill)}</p>
      ${
        S.needsBookingDecision()
          ? `<div class="panel">🔔 <b>예약 · ${esc(S.bookingJob.name)}</b>: “${esc(S.bookingJob.order.request)}”<br>제품 ${S.bookingJob.n}개 · ${won(S.bookingJob.bill)} + 수당 ${won(B.pickupPay)} · 첫 손님 다음 차례, 조리 시작부터 ${R.pickupLimit()}초.<br>
        <button id="bk-yes" class="primary">예약 수락</button> <button id="bk-no">지나보내기</button></div>`
          : S.bookingDecision === 'accepted' && S.idx === 0
            ? '<p class="muted">예약 수락함: 이 손님 다음에 예약을 만듭니다.</p>'
            : ''
      }
      ${
        shift
          ? `<div class="panel">🤝 교대 제안: 이 주문을 <b>${esc(shift.recipient)}</b>에게 맡길까요? 맡기면 팁 전체가 포장비가 되고, 정답이면 교대 기록 한 칸. 현재 ${S.carry.shiftCount}/${B.shiftGoal}.<br>
        <label><input type="radio" name="sh" value="1" checked> 교대 맡기</label> <label><input type="radio" name="sh" value="0"> 직접 수령</label></div>`
          : ''
      }`;
    btns.push([
      '수락하고 조리 시작',
      () => {
        const r = S.accept(
          {
            shift:
              !!document.querySelector('input[name=sh]:checked')?.value &&
              document.querySelector('input[name=sh]:checked').value === '1',
          },
          { input: 'click' },
        );
        if (!r.ok) toast(r.err);
      },
      'primary',
    ]);
  } else if (s.phase === 'bookingWait') {
    html = `<h2>🔔 예약 · ${esc(job.name)}</h2><p class="req" style="font-size:17px">${esc(job.order.request)}</p>
      <p>${s.asked ? `<span class="hint">단서: ${esc(job.order.hint)}</span>` : `<button id="ov-ask">되묻기 (시작하면 +${B.ask}초)</button>`} 제품 ${job.n}개</p>
      <p>‘예약 조리 시작’을 누르면 ${R.pickupLimit()}초 기한이 흐릅니다. 예약이 끝날 때까지 다음 손님은 받지 않습니다.</p>
      ${S.cal.works ? `<p class="muted">${esc(V.weather)}</p>` : ''}`;
    btns.push(
      ['예약 조리 시작', () => S.startBooking({ input: 'click' }), 'primary'],
      ['예약 취소(환불)', () => S.cancel({ input: 'click' }), 'danger'],
    );
  } else if (s.phase === 'done') {
    const r = s.result;
    const good = r.kind === '정답';
    const extraLine = r.shiftLine ? `<p>🤝 ${esc(r.shiftLine)}</p>` : '';
    const rows = [
      ['대금', job.bill],
      ['팁', r.tip],
      ['단골 팁', r.memberTip],
      ['눈썰미 수당', r.insight],
      ['예약 수당', r.pickupPay],
      ['환불', -r.refund],
      ['이 주문 재료비', -s.drawCost],
    ].filter(([, v]) => v);
    const lim = job.type === 'hall' ? `빠름 ≤${r.quick}초 · 지각 >${r.late}초` : `기한 ${r.limit}초`;
    html = `<h2 class="${good ? 'ok' : 'ng'}">${r.kind}${r.timing ? ' · ' + r.timing : ''}</h2>
      <p>걸린 시간 ${sec(s.elapsed)}초 (${lim})${s.asked ? ' · 되묻기 사용' : ''}${r.stars !== null ? ` · 별 ${r.stars}` : ''}</p>
      ${r.line ? `<p class="req">${esc(r.line)}</p>` : ''}${r.faultText && r.kind !== '취소' ? `<p class="ng">${esc(r.faultText)}</p>` : ''}${extraLine}
      ${s.submitted && s.submitted.length ? `<details><summary>내 단면</summary><ul>${s.submitted.map((g) => `<li>${esc(specText(R, g))}</li>`).join('')}</ul></details>` : ''}
      <table class="led">${rows.map(([n, v]) => `<tr><td>${n}</td><td>${won(v)}</td></tr>`).join('')}</table>
      <p class="muted">폐기 ${r.discarded}단위 · 남은 물품 ${r.unused}단위는 버립니다.</p>`;
    const last = S.idx >= S.jobs.length - 1;
    btns.push([
      last ? '마감하고 정산' : '다음 손님',
      () => {
        if (demo && !prefs[4] && !last) {
          const actor = ov.querySelector('.actor')?.cloneNode(true);
          if (actor) {
            actor.classList.add('leaving');
            document.body.append(actor);
            actor.animate(
              [
                { translate: '0', opacity: 1 },
                { translate: '-28%', opacity: 0 },
              ],
              { duration: 210, easing: 'ease-in', fill: 'forwards' },
            ).onfinish = () => actor.remove();
          }
        }
        S.next();
      },
      'primary',
    ]);
  } else {
    ov.hidden = true;
    return;
  }
  if (botRun && !modal) {
    ov.hidden = true;
    return;
  }
  if (demo) {
    if (modal === 'pause') html += settings();
    if (modal === 'notebook') html += '<p>눈썰미 도장 ' + (run.stamps?.length || 0) + '개</p>';
    ov.classList.toggle('windowView', !modal);
    if (!modal) html = player(s) + html;
    if (!modal && s.phase === 'done' && s.result.kind === '오답')
      html = html.replace(
        '<p class="ng">',
        '<p>“' +
          ([
            '제 아침이 조금 달라요.',
            '다음 차 전에는 부탁드려요.',
            '다음엔 같이 확인해 봐요.',
            '내일 다시 올게요.',
          ][S.idx] || '다시 부탁드려요.') +
          '”</p><p class="ng">',
      );
    if (!modal && s.phase === 'done')
      html = html.replace('<table', '<details><summary>정산 내역</summary><table') + '</details>';

    if (modal === 'notebook')
      html +=
        run.notes.join('<br>') +
        S.results.map((x) => '<p>' + x.job.name + ' · ' + x.job.order.request + '</p>').join('');
    if (!modal && s.phase === 'reading') {
      btns.push(
        ['수첩', () => openModal('notebook')],
        ['도감', () => openModal('dex')],
        ['일시정지', () => openModal('pause')],
      );
    }
    if (modal === 'notebook') html += '<p>오늘 방송 · ' + S.cal.news + '</p>';
    if (!modal && s.phase === 'reading' && prefs[1]) html += answerText(job);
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
  document.getElementById('bk-yes')?.addEventListener('click', () => S.decideBooking(true, { input: 'click' }));
  document.getElementById('bk-no')?.addEventListener('click', () => S.decideBooking(false, { input: 'click' }));
  ov.hidden = false;
  if (demo && modal) ov.setAttribute('role', 'dialog');
  else ov.removeAttribute('role');
}

// ---------- 정산 ----------
function showSettle() {
  ov.hidden = true;
  modal = null;
  const m = S.summary;
  lastSummary = m;
  flush();
  const rows = [
    ['매출(수락한 대금)', m.revenue],
    ['팁', m.tips],
    ['눈썰미 수당', m.insight],
    ['예약 수당', m.pickupPay],
    ['환불', -m.refunds],
    ['재료 인출', -m.draws],
    ['자리세', -m.rent],
  ];
  const list = S.results
    .map(
      (x) =>
        `<tr><td>${x.job.type === 'booking' ? '🔔' : ''}${esc(x.job.name)} <span class="muted">${x.job.key}</span></td><td>${x.res.kind}</td><td>${x.res.timing}</td><td>${sec(x.elapsed)}초</td><td>${x.asked ? '되묻기' : ''}</td><td class="muted">${esc(x.res.faultText)}</td></tr>`,
    )
    .join('');
  app.innerHTML = `<div class="screen"><h2>${m.day}일 정산</h2>
    <div class="row" style="align-items:flex-start;gap:20px">
    <div class="panel"><table class="led">${rows.map(([n, v]) => `<tr><td>${n}</td><td>${won(v)}</td></tr>`).join('')}
      <tr><td><b>오늘 순익</b></td><td><b>${won(m.net)}</b></td></tr><tr><td>잔액</td><td>${won(m.cash)}</td></tr>
      ${m.relief ? `<tr><td>긴급 운영비</td><td>${won(m.relief)}</td></tr>` : ''}</table>
      ${m.relief ? `<p>${esc(R.data.voice.help)}</p>` : ''}</div>
    <div class="panel">홀 정답 ${m.correct}/${m.halls} (빠름 ${m.quick} · 보통 ${m.normal} · 지각 ${m.late}) · 평균 별 ${m.avg?.toFixed(2) ?? '-'}<br>
      예약: ${m.booking === 'none' ? '없음' : m.booking === 'accepted' ? '수락 · ' + m.bookingResult : '거절'}<br>
      하루 실제 ${m.dayReal.toFixed(0)}초 (영업 ${m.serviceReal.toFixed(0)}초) · 조리 게임 시간 ${m.gameS.toFixed(0)}초<br>
      <p class="req">${esc(m.review)}</p></div></div>
    <table class="led" style="margin:10px 0">${list}</table>
    <div class="row"><button class="primary" id="next" ${m.day >= Math.max(...R.DAYS) ? 'disabled' : ''}>다음 날 계속 (${m.day + 1}일)</button>
      <button id="sel">날짜 선택</button><button id="dl">CSV 내려받기</button></div>
    <p class="muted" id="logst">기록: ${esc(logState)}</p></div>`;
  setTimeout(() => {
    const el = document.getElementById('logst');
    if (el) el.textContent = '기록: ' + logState;
  }, 1200);
  document.getElementById('sel').onclick = showSelect;
  document.getElementById('dl').onclick = downloadCsv;
  document.getElementById('next').onclick = () => {
    const carry = S.carryOut,
      house = S.house;
    ui.day = m.day + 1;
    ui.assume.perk = '';
    startDay(carry, house);
  };
}

void LABELS;

// 디버그·UI 자동 시험용 읽기 핸들
window.__proto = {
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
const demo = new URLSearchParams(location.search).get('lab') !== '1';
let run,
  prefs = {},
  audio,
  scene,
  lastSave = '',
  warning = false;
const food = ['식빵', '달걀', '햄', '치즈', '채', '딸기', '버터', '소금'];
const pic = (i) => `<img draggable="false" src="assets/food${i}.webp">`;
const face = (id) =>
  `<img class="portrait" src="assets/guest${Number(id.slice(1)) + (id[0] == 'c' ? 8 : -1)}.webp">`;
function warn(conflict = false) {
  if (!warning)
    document.body.insertAdjacentHTML(
      'beforeend',
      `<strong style="position:fixed;top:0;background:white;color:red;z-index:9999">${conflict ? '다른 탭에서 기록이 바뀌어 저장을 멈췄어요. 새로고침해서 이어 주세요.' : '저장 실패 · 창을 닫으면 진행이 사라질 수 있어요'}</strong>`,
    );
  warning = true;
}
function write(k, x) {
  storeValue(k, x, warn);
}
function save() {
  if (!demo || !run || !S) return;
  const session = JSON.parse(
    JSON.stringify(S, (k, v) =>
      ['r', 'B', 'paused', 'listeners', 'stepsOpen', 'rec'].includes(k) ? undefined : v,
    ),
  );
  const x = { version: 1, edition: '857a1c6', balance: R.B, session, scene, run, prefs, cutStart };
  const str = JSON.stringify(x);
  if (lastSave === str) return;
  const prev = read(run.slot);
  if ((prev?.revision || 0) !== revision) {
    warn(true);
    return;
  }
  x.revision = revision + 1;
  x.saved = Date.now();
  x.cutStart = cutStart;

  if (valid(prev)) write(run.slot + 'b', prev);
  write(run.slot, x);
  if (read(run.slot)?.revision === x.revision) {
    revision = x.revision;
    lastSave = str;
  }
}
// Recreate session callbacks before hydrating the saved griddle and ledger.
function resume(x) {
  const latest = read(x.run.slot);
  if (valid(latest) && latest.revision !== x.revision) x = latest;
  run = x.run;
  revision = latest?.revision || 0;
  lastSave = '';
  prefs = { ...x.prefs, ...read('prefs') };
  const d = x.session;
  start(d.day, d.carry);
  Object.assign(S, d);
  if (S.state?.kitchen) {
    const old = S.state.kitchen;
    S.openKitchen(true);
    Object.assign(S.state.kitchen, old);
  }
  screen(x.scene);
  if (scene === 'service') {
    openModal('pause');
    cutStart = x.cutStart;
    pointer.restoreCut(cutStart);
  }
}
function start(day, carry) {
  S = new DaySession(R, { day, carry, tools: run.owned });
  S.on(onSessionEvent);
}
function settings() {
  return (
    ['느린 불', '정답 전체 표시 (눈썰미 수당 제외)', '큰 글씨', '소리 켜기', '동작 줄이기']
      .map((n, i) => `<label><input type=checkbox data-pref="${i}" ${prefs[i] ? 'checked' : ''}> ${n}</label>`)
      .join(' ') +
    '<p>' +
    ['music', 'env', 'fx']
      .map(
        (n, i) =>
          `<label>${['음악', '환경', '효과음'][i]} <input type="range" data-level="${n}" value="${prefs[n] ?? (i ? 62 : 48)}"></label>`,
      )
      .join('') +
    '<button id="listen">미리 듣기</button></p><details><summary>제작과 저장 안내</summary>첫차 토스트 · 원화 OpenAI 이미지 생성, 작곡·효과 Web Audio. 이 브라우저의 사이트 데이터에 저장합니다. 사이트 데이터를 지우면 모든 회차가 삭제됩니다.</details>'
  );
}
document.addEventListener('click', (e) => {
  if (e.target.id === 'listen') {
    sound.unlock();
    sound.fx('win');
  }
});
document.addEventListener('input', (e) => {
  const n = e.target.dataset.level;
  if (n) {
    prefs[n] = +e.target.value;
    sound.volume(prefs);
    write('prefs', prefs);
    save();
  }
});
document.addEventListener('change', (e) => {
  const i = e.target.dataset.pref;
  if (i === undefined) return;
  prefs[i] = e.target.checked;
  sound.volume(prefs);
  document.body.dataset.still = !!prefs[4];
  if (i === '1' && prefs[i] && S?.state && S.state.phase !== 'done') S.state.revealed = true;
  dirty = true;
  document.body.classList.toggle('large', !!prefs[2]);
  write('prefs', prefs);
  save();
});
function home() {
  S = run = null;
  modal = sel = null;
  ov.hidden = true;
  prefs = read('prefs') || { 3: true };
  screen('title');
}
// Only the active scene owns its actions. Detached buttons cannot spend twice.
function screen(page) {
  app.inert = false;
  resetScene();
  sound.pause(document.hidden);
  sound.volume(prefs);
  sound.scene(
    ['settle', 'choice', 'after', 'shop', 'end'].includes(page)
      ? 'night'
      : page === 'service' && S.state?.phase === 'cooking'
        ? 'work'
        : 'street',
  );
  if (page !== scene)
    sound.fx({ radio: 'radio', settle: 'settle', after: 'choice', end: 'end' }[page] || 'select');
  document.body.dataset.scene = page;
  document.body.dataset.still = !!prefs[4];

  scene = page;
  document.body.className = 'demo' + (prefs[2] ? ' large' : '');
  const D = R.data,
    B = R.B,
    V = D.voice,
    d = S?.day,
    t = D.threads.find((t) => t.choices[0].day === d),
    ch = t?.choices[0],
    sum = S?.summary,
    c = S?.carryOut;
  const actions = [];
  function btn(name, fn, off = false) {
    return `<button data-action="${actions.push(fn) - 1}" ${off ? 'disabled' : ''}>${name}</button>`;
  }
  const go = (name, next) => btn(name, () => screen(next));
  function card(title, body, buttons) {
    app.innerHTML = `<main><article><small>SOLJAM  ·  04:20　 /　${d ? d + '일차' : '솔잠결동 종점'}</small><h1>${title}</h1>${body}<footer>${buttons}</footer></article></main>`;
    app.querySelectorAll('[data-action]').forEach(
      (b) =>
        (b.onclick = () => {
          if (b.isConnected) actions[b.dataset.action]();
        }),
    );
  }
  const begin = (i) => {
    revision = read(i)?.revision || 0;
    lastSave = '';
    run = { slot: i, history: [], owned: [], wear: [], notes: [], paid: [], guide: true };
    start(1, initialCarry(R, 1));
    screen('intro');
  };
  const history = () =>
    run.history
      .map((h) => `<p>${h.day}일　${h.correct}/${h.halls}건　★ ${h.avg}　순익 ${won(h.net)}<br>${h.review}</p>`)
      .join('');
  const balance = () =>
    `<p>영업외 지출　${
      run.paid
        .filter((x) => x.day === d)
        .map((x) => x.name + ' ' + won(x.price))
        .join(' · ') || '없음'
    }<br><b>이월 잔액　${won(c.cash)}</b></p>`;
  function trial() {
    let pair = false;
    card(
      '쌍집게 연습',
      '장부에 남지 않아요. 쌍집게를 고르면 빵 두 장이 함께 뒤집혀요.<p id="trial">' +
        [0, 1]
          .map((i) =>
            btn(pic(0), () => {
              const items = app.querySelectorAll('#trial button');
              for (const b of pair ? items : [items[i]]) {
                b.innerHTML = pic(b.dataset.hot ? 0 : 8);
                b.dataset.hot = b.dataset.hot ? '' : '1';
              }
              sound.fx('flip');
            }),
          )
          .join('') +
        '</p>',
      btn('쌍집게 선택', () => {
        pair = !pair;
        app.querySelector('footer button').textContent = pair ? '쌍집게 해제' : '쌍집게 선택';
      }) + go('상점으로', 'shop'),
    );
  }
  function pay(name, price) {
    if (price > c.cash) return false;
    c.cash -= price;
    run.paid.push({ day: d, name, price });
    return true;
  }
  switch (page) {
    case 'title': {
      let slots = '';
      for (let i = 1; i <= 3; i++) {
        const x = read(i),
          backup = read(i + 'b');
        if (valid(x))
          slots += btn(
            (x.scene === 'end' ? '기록 다시 보기' : '이어하기') +
              ' · ' +
              i +
              '번 ' +
              x.session.day +
              '일 · ' +
              (x.scene === 'service'
                ? x.session.state.job.name
                : { settle: '장부', shop: '상점', end: '완료', after: '후일담', choice: '이야기' }[x.scene] ||
                  '준비') +
              (x.saved
                ? ' · ' +
                  new Date(x.saved).toLocaleString('ko-KR', {
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : ''),
            () => resume(x),
          );
        else if (valid(backup)) slots += btn(i + '번 정상본 복구', () => resume(backup));
      }
      card(
        '첫차 토스트',
        '<p>첫 버스가 떠나기 전, 따뜻한 세 아침.</p>',
        go('새 게임', 'slots') + slots + go('설정', 'settings'),
      );
      break;
    }
    case 'slots':
      card(
        '새 회차',
        '<p>저장할 자리를 골라 주세요.</p>',
        [1, 2, 3]
          .map((i) => {
            const used = read(i) || read(i + 'b');
            return btn(i + '번 · ' + (used ? '덮어쓰기' : '빈 자리'), () => {
              if (!used || confirm('이 자리의 기록을 덮어쓸까요?')) begin(i);
            });
          })
          .join('') + go('돌아가기', 'title'),
      );
      break;
    case 'settings':
      card('설정', settings(), go('돌아가기', 'title'));
      break;
    case 'intro':
      card('어제 새벽', V.open, go('오늘로', 'chapter'));
      break;
    case 'chapter':
      card(V.chapter[S.cal.chapter - 1], '제1장　·　솔잠결동 종점', go('방송 듣기', 'radio'));
      break;
    case 'radio':
      card(
        '솔잠결동 모닝콜',
        `<div class="dial">FM　04.20　　▏▎▍▊▌▍▏</div><p>${S.cal.news}</p>` +
          history() +
          `${run.notes.at(-1) || ''}<br>잔액 ${won(S.carry.cash)}`,
        go('건너뛰기 · 준비', 'prep'),
      );
      break;
    case 'prep':
      card(
        '개점 준비',
        `<p>${food
          .filter((i) => R.ING[i].day === d)
          .map((i) => pic(food.indexOf(i)) + R.ING[i].name)
          .join(
            ' ',
          )}</p>메뉴　${R.openMenus(d).join(' · ')}<p>빵은 양면 보통, 기본은 통째로 즉석 봉투에 담아요. 따로 부탁한 경우만 바꿔 주세요.</p>공동 부엌 · 속 ${B.prep}개 무료 <select id="prep"><option value="">준비 안 함</option>${R.openFillings(
          d,
        )
          .map((i) => `<option value="${i}" ${S.prepIng === i ? 'selected' : ''}>${R.ING[i].name}</option>`)
          .join('')}</select>`,
        btn('문 열기', () => {
          S.openDoor();
          screen('service');
        }) + go('방송 다시 읽기', 'radio'),
      );
      break;
    case 'service':
      showService();
      break;
    case 'settle':
      if (run.history.length < d) run.history.push(sum);
      card(
        '오늘의 장부',
        `<p class="review">${sum.review}</p><h3>순익 ${won(sum.net)}　잔액 ${won(sum.cash)}</h3>★ ${sum.avg}　${sum.avg >= B.starsCut ? '내일 자리세 ' + won(B.discount) + ' 할인' : ''}<details><summary>주문별 성적과 장부 펼치기</summary>` +
          S.results
            .map(
              ({ job, res }) =>
                `<div>${job.name}　★ ${res.stars}　${res.kind} ${res.timing} ${res.faultText || ''}</div>`,
            )
            .join('') +
          `매출 ${won(sum.revenue)} + 팁 ${won(sum.tips)} + 수당 ${won(sum.insight)}<br>환불 ${won(sum.refunds)} · 재료 ${won(sum.draws)} · 자리세 ${won(sum.rent)}<p>오늘 순익 ${won(sum.net)}　긴급 지원 ${won(sum.relief)}<br>잔액 ${won(sum.cash)}　★ ${sum.avg} ${sum.avg >= B.starsCut ? '내일 ' + won(B.discount) + ' 할인' : ''}</p></details>`,
        go('마감 이야기', 'choice'),
      );
      break;
    case 'choice':
      card(
        R.PEOPLE[t.person].name,
        face(t.person) +
          ch.prompt +
          '<p>첫 방법은 옆방 후원 한 건을 더하고, 두 번째는 동네의 힘을 빌려요.</p>' +
          balance(),
        ch.options
          .map((o, i) =>
            btn(
              o.label + ' · ' + (i ? '무료' : won(B.grant)),
              () => {
                const id = t.person + ':0';
                if (id in c.choices || (!i && !pay('후원', B.grant))) return;
                c.choices[id] = i;
                run.notes.push(R.PEOPLE[t.person].name + ' · ' + o.label + ' — ' + t.echo[i]);
                screen('after');
              },
              !i && c.cash < B.grant,
            ),
          )
          .join(''),
      );
      break;
    case 'after':
      card('수첩에 남긴 이야기', run.notes.at(-1) + balance(), go('상점', 'shop'));
      break;
    case 'shop':
      card(
        '종점 상점',
        balance() +
          [...D.tools, ...D.decor]
            .filter((x) => x.day <= d)
            .map(({ id, name, slot }) => {
              const price = (slot ? B.decor : B.tool)[id],
                own = run.owned.includes(id),
                on = run.wear.includes(id);
              return `<div class="sale">${
                slot
                  ? btn('미리 보기', () => {
                      const a = document.querySelector('#decor');
                      a.querySelector('.preview')?.remove();
                      a.insertAdjacentHTML(
                        'beforeend',
                        '<i class="preview ' + id + '">' + { d1: '', d7: '노을 · 맨빵', d13: '하차' }[id] + '</i>',
                      );
                    })
                  : btn(pic(11) + '시험', trial)
              }${name}${btn(
                own ? (slot ? (on ? '해제' : '장착') : '보유 중') : won(price) + ' 구매',
                () => {
                  if (!run.owned.includes(id) && pay(name, price)) run.owned.push(id);
                  if (slot && run.owned.includes(id))
                    run.wear = on ? run.wear.filter((x) => x !== id) : run.wear.concat(id);
                  sound.fx(own ? 'equip' : 'purchase');
                  screen('shop');
                },
                own ? !slot : c.cash < price,
              )}</div>`;
            })
            .join(''),
        d === 3
          ? go('3일 결산', 'end')
          : btn('다음 날', () => {
              start(d + 1, c);
              screen('radio');
            }),
      );
      break;
    case 'end':
      card(
        '세 아침의 기록',
        `${['c01', 'c02', 'c03'].map(face).join('')}<br>정답 ${run.history.reduce((a, h) => a + h.correct, 0)} / 12　후원 ${run.paid.filter((x) => x.name === '후원').length}회　잔액 ${won(c.cash)}${history()}${run.notes.join('<br>')}`,
        btn('타이틀', home) +
          btn('새 회차', () => {
            home();
            screen('slots');
          }),
      );
      break;
  }
  if (page === 'end')
    app
      .querySelector('article')
      .insertAdjacentHTML('afterbegin', '<p>첫차가 지나간 뒤에도 창구에는 세 사람의 이야기가 남았습니다.</p>');
  if (page === 'radio')
    app
      .querySelector('.dial')
      .insertAdjacentHTML(
        'afterend',
        '<b>' +
          [
            '해리의 아침, 윤슬의 첫차',
            '이동 중에도 바삭하게 · 도시락은 망에서 식혀요',
            '리나의 야간 근무가 끝나면 주간조의 아침이 시작돼요',
          ][d - 1] +
          '</b>',
      );
  if (page === 'prep')
    document.querySelector('#prep').onchange = (e) => {
      S.setPrep(e.target.value);
      save();
    };
  document.querySelector('#decor')?.remove();
  if (run)
    document.body.insertAdjacentHTML(
      'beforeend',
      `<aside id="decor">${run.wear.map((id) => `<i class="${id}">${{ d1: '', d7: 'MENU　·　노을', d13: '하차' }[id]}</i>`).join('')}</aside>`,
    );
  save();
}

let pair = null;
function safeBread(i) {
  return S.state.kitchen.griddle[i]?.kind === 'bread';
}
function paint(k, s, document) {
  const q = (x) => document.querySelector(x),
    all = (x) => [...document.querySelectorAll(x)];
  const left = q('#left'),
    bins = q('#bins'),
    work = q('#work');
  const [grill, tray, board, rack, bags, trash] = all('#work .zone');
  [grill, tray, board, rack, bags, trash].forEach(
    (z, i) => (z.id = ['iron', 'plate', 'board', 'net', 'paper', 'waste'][i]),
  );
  grill.firstElementChild.textContent = '철판　·　빵을 누르면 뒤집기 / 달걀·햄은 건지기';
  for (const i of food) {
    const b = q('[data-src="bin:' + i + '"]');
    b.innerHTML = pic(food.indexOf(i)) + '<b>' + R.ING[i].name + '</b> ' + b.lastChild.textContent;
    if (food.indexOf(i) >= 6) {
      b.classList.add('side' + food.indexOf(i));
      work.append(b);
    } else bins.append(b);
  }
  function illustrate(el, p, state) {
    if (el.classList.contains('ly') && food.indexOf(p.ing) >= 5) return;
    el.insertAdjacentHTML('afterbegin', pic(p.kind === 'bread' && state !== '설익음' ? 8 : food.indexOf(p.ing)));
    el.firstChild.className = 'heat' + state;
  }
  k.griddle.forEach((p, i) => {
    if (!p) return;
    const el = q('[data-src="grid:' + i + '"]');
    illustrate(el, p, p.kind === 'bread' ? k.faceState(p.faces[p.down]) : R.panState(p.heat / 1000));
  });
  all('.tray .item').forEach((el, i) => illustrate(el, k.tray[i]));
  k.asm.forEach((a, i) => {
    if (!a) return;
    const parts = [a.bottom, ...a.layers, ...(a.top ? [a.top] : [])];
    all('.asm')
      [i].querySelectorAll('.ly')
      .forEach((l, j) => illustrate(l, parts[j]));
  });
  all('.asm').forEach((el, i) => {
    const a = k.asm[i];
    if (!a) return;
    const h = el.querySelector('.prodhandle');
    if (h) h.innerHTML = toastArt(a) + '완성 · 봉투 또는 망';
    else el.insertAdjacentHTML('afterbegin', toastArt(a));
  });
  all('.slot').forEach((el, i) => {
    const p = k.griddle[i];
    if (!p) {
      el.innerHTML = '<span class="place">' + (i + 1) + '</span>';
      return;
    }
    el.dataset.down = p.down ?? 0;
    if (p.kind === 'bread')
      el.querySelector('.item').insertAdjacentHTML('beforeend', '<small>눌러 뒤집기</small>');
  });

  all('.bag').forEach(
    (el) =>
      (el.innerHTML =
        toastArt((el.dataset.src.startsWith('rack') ? k.rack : k.bags)[+el.dataset.src.split(':')[1]].stack) +
        el.innerHTML.replace(/[🛍🍱💧]/gu, '')),
  );
  q('.trash').textContent = '여기에 놓기';
  q('.who').innerHTML = face(s.job.order.person) + s.job.name;
  left.querySelector('.band').remove();
  const a = k.asm[0],
    parts = k.griddle.concat(k.tray).filter(Boolean);
  const hint = k.tray.some((item) => !k.usable(item))
    ? '설익거나 탄 재료는 폐기한 뒤 다시 구워요'
    : k.griddle.some(
          (p) =>
            p &&
            (p.faces?.some((h) => k.faceState(h) === '탐') ||
              (p.kind === 'pan' && R.panState(p.heat / 1000) === '탐')),
        )
      ? '탄 재료를 폐기로 끌고 새로 구워요'
      : k.bags[0]
        ? '건네기로 마쳐요'
        : a?.top
          ? '완성품 선택 → 봉투'
          : a?.layers.length
            ? '남은 빵으로 덮어요'
            : a
              ? '트레이 달걀 → 조립 칸'
              : parts.filter((x) => x.kind === 'bread').length < 2
                ? '식빵 선택 → 철판 빈 칸에 두 장'
                : !parts.some((x) => x.ing === '달걀')
                  ? '달걀도 철판에 올려요'
                  : k.griddle.some((x) => x?.kind === 'bread' && !x.faces[1])
                    ? '굽는 면이 보통이면 빵을 눌러 뒤집어요'
                    : k.griddle.some(Boolean)
                      ? '달걀은 알맞음에 탭, 빵은 양면 보통에 건지기'
                      : '트레이 빵 선택 → 조립 칸';
  const selected = sel?.id.split(':')[1];
  const show = run.guide && S.day === 1 && S.idx === 0;
  if (show) {
    const zone = k.bags[0]
      ? bags
      : a?.top
        ? bags
        : a || (!k.griddle.some(Boolean) && k.tray.length)
          ? board
          : grill;
    zone.firstElementChild.textContent = hint;
    zone.firstElementChild.classList.add('guide');
  }
  left.insertAdjacentHTML(
    'beforeend',
    '<div class="row"><button data-btn="guide">안내 ' +
      (run.guide ? '닫기' : '보기') +
      '</button>' +
      (run.owned.includes('double')
        ? '<button data-btn="pair">쌍집게 ' + (pair === null ? '선택' : '해제') + '</button>'
        : '') +
      '</div>',
  );
  if (prefs[1]) left.insertAdjacentHTML('afterbegin', '<b>' + answerText(s.job) + '</b>');
  if (S.day !== 1 || S.idx !== 0) left.querySelector('[data-btn="guide"]').remove();
  if (sel) {
    left.insertAdjacentHTML(
      'afterbegin',
      '<button data-btn="clear">' +
        (R.ING[selected] ? pic(food.indexOf(selected)) + R.ING[selected].name : '물품') +
        ' 선택 취소</button>',
    );
    const type = sel.id.split(':')[0];
    const areas =
      type === 'bin'
        ? food.indexOf(selected) < 3
          ? ['griddle']
          : ['asm', 'tray']
        : type === 'tray'
          ? ['asm', 'trash']
          : ['bags', 'rack', 'trash'];
    all('[data-drop]')
      .filter((x) => areas.includes(x.dataset.drop.split(':')[0]) && !x.querySelector('[data-src^="grid"]'))
      .forEach((x) => x.classList.add('target'));
  }
  q('#actions')?.remove();
  work.insertAdjacentHTML('beforeend', '<div id="actions"></div>');
  for (const op of ['deliver', 'cancel']) {
    const b = q('[data-btn="' + op + '"]');
    if (b) q('#actions').append(b);
  }
}
