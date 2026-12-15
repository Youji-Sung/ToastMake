// 판정 결과를 voice.fault 문장으로 풀어 쓴다.

export function faultText(rules, fault) {
  const V = rules.data.voice.fault;
  const nm = (id) => rules.ING[id]?.name ?? id;
  const list = (ls) => (ls && ls.length ? ls.map(nm).join('·') : '없음');
  let want = fault.want, got = fault.got;
  switch (fault.field) {
    case 'count': break;
    case 'bread': want = nm(want); got = nm(got); break;
    case 'layers':
      want = want === null ? `열린 속 1~${rules.B.limit}개` : list(want);
      got = list(got);
      break;
    case 'position': {
      const p = want;
      if (p === '순서') want = `순서대로 ${list(fault.wantSpec.layers)}`;
      else if (p.startsWith('위:')) want = `맨 위 ${nm(p.slice(2))}`;
      else if (p.startsWith('아래:')) want = `맨 아래 ${nm(p.slice(3))}`;
      else if (p.startsWith('가운데:')) want = `가운데 ${nm(p.slice(4))}`;
      got = `아래부터 ${list(got)}`;
      break;
    }
    case 'toast':
      if (Array.isArray(got)) {
        const f = (j) => `앞 ${got[j]}·뒤 ${got[j + 1]}`;
        got = `아랫빵 ${f(0)} / 윗빵 ${f(2)}`;
      }
      break;
    case 'press':
      want = want ? '누름' : '누르지 않음';
      got = got ? '누름' : '누르지 않음';
      break;
    case 'steps':
      want = want.length ? want.join('·') : '없음';
      got = got.length ? got.join('·') : '없음';
      break;
    case 'pack':
      if (want === '선택') want = '즉석이나 도시락';
      break;
    default: break;
  }
  const tpl = V[fault.field] ?? '{want} / {got}';
  return tpl.replaceAll('{want}', String(want)).replaceAll('{got}', String(got));
}

export function specText(rules, spec) {
  const nm = (id) => rules.ING[id]?.name ?? id;
  const ls = spec.layers === null ? `(열린 속 1~${rules.B.limit}개 자유)` : spec.layers.length ? spec.layers.map(nm).join(' · ') : '속 없음';
  const parts = [`${nm(spec.bread)} | ${ls}`];
  const t = Array.isArray(spec.toast) ? spec.toast.join('/') : spec.toast;
  parts.push(t);
  if (spec.press) parts.push('누름');
  if (spec.cut !== '통') parts.push(spec.cut);
  parts.push(spec.pack);
  if (spec.label !== '무표') parts.push(spec.label === '시장' ? '시장○' : '병원□');
  if (spec.steps.length) parts.push(spec.steps.join('·'));
  if (spec.position && spec.position !== '자유') parts.push(`자리 ${spec.position}`);
  return parts.join(', ');
}
