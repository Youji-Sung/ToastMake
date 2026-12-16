// 러시 실험 기록. 표마다 열이 고정된 행을 만들고 저장은 sink가 맡는다.

export const RUSH_TABLES = {
  rush_actions: ['session', 'mode', 'pace', 'sweep', 'seq', 'action', 'target', 'ok', 'error', 'game_s', 'real_s',
    'gap_real_s', 'gap_game_s', 'waiting', 'drag_ms', 'input', 'detail'],
  rush_guests: ['session', 'mode', 'pace', 'sweep', 'no', 'person', 'name', 'menus', 'products', 'arrive_s', 'order_s',
    'served_s', 'wait_s', 'quick_s', 'result', 'rejects', 'bill', 'tip'],
  rush_runs: ['session', 'mode', 'pace', 'sweep', 'end', 'guests', 'served', 'quick', 'normal', 'missed', 'rejects',
    'waste_units', 'leftover_units', 'game_s', 'bus_left_s', 'real_s', 'paused_real_s', 'actions', 'failed_actions',
    'sweep_hits', 'gap_median_s', 'gap_p90_s', 'gap_max_s', 'stalls', 'revenue', 'tips', 'draws', 'net', 'felt'],
};

const r3 = (x) => (x === null || x === undefined || x === '' ? '' : Math.round(x * 1000) / 1000);

export class RushRecorder {
  constructor({ session, mode = 'manual', sink = () => {} }) {
    this.session = session;
    this.mode = mode;
    this.sink = sink;
    this.rows = Object.fromEntries(Object.keys(RUSH_TABLES).map((t) => [t, []]));
  }
  row(table, obj) {
    const cols = RUSH_TABLES[table];
    const full = { session: this.session, mode: this.mode, ...obj };
    const arr = cols.map((c) => {
      const v = full[c];
      if (typeof v === 'number') return r3(v);
      if (typeof v === 'boolean') return v ? 1 : 0;
      return v ?? '';
    });
    this.rows[table].push(arr);
    this.sink(table, cols, arr);
  }
}
