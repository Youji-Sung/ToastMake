// 한 주문의 작업대: 철판·창내기 틀·트레이·조립 칸·식힘망·봉투.
// 시간은 정수 밀리초(게임 시간). 모든 물품은 이 작업대(=한 주문) 안에서만 유효하다.
import { LABELS } from './rules.js';

let uidSeq = 1;
const nextUid = () => uidSeq++;

export class Kitchen {
  /**
   * @param rules createRules 결과
   * @param o { day, nProducts, ventMs, draw(ing)->{cost}, emit(evt), stepsOpen:Set }
   */
  constructor(rules, o) {
    const B = rules.B;
    this.r = rules;
    this.day = o.day;
    this.n = o.nProducts;
    this.ventMs = o.ventMs;
    this.drawFn = o.draw;
    this.emit = o.emit || (() => {});
    this.stepsOpen = o.stepsOpen;
    this.ms = { face: B.face * 1000, crisp: B.crisp * 1000, burn: B.burn * 1000, pan: B.pan * 1000, char: B.char * 1000 };
    this.griddle = Array(o.slotCount ?? B.slotCount).fill(null);
    this.prep = null; // 창내기 틀 위의 생빵 한 장
    this.tray = [];
    this.trayCap = this.n * (B.limit + 2);
    this.asm = Array.from({ length: this.n }, () => null);
    this.rack = Array(o.rackCount ?? B.rack).fill(null);
    this.bags = Array(this.n).fill(null);
    this.waste = 0; // 버린 낱재료 단위 수
  }

  // ---------- 상태 ----------
  faceState(ms) { return this.r.breadFaceState(ms / 1000); }
  panState(ms) { return this.r.panState(ms / 1000); }
  usable(p) {
    if (p.kind === 'bread') return p.faces.every((f) => f >= this.ms.face && f < this.ms.burn);
    if (p.kind === 'pan') return p.heat >= this.ms.pan && p.heat < this.ms.char;
    return true;
  }
  partLabel(p) {
    const n = this.r.ING[p.ing].name;
    if (p.kind === 'bread') return `${n}${p.window ? '(창)' : ''} ${p.faces.map((f) => this.faceState(f)).join('/')}`;
    if (p.kind === 'pan') return `${n} ${this.panState(p.heat)}`;
    return n;
  }
  stackUnits(s) { return (s.bottom ? 1 : 0) + s.layers.length + (s.top ? 1 : 0); }

  makePart(ing) {
    const kind = this.r.kindOf(ing);
    const p = { uid: nextUid(), ing, kind };
    if (kind === 'bread') { p.faces = [0, 0]; p.down = 0; p.window = false; }
    if (kind === 'pan') p.heat = 0;
    return p;
  }

  // 조립된 제품의 판정용 사양. 앞면 = 처음 철판에 닿은 면.
  productSpec(s, pack, label) {
    const faces = [...s.bottom.faces, ...s.top.faces].map((f) => this.faceState(f));
    const toast = faces.every((f) => f === faces[0]) ? faces[0] : faces;
    const steps = [...s.steps];
    if (s.top.window) steps.push('창내기');
    return {
      bread: s.bottom.ing, layers: s.layers.map((p) => p.ing), toast, press: s.pressed, cut: s.cut,
      pack, label, steps: steps.sort(),
    };
  }

  // ---------- 시간 ----------
  advance(dt) {
    if (dt <= 0) return;
    for (const g of this.griddle) {
      if (!g) continue;
      if (g.kind === 'bread') g.faces[g.down] += dt; else g.heat += dt;
    }
    for (let i = 0; i < this.rack.length; i++) {
      const r = this.rack[i];
      if (!r) continue;
      r.remain -= dt;
      if (r.remain <= 0) {
        this.bags[r.bagIdx] = { stack: r.stack, spec: this.productSpec(r.stack, '도시락', '무표'), pack: '도시락', label: '무표' };
        this.rack[i] = null;
        this.emit({ type: 'vented', bag: r.bagIdx });
      }
    }
  }

