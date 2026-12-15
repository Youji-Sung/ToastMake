// 브라우저 화면 경로 시험: 실제 DOM에 포인터 이벤트(끌기·탭·칼 긋기)와 버튼 클릭을 넣어 하루를 진행한다.
// 사용: 개발자 도구에서  const m = await import('/prototype/tests/ui-driver.js'); await m.playDay();
const P = () => window.__proto;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const center = (el) => { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
const q = (sel) => { const el = document.querySelector(sel); if (!el) throw new Error('없는 요소 ' + sel); return el; };
const ev = (type, el, x, y) => (el || document).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', button: 0 }));

export async function drag(srcSel, dstSel) {
  const s = q(srcSel), d = q(dstSel);
  const [x0, y0] = center(s), [x1, y1] = center(d);
  ev('pointerdown', s, x0, y0);
  for (let i = 1; i <= 4; i++) { ev('pointermove', document, x0 + ((x1 - x0) * i) / 4, y0 + ((y1 - y0) * i) / 4); await sleep(15); }
  ev('pointerup', document, x1, y1);
  await sleep(40);
}
export async function tap(sel) {
  const el = q(sel); const [x, y] = center(el);
  ev('pointerdown', el, x, y); ev('pointerup', document, x, y);
  await sleep(40);
}
async function cutGesture(slot, a, b) {
  const s = q(`[data-cut="${slot}:${a}"]`), d = q(`[data-cut="${slot}:${b}"]`);
  const [x0, y0] = center(s), [x1, y1] = center(d);
  ev('pointerdown', s, x0, y0); ev('pointermove', document, (x0 + x1) / 2, (y0 + y1) / 2); ev('pointermove', document, x1, y1); ev('pointerup', document, x1, y1);
  await sleep(40);
}
async function clickOv(text) {
  const b = [...document.querySelectorAll('#overlay button')].find((x) => x.textContent.includes(text));
  if (!b) throw new Error('창 버튼 없음 ' + text);
  b.click(); await sleep(80);
}
async function until(fn, ms = 30000) { const t = performance.now(); while (!fn()) { if (performance.now() - t > ms) throw new Error('시간 초과'); await sleep(20); } }

async function cook(S) {
  const R = P().R, B = R.B;
  const job = S.state.job;
  const k = () => S.state.kitchen;
  for (let pi = 0; pi < job.wants.length; pi++) {
    const w = job.wants[pi];
    const layers = w.layers ?? [R.openFillings(S.day)[0]];
    const target = (w.toast === '바삭' ? B.crisp + 0.8 : B.face + 0.8) * 1000;
    if (w.steps.includes('창내기')) { await drag(`[data-src="bin:${w.bread}"]`, '[data-drop="prep"]'); await drag('[data-src="prep"]', '[data-drop="griddle:0"]'); }
    else await drag(`[data-src="bin:${w.bread}"]`, '[data-drop="griddle:0"]');
    await drag(`[data-src="bin:${w.bread}"]`, '[data-drop="griddle:1"]');
    const pans = layers.filter((l) => R.kindOf(l) === 'pan');
    let pending = [...pans];
    for (;;) {
      const G = k().griddle;
      for (const i of [2, 3]) if (!G[i] && pending.length) await drag(`[data-src="bin:${pending.shift()}"]`, `[data-drop="griddle:${i}"]`);
      let acted = false;
      for (let i = 0; i < G.length; i++) {
        const g = k().griddle[i]; if (!g) continue;
        if (g.kind === 'bread' && g.faces[g.down] >= target) {
          if (g.faces[1 - g.down] === 0) await tap(`[data-tap="flip:${i}"]`); else await drag(`[data-src="grid:${i}"]`, '[data-drop="tray"]');
          acted = true;
        } else if (g.kind === 'pan' && g.heat >= (B.pan + 0.8) * 1000) { await tap(`[data-tap="take:${i}"]`); acted = true; }
      }
      if (!k().griddle.some(Boolean) && !pending.length) break;
      if (!acted) await sleep(30);
    }
    const tray = () => k().tray;
    await drag(`[data-src="tray:${tray().find((p) => p.kind === 'bread' && !p.window).uid}"]`, `[data-drop="asm:${pi}"]`);
    for (const l of layers) {
      if (R.kindOf(l) === 'pan') await drag(`[data-src="tray:${tray().find((p) => p.ing === l).uid}"]`, `[data-drop="asm:${pi}"]`);
      else { await tap(`[data-src="bin:${l}"]`); await tap(`[data-drop="asm:${pi}"]`); } // 탭-선택 후 탭-놓기 경로
    }
    await drag(`[data-src="tray:${tray().find((p) => p.kind === 'bread').uid}"]`, `[data-drop="asm:${pi}"]`);
    if (w.steps.includes('귀떼기')) await tap(`[data-btn="trim:${pi}"]`);
    if (w.press) await tap(`[data-btn="press:${pi}"]`);
    if (w.cut === '세로') await cutGesture(pi, 'T', 'B');
    if (w.cut === '사선') { await tap(`[data-cut="${pi}:TR"]`); await tap(`[data-cut="${pi}:BL"]`); } // 탭 두 번 대체
    if (w.cut !== '통' && k().asm[pi].cut !== w.cut) throw new Error('칼 긋기가 반영되지 않음');
    if (w.steps.includes('따로싸기')) await tap(`[data-btn="wrap:${pi}"]`);
    const pack = w.pack === '선택' ? '즉석' : w.pack;
    if (pack === '도시락') { await until(() => k().rack.some((x) => !x)); await drag(`[data-src="prod:${pi}"]`, '[data-drop="rack"]'); }
    else await drag(`[data-src="prod:${pi}"]`, '[data-drop="bags"]');
  }
  await until(() => k().rack.every((x) => !x));
  await sleep(150); // 봉투가 다시 그려질 때까지
  // 순서대로 포장했으므로 제품 pi는 봉투 칸 pi
  for (let pi = 0; pi < job.wants.length; pi++) {
    const taps = ['무표', '시장', '병원'].indexOf(job.wants[pi].label);
    for (let t = 0; t < taps; t++) await tap(`[data-tap="label:${pi}"]`);
  }
  await tap('[data-btn="deliver"]');
}

export async function playDay({ acceptBooking = true } = {}) {
  const log = [];
  for (;;) {
    const S = P().S;
    if (!S || S.phase === 'settled') break;
    const st = S.state;
    if (st.phase === 'reading') {
      if (S.needsBookingDecision()) { document.getElementById(acceptBooking ? 'bk-yes' : 'bk-no').click(); await sleep(80); }
      await clickOv('수락하고 조리 시작');
      await cook(S);
    } else if (st.phase === 'bookingWait') {
      await clickOv('예약 조리 시작');
      await cook(S);
    } else if (st.phase === 'done') {
      log.push(`${st.job.key} ${st.result.kind} ${st.result.timing} ${(st.elapsed / 1000).toFixed(1)}s ${st.result.faultText}`);
      await clickOv(S.idx >= S.jobs.length - 1 ? '마감하고 정산' : '다음 손님');
    } else await sleep(50);
  }
  await P().flush();
  return log;
}
