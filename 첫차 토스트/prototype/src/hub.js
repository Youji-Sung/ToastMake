// 세 버전 안내 화면의 평가 양식과 집계. 평가는 서버의 logs/eval.csv 에 한 행씩 덧붙인다.
const VERSIONS = [
  ['base', '① 기존 · 3일 데모'],
  ['queue-A', '② 검토안 A · 현재판'],
  ['queue-B', '② 검토안 B · 줄 서기'],
  ['queue-C', '② 검토안 C · 제한된 선조리'],
  ['rush-off', '③ 러시 · 쓸기 끔'],
  ['rush-on', '③ 러시 · 쓸기 켬'],
];
const COLS = ['time', 'who', 'version', 'presence', 'burden', 'flow', 'again', 'best', 'change'];
const SCALES = ['presence', 'burden', 'flow', 'again'];
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

$('e-version').innerHTML = VERSIONS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
const picked = {};
for (const box of document.querySelectorAll('.scale')) {
  box.innerHTML = [1, 2, 3, 4, 5].map((n) => `<button data-v="${n}">${n}</button>`).join('');
  box.querySelectorAll('button').forEach(
    (b) =>
      (b.onclick = () => {
        picked[box.dataset.scale] = +b.dataset.v;
        box.querySelectorAll('button').forEach((x) => x.classList.toggle('primary', x === b));
      }),
  );
}

$('e-save').onclick = async () => {
  const missing = SCALES.filter((s) => !picked[s]);
  if (missing.length) {
    $('e-state').textContent = '네 가지 점수를 모두 골라 주세요.';
    return;
  }
  const row = [new Date().toISOString(), $('e-who').value.trim(), $('e-version').value, ...SCALES.map((s) => picked[s]), $('e-best').value.trim(), $('e-change').value.trim()];
  try {
    const res = await fetch('/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table: 'eval', header: COLS, rows: [row] }),
    });
    if (!res.ok) throw new Error(res.status);
    $('e-state').textContent = '남겼습니다. 다음 버전을 해 본 뒤 다시 남겨 주세요.';
    for (const s of SCALES) delete picked[s];
    document.querySelectorAll('.scale button').forEach((b) => b.classList.remove('primary'));
    $('e-best').value = $('e-change').value = '';
    load();
  } catch {
    $('e-state').textContent = '저장하지 못했습니다. python serve.py 로 연 화면인지 확인해 주세요.';
  }
};

function parseCsv(text) {
  const rows = [];
  let row = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function load() {
  const box = $('results');
  let rows = [];
  try {
    const res = await fetch('logs/eval.csv', { cache: 'no-store' });
    if (res.ok) rows = parseCsv((await res.text()).replace(/^\uFEFF/, '')).slice(1).filter((r) => r.length === COLS.length);
  } catch {
    /* 서버 없이 연 경우 */
  }
  if (!rows.length) {
    box.textContent = '아직 남긴 평가가 없습니다.';
    return;
  }
  const avg = (xs) => (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1);
  const body = VERSIONS.map(([v, name]) => {
    const mine = rows.filter((r) => r[2] === v);
    if (!mine.length) return `<tr><td>${name}</td><td>0</td><td>-</td><td>-</td><td>-</td><td>-</td></tr>`;
    return `<tr><td>${name}</td><td>${mine.length}</td>${[3, 4, 5, 6].map((i) => `<td>${avg(mine.map((r) => +r[i]))}</td>`).join('')}</tr>`;
  }).join('');
  const label = Object.fromEntries(VERSIONS);
  const notes = rows
    .filter((r) => r[7] || r[8])
    .map((r) => `<li><b>${esc(label[r[2]] ?? r[2])}</b>${r[1] ? ' · ' + esc(r[1]) : ''} — ${[r[7] && '좋았던 것: ' + esc(r[7]), r[8] && '바꾸고 싶은 것: ' + esc(r[8])].filter(Boolean).join(' / ')}</li>`)
    .join('');
  box.classList.remove('muted');
  box.innerHTML = `<table class="res"><tr><th>버전</th><th>평가 수</th><th>현장감</th><th>부담</th><th>손맛</th><th>다시</th></tr>${body}</table>
    <p class="muted">평균값입니다. 평가 수가 적으면 한두 사람의 느낌일 뿐이니 아래 글과 함께 읽어 주세요.</p>${notes ? `<ul class="notes">${notes}</ul>` : ''}`;
}
load();
