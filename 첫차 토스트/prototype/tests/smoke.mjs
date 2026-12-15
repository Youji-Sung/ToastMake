import { loadRules } from './load-node.mjs';
import { DaySession, initialCarry } from '../src/core/session.js';
import { runBotSync } from '../src/core/bot.js';
const r = loadRules();
for (const day of [1, 30, 55]) {
  const clock = { t: 0 };
  const s = new DaySession(r, { day, carry: initialCarry(r, day), now: () => clock.t });
  s.openDoor();
  runBotSync(s, { handMs: 1000 }, clock);
  console.log(day, s.phase, JSON.stringify(s.summary));
  for (const x of s.results) console.log(' ', x.job.key, x.res.kind, x.res.timing, x.elapsed/1000, x.res.faultText);
}
