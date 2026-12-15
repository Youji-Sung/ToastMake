// Patch only changed nodes. A timer update must leave focused controls and active drags intact.
export function patch(a, b) {
  if (!a.isEqualNode(b)) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) {
      a.replaceWith(b);
      return;
    }
    if (a.nodeType === 3) {
      a.data = b.data;
      return;
    }
    for (const n of a.getAttributeNames()) if (!b.hasAttribute(n)) a.removeAttribute(n);
    for (const n of b.getAttributeNames())
      if (a.getAttribute(n) !== b.getAttribute(n)) a.setAttribute(n, b.getAttribute(n));
    const prev = [...a.childNodes],
      next = [...b.childNodes];
    next.forEach((c, i) => (prev[i] ? patch(prev[i], c) : a.append(c)));
    prev.slice(next.length).forEach((c) => c.remove());
  }
}
const ids = ['식빵', '달걀', '햄', '치즈', '채', '딸기', '버터', '소금'];
export function toastArt(stack) {
  if (!stack) return '';
  const layers = stack.layers.map((x) => ids.indexOf(x.ing || x));
  const chips = [8, ...layers, ...(stack.top || stack.bread ? [8] : [])];
  const part = chips
    .map(
      (i, j) =>
        `<i class="slice food${i}" style="--z:${j}">${i < 5 || i === 8 ? `<img src="assets/food${i}.webp">` : ''}</i>`,
    )
    .join('');
  return `<span class="sandwich ${stack.pressed || stack.press ? 'flat' : ''} cut${stack.cut}" style="--count:${chips.length}"><span>${part}</span>${['세로', '사선'].includes(stack.cut) ? '<span>' + part + '</span>' : ''}</span>`;
}
export function player(s) {
  const id = s.job.order.person,
    i = +id.slice(1) + (id[0] === 'c' ? 8 : -1);
  const r = s.result,
    good = r?.kind === '정답',
    pose = !r ? 'ask' : good ? 'guest' : 'miss';

  const [x, eyes, mouth] = [
    [54.5, 31.5, 46],
    [50, 31, 45],
    [49, 31, 44],
    [49, 29, 43],
    [57, 30, 44],
    [51, 28, 42],
    [51, 30, 44],
    [51, 29, 43],
    [53, 31, 44],
    [54, 34, 47],
    [51, 32, 45],
    [54, 33, 47],
  ][i];
  return `<div class="stage ${pose} ${r?.timing === '지각' ? 'late' : ''} ${r?.kind === '취소' ? 'cancelled' : ''}"><div class="actor" style="--eyes:${eyes}%;--cx:${x}%;--mouth:${mouth}%"><img src="assets/${pose}${i}.webp"><i class="blink"></i><i class="talk"></i></div><div class="ledge"></div>${good ? toastArt(s.submitted?.[0]) : ''}</div>`;
}
export function controls(root) {
  for (const el of root.querySelectorAll('[data-drop],[data-src],[data-cut]')) {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute(
      'aria-label',
      el.dataset.cut
        ? '칼 위치 ' + el.dataset.cut
        : el.dataset.drop
          ? ({ griddle: '철판', asm: '조립', tray: '트레이', bags: '봉투', rack: '식힘망', trash: '폐기' }[
              el.dataset.drop.split(':')[0]
            ] || '놓기') +
            ' ' +
            (Number(el.dataset.drop.split(':')[1]) + 1 || '')
          : el.dataset.tap?.startsWith('flip:')
            ? '빵 뒤집기 ' + el.innerText.trim()
            : el.innerText.trim() || '재료',
    );
  }
}
export function keyboard() {
  document.addEventListener('keydown', (e) => {
    if (!document.body.classList.contains('demo')) return;
    const el = e.target;
    if (e.key === 'Escape') {
      const close = [...document.querySelectorAll('#overlay:not([hidden]) button')].find((b) =>
        ['닫기', '계속', '돌아가기'].includes(b.textContent),
      );
      if (close) close.click();
      else document.querySelector('[data-btn="clear"]')?.click();
      return;
    }
    if (el.matches('button,input,select,summary')) return;
    if (e.key.startsWith('Arrow')) {
      const rect = el.getBoundingClientRect(),
        x = rect.x + rect.width / 2,
        y = rect.y + rect.height / 2;
      let best = Infinity,
        dest;
      for (const node of document.querySelectorAll('#svc [tabindex],#svc button')) {
        const r = node.getBoundingClientRect(),
          dx = r.x + r.width / 2 - x,
          dy = r.y + r.height / 2 - y;
        const forward = { ArrowLeft: -dx, ArrowRight: dx, ArrowUp: -dy, ArrowDown: dy }[e.key];
        const score = forward + 3 * Math.abs(e.key === 'ArrowUp' || e.key === 'ArrowDown' ? dx : dy);
        if (forward > 0 && score < best) {
          dest = node;
          best = score;
        }
      }
      dest?.focus();
      e.preventDefault();
    }
    if (['Enter', ' '].includes(e.key) && el.matches('[data-drop],[data-src],[data-cut]')) {
      e.preventDefault();
      if (e.repeat) return;
      const r = el.getBoundingClientRect();
      for (const type of ['pointerdown', 'pointerup'])
        el.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            clientX: r.x + r.width / 2,
            clientY: r.y + r.height / 2,
            pointerId: 435,
            pointerType: 'keyboard',
          }),
        );
    }
  });
}
