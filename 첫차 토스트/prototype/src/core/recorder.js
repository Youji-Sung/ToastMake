// 플레이 기록. 표마다 열이 고정된 CSV 행을 만든다. 실제 저장은 sink가 맡는다.

export const TABLES = {
  actions: ['session', 'mode', 'day', 'seq', 'job_no', 'order_id', 'job_type', 'action', 'target', 'ok', 'error',
    'game_s', 'real_s', 'gap_real_s', 'gap_game_s', 'drag_ms', 'input', 'detail'],
  cook: ['session', 'mode', 'day', 'order_id', 'action', 'ingredient', 'kind', 'face', 'target', 'target_s',
    'heat_s', 'delta_s', 'delta_normal_s', 'delta_crisp_s', 'state', 'game_s', 'real_s', 'input'],
  orders: ['session', 'mode', 'day', 'job_no', 'order_id', 'job_type', 'person', 'name', 'products', 'menus',
    'read_real_s', 'wait_real_s', 'elapsed_game_s', 'cook_real_s', 'paused_real_s', 'ask_used', 'quick_s', 'late_s', 'limit_s',
    'timing', 'result', 'reading', 'fault_field', 'fault_text', 'stars', 'bill', 'tip', 'member_tip', 'refund', 'insight',
    'pickup_pay', 'draw_cost', 'draws', 'discarded_units', 'unused_units', 'shift', 'actions'],
  days: ['session', 'mode', 'day', 'chapter', 'works', 'hall_orders', 'hall_products', 'booking', 'booking_products',
    'day_real_s', 'service_real_s', 'game_s', 'paused_real_s', 'reading_real_s', 'booking_lock_real_s',
    'correct', 'quick', 'normal', 'late', 'failed', 'avg_stars', 'revenue', 'tips', 'insight', 'pickup_pay', 'refunds',
    'draws', 'rent', 'net', 'cash_end', 'relief', 'review'],
};

const r3 = (x) => (x === null || x === undefined || x === '' ? '' : Math.round(x * 1000) / 1000);

export class Recorder {
  constructor({ session, mode = 'manual', sink = () => {} }) {
    this.session = session;
    this.mode = mode;
    this.sink = sink;
    this.rows = { actions: [], cook: [], orders: [], days: [] };
  }
  row(table, obj) {
    const cols = TABLES[table];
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

export function toCsv(cols, rows) {
  const esc = (v) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
  };
  return [cols, ...rows].map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}
