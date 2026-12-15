// 마우스·터치 공통 입력(Pointer Events). 끌어 놓기, 탭, 탭-선택 후 탭-놓기, 칼 긋기.
const THRESH = 8;

export function installPointer(h) {
  let st = null; // 진행 중인 누름
  let ghost = null,
    hot = null;
  let cutPending = null; // 탭 두 번 절단의 첫 표적

  const setHot = (el) => {
    if (hot === el) return;
    hot?.classList.remove('drop-hot');
    hot = el;
    hot?.classList.add('drop-hot');
  };
  const at = (x, y) => document.elementFromPoint(x, y);

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== undefined && e.button > 0) return;
      if (st) return;
      const t = e.target;
      if (t.closest('#overlay')) return;
      const cut = t.closest('[data-cut]');
      st = {
        x: e.clientX,
        y: e.clientY,
        t: performance.now(),
        id: e.pointerId,
        input: e.pointerType || 'mouse',
        el: t,
        cut,
        src: cut ? null : t.closest('[data-src]'),
        dragging: false,
      };
      if (st.src || cut) e.preventDefault();
    },
    { passive: false },
  );

  document.addEventListener(
    'pointermove',
    (e) => {
      if (!st || e.pointerId !== st.id) return;
      const dx = e.clientX - st.x,
        dy = e.clientY - st.y;
      if (st.cut) {
        e.preventDefault();
        h.cutHover?.(st.cut, at(e.clientX, e.clientY)?.closest('[data-cut]'));
        return;
      }
      if (!st.src) return;
      if (!st.dragging && Math.hypot(dx, dy) > THRESH) {
        st.dragging = true;
        ghost = st.src.cloneNode(true);
        ghost.classList.add('ghost');
        ghost.style.width = (st.src.getBoundingClientRect().width || 110) + 'px';
        document.body.appendChild(ghost);
        h.clearSelect?.(st.src.dataset.src);
      }
      if (st.dragging) {
        e.preventDefault();
        ghost.style.left = e.clientX + 'px';
        ghost.style.top = e.clientY + 'px';
        setHot(at(e.clientX, e.clientY)?.closest('[data-drop]') || null);
      }
    },
    { passive: false },
  );

  const end = (e) => {
    if (!st || e.pointerId !== st.id) return;
    const s = st;
    st = null;
    if (e.type === 'pointercancel') {
      h.clearSelect?.();
      ghost?.remove();
      ghost = null;
      setHot(null);
      cutPending = null;
      return;
    }
    const meta = { input: s.input, dragMs: Math.round(performance.now() - s.t) };
    const under = at(e.clientX, e.clientY);
    if (s.cut) {
      const to = under?.closest('[data-cut]');
      h.cutHover?.(null, null);
      if (!to) {
        cutPending = null;
        h.cutMiss?.();
        return;
      }
      if (to.dataset.cut !== s.cut.dataset.cut) {
        cutPending = null;
        h.onCut(s.cut.dataset.cut, to.dataset.cut, meta);
      } else if (to) {
        if (cutPending && cutPending.el.dataset.cut !== s.cut.dataset.cut) {
          const first = cutPending;
          cutPending = null;
          h.onCut(first.el.dataset.cut, s.cut.dataset.cut, {
            input: s.input + '-tap2',
            dragMs: Math.round(performance.now() - first.t),
          });
        } else {
          cutPending = { el: s.cut, t: s.t };
          h.cutPending?.(s.cut.dataset.cut);
        }
      }
      return;
    }
    if (s.dragging) {
      ghost?.remove();
      ghost = null;
      setHot(null);
      const drop = under?.closest('[data-drop]');
      h.onDrop(s.src.dataset.src, drop ? drop.dataset.drop : null, meta);
      return;
    }
    if (e.type === 'pointercancel') return;
    // 탭
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > THRESH * 2) return;
    h.onTap(s.el, meta);
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  const resetCut = () => {
    cutPending = null;
    st = null;
    ghost?.remove();
    ghost = null;
    setHot(null);
  };
  window.addEventListener('blur', resetCut);
  return {
    resetCut,
    restoreCut(value) {
      if (value) cutPending = { el: { dataset: { cut: value } }, t: performance.now() };
    },
  };
}
