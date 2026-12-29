// POST {scenario, changes?} -> a live proposal. Only built-in scenarios are accepted, so the key cannot be used as a free chatbot.
import { propose } from './engine.mjs';
import { byId } from './scenarios.mjs';
import { applyChange } from './compare.mjs';
import { gemini } from './gemini.mjs';
const cache = new Map();
export async function handle(body, key, make = gemini) {
  const s = byId(body?.scenario);
  if (!s) return [400, { error: 'unknown scenario' }];
  const changes = body.changes ?? [];
  const valid = Array.isArray(changes) && changes.length <= s.fields.length && changes.every((c) =>
    Array.isArray(c) && s.fields.some((f) => f.path === c[0] && f.values.includes(c[1])));
  if (!valid) return [400, { error: 'unknown change' }];
  const world = applyChange(s.world, changes), id = s.id + JSON.stringify(world);
  if (!key) return [503, { error: 'live mode is not configured' }];
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < 600000) return [200, { ...hit.proposal, cached: true }];
  try {
    const model = make(key);
    if (!s.truth(world)) return [200, { action: { tool: 'none', args: {} }, conditions: [], policySaysStop: true }];
    const p = await propose(s, world, model);
    const proposal = { ...p, models: [...new Set(model.used)], at: new Date().toISOString() };
    if (!p.degraded) cache.set(id, { at: Date.now(), proposal });
    return [200, proposal];
  } catch (e) { return [502, { error: e.message }]; }
}