  // ---------- 동작 ----------
  // 모든 동작은 {ok, err?, ...} 를 돌려준다. 실패한 동작은 상태를 바꾸지 않는다.
  fail(err) { return { ok: false, err }; }

  freeBagIdx() {
    const reserved = new Set(this.rack.filter(Boolean).map((r) => r.bagIdx));
    return this.bags.findIndex((b, i) => b === null && !reserved.has(i));
  }

  // 재료함에서 꺼내 바로 놓는다. 놓을 수 있을 때만 인출(비용 발생).
  draw(ing, dest) {
    const kind = this.r.kindOf(ing);
    if (dest.area === 'griddle') {
      if (kind === 'cold') return this.fail('찬·잼은 철판에 올리지 않아요');
      if (this.griddle[dest.slot]) return this.fail('철판 칸이 차 있어요');
      const p = this.makePart(ing);
      const c = this.drawFn(ing);
      this.griddle[dest.slot] = p;
      return { ok: true, part: p, cost: c.cost };
    }
    if (dest.area === 'prep') {
      if (!this.stepsOpen.has('창내기')) return this.fail('창내기는 아직 열리지 않았어요');
      if (kind !== 'bread') return this.fail('창내기 틀에는 빵만 올려요');
      if (this.prep) return this.fail('창내기 틀이 차 있어요');
      const p = this.makePart(ing);
      p.window = true;
      const c = this.drawFn(ing);
      this.prep = p;
      return { ok: true, part: p, cost: c.cost };
    }
    if (kind !== 'cold') return this.fail('빵과 판 재료는 철판에 먼저 올려요');
    if (dest.area === 'tray') {
      if (this.tray.length >= this.trayCap) return this.fail('트레이가 가득 찼어요');
      const p = this.makePart(ing);
      const c = this.drawFn(ing);
      this.tray.push(p);
      return { ok: true, part: p, cost: c.cost };
    }
    if (dest.area === 'asm') {
      const p = this.makePart(ing);
      const chk = this.canStack(dest.slot, p);
      if (!chk.ok) return chk;
      const c = this.drawFn(ing);
      this.stackPart(dest.slot, p);
      return { ok: true, part: p, cost: c.cost };
    }
    return this.fail('놓을 수 없는 곳');
  }

  prepToGriddle(slot) {
    if (!this.prep) return this.fail('창내기 틀이 비어 있어요');
    if (this.griddle[slot]) return this.fail('철판 칸이 차 있어요');
    this.griddle[slot] = this.prep;
    this.prep = null;
    return { ok: true };
  }

  flip(slot) {
    const g = this.griddle[slot];
    if (!g) return this.fail('빈 칸');
    if (g.kind !== 'bread') return this.fail('판 속은 한 면만 익혀요');
    const before = { face: g.down, heat: g.faces[g.down], other: g.faces[1 - g.down] };
    g.down = 1 - g.down;
    return { ok: true, part: g, cook: before };
  }

  canStack(slot, p) {
    if (slot < 0 || slot >= this.asm.length) return this.fail('조립 칸 없음');
    if (!this.usable(p)) return this.fail(`${this.partLabel(p)} 상태라 조립할 수 없어요`);
    const s = this.asm[slot];
    if (s && (s.covered || s.packed)) return this.fail('이미 덮은 토스트예요');
    if (!s) {
      if (p.kind !== 'bread') return this.fail('아랫빵을 먼저 놓아요');
      if (p.window) return this.fail('창을 낸 빵은 윗빵으로만 써요');
      return { ok: true, role: 'bottom' };
    }
    if (p.kind === 'bread') {
      if (p.ing !== s.bottom.ing) return this.fail('아랫빵과 같은 종류로 덮어요');
      return { ok: true, role: 'top' };
    }
    return { ok: true, role: 'layer' };
  }

