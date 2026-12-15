// 판정·가격·시간 기준. DOM 없이 브라우저와 Node 양쪽에서 쓴다.
// 모든 수치는 data/balance.json(B)과 콘텐츠 JSON에서 읽는다.

export const FIELDS = ['label', 'bread', 'layers', 'position', 'toast', 'press', 'cut', 'pack', 'steps'];
export const DEFAULTS = { toast: '보통', pack: '즉석', cut: '통', label: '무표', press: false };
export const LABELS = ['무표', '시장', '병원'];
export const STEP_NAMES = ['귀떼기', '따로싸기', '창내기'];

export function permutations(n) {
  const out = [];
  const rec = (pre, rest) => {
    if (!rest.length) { out.push(pre); return; }
    rest.forEach((v, i) => rec([...pre, v], [...rest.slice(0, i), ...rest.slice(i + 1)]));
  };
  rec([], [...Array(n).keys()]);
  return out;
}

const counter = (arr) => {
  const m = new Map();
  for (const x of arr) m.set(x, (m.get(x) || 0) + 1);
  return m;
};
const sameMultiset = (a, b) => {
  if (a.length !== b.length) return false;
  const ca = counter(a), cb = counter(b);
  for (const [k, v] of ca) if (cb.get(k) !== v) return false;
  return true;
};
const sameArray = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

