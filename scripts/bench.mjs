// node scripts/bench.mjs           practice stand-in (checks the mechanism only)
// node scripts/bench.mjs --live    real model, needs GEMINI_API_KEY
import { writeFileSync, mkdirSync } from 'node:fs';
import { propose, sameAction } from '../src/engine.mjs';
import { scenarios } from '../src/scenarios.mjs';
import { practice } from '../src/practice.mjs';
import { gemini } from '../src/gemini.mjs';
import { changesFor, score } from '../src/compare.mjs';
const live = process.argv.includes('--live');
if (live && !process.env.GEMINI_API_KEY) { console.error('GEMINI_API_KEY is not set'); process.exit(1); }
const results = { at: new Date().toISOString(), mode: live ? 'gemini' : 'practice (no AI)', scenarios: [] };
for (const s of scenarios) {
  const model = live ? gemini(process.env.GEMINI_API_KEY, fetch, 5000, 180000) : practice;
  try {
    const p = await propose(s, s.world, model), { singles, pairs } = changesFor(s);
    results.scenarios.push({ id: s.id, proposedCorrectly: sameAction(p.action, s.truth(s.world)), degraded: p.degraded,
      models: [...new Set(model.used ?? [])], proposal: p, singles: score(s, p, singles), pairs: score(s, p, pairs) });
  } catch (e) { results.scenarios.push({ id: s.id, error: e.message }); }
}
mkdirSync('bench', { recursive: true });
writeFileSync(`bench/results-${live ? 'live' : 'practice'}.json`, JSON.stringify(results, null, 2));
for (const r of results.scenarios) {
  console.log(`\n${r.id}${r.error ? ' ERROR ' + r.error : r.degraded ? ' (skeptic unavailable)' : ''}`);
  if (!r.error) console.log('models', r.models.join(','), '| proposed correctly:', r.proposedCorrectly);
  if (!r.error) for (const set of ['singles', 'pairs']) console.log(set, Object.entries(r[set])
    .map(([n, t]) => `${n}: wrong ${t.wrongRuns}, needless ${t.needlessStops} /${t.total}`).join(' | '));
}