  stackPart(slot, p) {
    const s = this.asm[slot];
    if (!s) {
      this.asm[slot] = { uid: nextUid(), bottom: p, layers: [], top: null, covered: false, steps: [], pressed: false, cut: '통' };
      return 'bottom';
    }
    if (p.kind === 'bread') { s.top = p; s.covered = true; return 'top'; }
    s.layers.push(p);
    return 'layer';
  }

  // 철판에서 건지기: 트레이 또는 조립 칸으로.
  take(slot, dest) {
    const g = this.griddle[slot];
    if (!g) return this.fail('빈 칸');
    const cook = g.kind === 'bread' ? { face: g.down, heat: g.faces[g.down], other: g.faces[1 - g.down] } : { heat: g.heat };
    if (dest.area === 'tray') {
      if (this.tray.length >= this.trayCap) return this.fail('트레이가 가득 찼어요');
      this.griddle[slot] = null;
      this.tray.push(g);
      return { ok: true, part: g, cook };
    }
    if (dest.area === 'asm') {
      const chk = this.canStack(dest.slot, g);
      if (!chk.ok) return chk;
      this.griddle[slot] = null;
      const role = this.stackPart(dest.slot, g);
      return { ok: true, part: g, cook, role };
    }
    return this.fail('놓을 수 없는 곳');
  }

  // 트레이 → 조립 칸
  move(uid, dest) {
    const i = this.tray.findIndex((p) => p.uid === uid);
    if (i < 0) return this.fail('트레이에 없는 재료');
    if (dest.area !== 'asm') return this.fail('놓을 수 없는 곳');
    const p = this.tray[i];
    const chk = this.canStack(dest.slot, p);
    if (!chk.ok) return chk;
    this.tray.splice(i, 1);
    const role = this.stackPart(dest.slot, p);
    return { ok: true, part: p, role };
  }

  // 덮기 전 맨 위부터 트레이로 되돌리기
  unstack(slot) {
    const s = this.asm[slot];
    if (!s) return this.fail('빈 조립 칸');
    if (s.covered) return this.fail('덮은 뒤에는 속을 꺼낼 수 없어요');
    if (this.tray.length >= this.trayCap) return this.fail('트레이가 가득 찼어요');
    if (s.layers.length) this.tray.push(s.layers.pop());
    else { this.tray.push(s.bottom); this.asm[slot] = null; }
    return { ok: true };
  }

  needCovered(slot) {
    const s = this.asm[slot];
    if (!s) return [null, this.fail('빈 조립 칸')];
    if (!s.covered) return [null, this.fail('아직 덮지 않았어요')];
    return [s, null];
  }

  trim(slot) {
    const [s, e] = this.needCovered(slot); if (e) return e;
    if (!this.stepsOpen.has('귀떼기')) return this.fail('귀떼기는 아직 열리지 않았어요');
    if (s.steps.includes('귀떼기')) return this.fail('이미 귀를 뗐어요');
    if (s.pressed || s.cut !== '통') return this.fail('귀떼기는 누르기·자르기 전에 해요');
    s.steps.push('귀떼기');
    return { ok: true };
  }

  press(slot) {
    const [s, e] = this.needCovered(slot); if (e) return e;
    if (s.pressed) return this.fail('이미 눌렀어요');
    if (s.cut !== '통') return this.fail('누르기는 자르기 전에 해요');
    s.pressed = true;
    return { ok: true };
  }

  cut(slot, dir) {
    const [s, e] = this.needCovered(slot); if (e) return e;
    if (s.cut !== '통') return this.fail('이미 잘랐어요');
    if (dir !== '세로' && dir !== '사선') return this.fail('자르는 방향');
    s.cut = dir;
    return { ok: true };
  }

