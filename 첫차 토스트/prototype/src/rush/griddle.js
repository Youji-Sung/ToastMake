// 러시 실험의 작업대: 큰 철판 한 판과 봉투 칸. 조립은 철판 위에서 한다.
// 칸에는 빵(위에 속을 올린다), 따로 굽는 속, 덮은 토스트 중 하나가 놓인다. 시간은 정수 ms.

let uidSeq = 1;

export class Griddle {
  /**
   * @param rules createRules 결과
   * @param o { cells, bags, breads:{id:{name,adds}}, draw(ing)->{cost} }
   */
  constructor(rules, o) {
    const B = rules.B;
    this.r = rules;
    this.breads = o.breads;
    this.drawFn = o.draw;
    this.ms = { face: B.face * 1000, burn: B.burn * 1000, pan: B.pan * 1000, char: B.char * 1000 };
    this.maxTops = B.limit;
    this.cells = Array(o.cells).fill(null);
    this.bags = Array(o.bags).fill(null);
    this.waste = 0;
  }

  kindOf(ing) { return this.breads[ing] ? 'bread' : this.r.kindOf(ing); }
  nameOf(ing) { return this.breads[ing]?.name ?? this.r.ING[ing].name; }
  faceOk(ms) { return ms >= this.ms.face && ms < this.ms.burn; }
  breadOk(p) { return p.faces.every((f) => this.faceOk(f)); }
  panOk(p) { return p.heat >= this.ms.pan && p.heat < this.ms.char; }
  burnt(p) {
    if (p.kind === 'bread') return p.faces.some((f) => f >= this.ms.burn);
    return p.kind === 'pan' && p.heat >= this.ms.char;
  }
  units(p) {
    if (p.kind === 'toast') return 2 + p.layers.length;
    return 1 + (p.tops?.length ?? 0);
  }
  fail(err) { return { ok: false, err }; }

  advance(dt) {
    if (dt <= 0) return;
    for (const p of this.cells) {
      if (!p) continue;
      if (p.kind === 'bread') p.faces[p.down] += dt;
      else if (p.kind === 'pan') p.heat += dt;
    }
  }

  // 재료함에서 칸으로. 빈 칸이면 굽기 시작, 빵이 있으면 그 위에 올린다.
  canPlace(ing, slot) {
    const kind = this.kindOf(ing), p = this.cells[slot];
    if (!p) return kind === 'cold' ? this.fail('빵 위에 올려요') : { ok: true };
    if (p.kind !== 'bread') return this.fail('칸이 차 있어요');
    if (kind !== 'cold') return this.fail('철판 빈 칸에서 먼저 구워요');
    return this.canTop(p);
  }
  canTop(p) {
    if (!this.faceOk(p.faces[1 - p.down])) {
      return this.fail(p.faces[1 - p.down] < this.ms.face ? '구운 면이 위로 오게 먼저 뒤집어요' : '탄 빵이에요');
    }
    if (p.tops.length >= this.maxTops) return this.fail(`속은 ${this.maxTops}개까지`);
    return { ok: true };
  }
  place(ing, slot) {
    const chk = this.canPlace(ing, slot);
    if (!chk.ok) return chk;
    const kind = this.kindOf(ing), p = this.cells[slot];
    const c = this.drawFn(ing);
    if (p) p.tops.push(ing);
    else if (kind === 'bread') this.cells[slot] = { uid: uidSeq++, kind, ing, faces: [0, 0], down: 0, tops: [] };
    else this.cells[slot] = { uid: uidSeq++, kind, ing, heat: 0 };
    return { ok: true, cost: c.cost, topped: !!p };
  }

  canFlip(slot) {
    const p = this.cells[slot];
    if (!p) return this.fail('빈 칸');
    if (p.kind !== 'bread') return this.fail('빵만 뒤집어요');
    if (p.tops.length) return this.fail('속을 올린 빵은 뒤집지 않아요');
    return { ok: true };
  }
  flip(slot) {
    const chk = this.canFlip(slot);
    if (!chk.ok) return chk;
    const p = this.cells[slot];
    p.down = 1 - p.down;
    return { ok: true };
  }

  // 칸에서 칸으로: 빈 칸이면 자리 옮기기, 구운 속을 빵 위에, 빵을 빵 위에 놓으면 덮기.
  move(from, to) {
    const a = this.cells[from], b = this.cells[to];
    if (!a) return this.fail('빈 칸');
    if (from === to) return this.fail('같은 칸');
    if (!b) {
      this.cells[to] = a;
      this.cells[from] = null;
      return { ok: true, moved: true };
    }
    if (b.kind !== 'bread') return this.fail('칸이 차 있어요');
    if (a.kind === 'toast') return this.fail('덮은 토스트는 봉투로 보내요');
    if (a.kind === 'pan') {
      if (!this.panOk(a)) return this.fail(a.heat < this.ms.pan ? '아직 덜 익었어요' : '타서 못 써요');
      const chk = this.canTop(b);
      if (!chk.ok) return chk;
      b.tops.push(a.ing);
      this.cells[from] = null;
      return { ok: true, topped: true };
    }
    if (a.ing !== b.ing) return this.fail('같은 빵으로 덮어요');
    for (const p of [a, b]) {
      if (p.faces.some((f) => f >= this.ms.burn)) return this.fail('탄 빵은 못 써요');
      if (p.faces.some((f) => f < this.ms.face)) return this.fail('양면이 다 익어야 덮어요');
    }
    if (a.tops.length + b.tops.length > this.maxTops) return this.fail(`속은 ${this.maxTops}개까지`);
    const toast = { uid: uidSeq++, kind: 'toast', bread: b.ing, layers: [...b.tops, ...[...a.tops].reverse()] };
    this.cells[to] = toast;
    this.cells[from] = null;
    return { ok: true, closed: true, toast };
  }

  pack(slot) {
    const p = this.cells[slot];
    if (!p || p.kind !== 'toast') return this.fail('덮은 토스트만 봉투에 담아요');
    const i = this.bags.indexOf(null);
    if (i < 0) return this.fail('봉투 칸이 가득 찼어요');
    this.bags[i] = p;
    this.cells[slot] = null;
    return { ok: true, bag: i };
  }

  takeBag(i) {
    const b = this.bags[i];
    this.bags[i] = null;
    return b;
  }

  discard(area, slot) {
    const arr = area === 'bag' ? this.bags : this.cells;
    const p = arr[slot];
    if (!p) return this.fail('빈 칸');
    arr[slot] = null;
    this.waste += this.units(p);
    return { ok: true, units: this.units(p) };
  }

  leftoverUnits() {
    return [...this.cells, ...this.bags].filter(Boolean).reduce((s, p) => s + this.units(p), 0);
  }
}