export function createRules(data, extra) {
  const B = data.balance;
  const ING = Object.fromEntries(data.ingredients.map((i) => [i.id, i]));
  const ING_ORDER = data.ingredients.map((i) => i.id);
  const MEN = Object.fromEntries(data.menus.map((m) => [m.id, m]));
  const ORD = Object.fromEntries(data.orders.map((o) => [o.id, o]));
  const CAL = Object.fromEntries(data.calendar.map((c) => [c.day, c]));
  const BOOK = Object.fromEntries(data.bookings.map((b) => [b.day, b]));
  const THR = Object.fromEntries(data.threads.map((t) => [t.person, t]));
  const PEOPLE = Object.fromEntries(data.people.map((p) => [p.id, p]));
  const DAYS = data.calendar.map((c) => c.day).sort((a, b) => a - b);

  // 손질이 열리는 날: 행사 주문을 뺀 주문 중 그 손질을 처음 요구하는 날.
  const eventOrderIds = new Set((data.events || []).flatMap((e) => e.orders));
  const stepUnlock = {};
  for (const o of data.orders) {
    if (eventOrderIds.has(o.id)) continue;
    for (const it of o.items) for (const s of it.steps) {
      if (stepUnlock[s] === undefined || o.day < stepUnlock[s]) stepUnlock[s] = o.day;
    }
  }

  const kindOf = (ing) => {
    const k = ING[ing].kind;
    return k === '빵' ? 'bread' : k === '판' ? 'pan' : 'cold';
  };

  const rnd = (x) => {
    const u = B.roundUnit;
    return Math.floor((x + u / 2) / u) * u;
  };

  const openIngs = (day) => ING_ORDER.filter((i) => ING[i].day <= day);
  const openFillings = (day) => openIngs(day).filter((i) => ING[i].kind !== '빵');
  const openBreads = (day) => openIngs(day).filter((i) => ING[i].kind === '빵');
  const openMenus = (day) => data.menus.filter((m) => m.day <= day).map((m) => m.id);

  function defaultHouse() {
    const m = MEN[extra.houseDefaultMenu];
    return { bread: m.bread, layers: [...m.layers] };
  }

  function baseSpec(menu, day, house) {
    if (MEN[menu]) return [MEN[menu].bread, [...MEN[menu].layers]];
    if (extra.tagMenus[menu] !== undefined) {
      const t = extra.tagMenus[menu];
      return [extra.plainBread, openFillings(day).filter((i) => ING[i].tags.includes(t))];
    }
    if (menu === extra.houseMenu) return [house.bread, [...house.layers]];
    if (menu === extra.freeMenu) return [extra.plainBread, null];
    throw new Error('알 수 없는 메뉴 ' + menu);
  }

  function normalize(item, day, house) {
    let [bread, layers] = baseSpec(item.menu, day, house);
    for (const c of item.changes) {
      const op = c[0], g = c.slice(1);
      if (op === '^') bread = g;
      else if (op === '~') {
        if (layers === null) throw new Error('자유에 삭제');
        const i = layers.indexOf(g);
        if (i < 0) throw new Error(`없는 층 삭제 ${g}`);
        layers.splice(i, 1);
      } else if (op === '+') {
        if (layers === null) throw new Error('자유에 추가');
        layers.push(g);
      }
    }
    const pos = item.position;
    if (layers && (pos.startsWith('위:') || pos.startsWith('아래:'))) {
      const g = pos.split(':')[1];
      layers.splice(layers.indexOf(g), 1);
      if (pos.startsWith('위:')) layers.push(g); else layers.unshift(g);
    }
    return {
      menu: item.menu, position: pos, steps: [...item.steps].sort(), label: item.label,
      bread, layers, toast: item.toast, press: item.press, cut: item.cut, pack: item.pack,
    };
  }

  function fieldOk(f, want, got, day) {
    if (f === 'pack' && want.pack === '선택') return got.pack === '즉석' || got.pack === '도시락';
    if (f === 'layers' && want.layers === null) {
      const ls = got.layers;
      return ls.length >= 1 && ls.length <= B.limit && ls.every((l) => ING[l].day <= day && ING[l].kind !== '빵');
    }
    if (f === 'layers') return sameMultiset(want.layers, got.layers);
    if (f === 'position') {
      const a = got.layers, p = want.position;
      if (p === '자유' || want.layers === null) return true;
      if (p === '순서') return sameArray(a, want.layers);
      if (p.startsWith('가운데:')) return a.length === 3 && a[1] === p.split(':')[1];
      return a.length > 0 && a[p.startsWith('위') ? a.length - 1 : 0] === p.split(':')[1];
    }
    if (f === 'steps') return sameArray([...want.steps].sort(), [...got.steps].sort());
    if (f === 'toast' && Array.isArray(got.toast)) return got.toast.every((t) => t === want.toast);
    return want[f] === got[f];
  }

  // 다섯 주문의 대체 읽기. 같은 제품 수, 정답 비교에만 쓴다.
  function alternateWants(orderId, items, day, house) {
    const a = extra.also[orderId];
    if (!a) return [];
    const other = items.map((x) => ({ ...x }));
    other[a.index] = { ...items[a.index], ...a.patch };
    return [other.map((i) => normalize(i, day, house))];
  }

  function judge(wants, gots, day, alts = []) {
    if (wants.length !== gots.length) {
      return { ok: false, fault: { field: 'count', index: 0, want: wants.length, got: gots.length } };
    }
    let best = null;
    const answers = [wants, ...alts];
    for (let ai = 0; ai < answers.length; ai++) {
      const answer = answers[ai];
      for (const perm of permutations(gots.length)) {
        let mism = 0;
        answer.forEach((w, k) => { for (const f of FIELDS) if (!fieldOk(f, w, gots[perm[k]], day)) mism++; });
        if (mism === 0) return { ok: true, reading: ai, perm };
        if (best === null || mism < best.mism) best = { mism, perm, answer, reading: ai };
      }
    }
    for (const f of FIELDS) {
      for (let k = 0; k < best.answer.length; k++) {
        const w = best.answer[k], g = gots[best.perm[k]];
        if (!fieldOk(f, w, g, day)) {
          return {
            ok: false, reading: best.reading, mism: best.mism,
            fault: { field: f, index: k, want: f === 'position' ? w.position : w[f], got: g[f === 'position' ? 'layers' : f], wantSpec: w, gotSpec: g },
          };
        }
      }
    }
    throw new Error('판정 불일치');
  }

  // threads 선택을 다음 방문 주문에 합성. choices: {"person:choiceIdx": optionIdx}
  function compose(order, choices) {
    let items = order.items.map((i) => ({ ...i }));
    let reply = null, echo = null;
    const t = THR[order.person];
    if (t) {
      t.choices.forEach((ch, ci) => {
        const key = `${order.person}:${ci}`;
        if (ch.day + 12 === order.day && choices[key] !== undefined) {
          const opt = ch.options[choices[key]];
          reply = opt.reply;
          if (opt.extra) items.push({ ...opt.extra });
          if (opt.override) items[0] = { ...items[0], ...opt.override };
        }
      });
      const k0 = `${order.person}:0`;
      if (order.day === t.choices[1].day && choices[k0] !== undefined) echo = t.echo[choices[k0]];
    }
    return { items, reply, echo };
  }

  function price(spec, day) {
    const food = B.food;
    if (spec.menu === extra.freeMenu) {
      const m = MEN[extra.freePriceMenu];
      return rnd(B.base + 2 * food[m.bread] + m.layers.reduce((s, l) => s + food[l], 0));
    }
    let p = B.base + 2 * food[spec.bread] + spec.layers.reduce((s, l) => s + food[l], 0);
    if (spec.menu === extra.houseMenu) p *= B.house;
    return rnd(p);
  }

  const markedTag = (day) => B.priceDays[String(day)] ?? null;

  function drawCost(ing, day, free) {
    if ((free[ing] || 0) > 0) { free[ing] -= 1; return { cost: 0, free: true, marked: false }; }
    let c = B.food[ing];
    const tag = markedTag(day);
    const marked = tag !== null && ING[ing].tags.includes(tag);
    if (marked) c *= B.markup;
    return { cost: rnd(c), free: false, marked };
  }

  function thresholds(n, hits, perkTime = 0, tools = []) {
    const add = B.grace * (hits >= B.friend ? 1 : 0) + B.serviceExtension * (tools.includes('rest') ? 1 : 0) + perkTime;
    return { quick: B.quick + (n - 1) * B.perExtra + add, late: B.late + (n - 1) * B.lateExtra + add };
  }

  const pickupLimit = (tools = []) => B.pickupTime + B.pickupGrace * (tools.includes('bell') ? 1 : 0);

  function ventSeconds(day, { dirty = false, tools = [] } = {}) {
    const base = CAL[day].works ? B.worksVent : B.vent;
    return (base + (dirty ? B.repairPenalty : 0)) / (tools.includes('fan') ? B.ventDivisor : 1);
  }

  function visits(day) {
    const c = CAL[day];
    const w = c.walk.slice(0, B.regularPerDay);
    return [w[0], c.lead, ...w.slice(1), ...(c.guest ? [c.guest] : [])];
  }

  const chapterStartDay = (chapter) => Math.min(...data.calendar.filter((c) => c.chapter === chapter).map((c) => c.day));

  function personName(order) {
    if (order.person === 'dispatch') return BOOK[order.day]?.name ?? '예약';
    return PEOPLE[order.person]?.name ?? order.person;
  }

  // 빵 한 면의 상태와 판 속의 상태. 구간은 시작 포함 끝 제외.
  function breadFaceState(sec) {
    if (sec < B.face) return '설익음';
    if (sec < B.crisp) return '보통';
    if (sec < B.burn) return '바삭';
    return '탐';
  }
  function panState(sec) {
    if (sec < B.pan) return '설익음';
    if (sec < B.char) return '알맞음';
    return '탐';
  }

  return {
    B, ING, ING_ORDER, MEN, ORD, CAL, BOOK, THR, PEOPLE, DAYS, extra, data, stepUnlock,
    kindOf, rnd, openIngs, openFillings, openBreads, openMenus, defaultHouse, baseSpec, normalize,
    fieldOk, alternateWants, judge, compose, price, drawCost, markedTag, thresholds, pickupLimit,
    ventSeconds, visits, chapterStartDay, personName, breadFaceState, panState,
  };
}