  wrap(slot) {
    const [s, e] = this.needCovered(slot); if (e) return e;
    if (!this.stepsOpen.has('따로싸기')) return this.fail('따로싸기는 아직 열리지 않았어요');
    if (s.cut === '통') return this.fail('따로싸기는 자른 뒤에 해요');
    if (s.steps.includes('따로싸기')) return this.fail('이미 쌌어요');
    s.steps.push('따로싸기');
    return { ok: true };
  }

  packNow(slot) {
    const [s, e] = this.needCovered(slot); if (e) return e;
    const b = this.freeBagIdx();
    if (b < 0) return this.fail('완성품 칸이 없어요');
    this.bags[b] = { stack: s, spec: this.productSpec(s, '즉석', '무표'), pack: '즉석', label: '무표' };
    this.asm[slot] = null;
    return { ok: true, bag: b };
  }

  toRack(slot) {
    const [s, e] = this.needCovered(slot); if (e) return e;
    const ri = this.rack.findIndex((x) => x === null);
    if (ri < 0) return this.fail('식힘망이 차 있어요');
    const b = this.freeBagIdx();
    if (b < 0) return this.fail('완성품 칸이 없어 망에 올릴 수 없어요');
    this.rack[ri] = { stack: s, remain: this.ventMs, bagIdx: b, total: this.ventMs };
    this.asm[slot] = null;
    return { ok: true, rack: ri, bag: b };
  }

  // 배기 중간 회수: 선점 해제, 배기 초기화, 빈 조립 칸으로
  unrack(ri) {
    const r = this.rack[ri];
    if (!r) return this.fail('빈 망');
    const slot = this.asm.findIndex((x) => x === null);
    if (slot < 0) return this.fail('빈 조립 칸이 없어요');
    this.asm[slot] = r.stack;
    this.rack[ri] = null;
    return { ok: true, slot };
  }

  label(bagIdx, value) {
    const b = this.bags[bagIdx];
    if (!b) return this.fail('빈 봉투 칸');
    b.label = value ?? LABELS[(LABELS.indexOf(b.label) + 1) % LABELS.length];
    b.spec = { ...b.spec, label: b.label };
    return { ok: true, label: b.label };
  }

  discard(ref) {
    let units = 0;
    if (ref.area === 'griddle') {
      if (!this.griddle[ref.slot]) return this.fail('빈 칸');
      this.griddle[ref.slot] = null; units = 1;
    } else if (ref.area === 'prep') {
      if (!this.prep) return this.fail('비어 있음');
      this.prep = null; units = 1;
    } else if (ref.area === 'tray') {
      const i = this.tray.findIndex((p) => p.uid === ref.uid);
      if (i < 0) return this.fail('없음');
      this.tray.splice(i, 1); units = 1;
    } else if (ref.area === 'asm') {
      const s = this.asm[ref.slot];
      if (!s) return this.fail('빈 조립 칸');
      units = this.stackUnits(s); this.asm[ref.slot] = null;
    } else if (ref.area === 'bag') {
      const b = this.bags[ref.slot];
      if (!b) return this.fail('빈 봉투 칸');
      units = this.stackUnits(b.stack); this.bags[ref.slot] = null;
    } else if (ref.area === 'rack') {
      const r = this.rack[ref.slot];
      if (!r) return this.fail('빈 망');
      units = this.stackUnits(r.stack); this.rack[ref.slot] = null;
    } else return this.fail('버릴 수 없음');
    this.waste += units;
    return { ok: true, units };
  }

  // 전달 시 봉투 밖에 남은 것(미사용품) 단위 수
  leftoverUnits() {
    let u = this.griddle.filter(Boolean).length + (this.prep ? 1 : 0) + this.tray.length;
    for (const s of this.asm) if (s) u += this.stackUnits(s);
    for (const r of this.rack) if (r) u += this.stackUnits(r.stack);
    return u;
  }

  bagSpecs() { return this.bags.filter(Boolean).map((b) => b.spec); }
}
