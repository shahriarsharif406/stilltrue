// StillTrue core. Plain code only: no model call ever decides whether an approved action may run.
export const get = (o, p) => p.split('.').reduce((v, k) => v?.[k], o);
export function set(o, p, value) {
  const c = structuredClone(o), keys = p.split('.'), last = keys.pop();
  keys.reduce((v, k) => v[k], c)[last] = value;
  return c;
}
export const stable = (v) => JSON.stringify(v, (_, x) =>
  x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x);
export const sameAction = (a, b) => stable(a ?? null) === stable(b ?? null);

export function holds(c, world) {
  const v = get(world, c.path);
  if (v === undefined) return false;
  switch (c.op) {
    case 'eq': return v === c.value;
    case 'neq': return v !== c.value;
    case 'lte': return typeof v === 'number' && v <= c.value;
    case 'gte': return typeof v === 'number' && v >= c.value;
    case 'in': return Array.isArray(c.value) && c.value.includes(v);
    default: return false; // unknown operator: fail closed
  }
}

// One world per alternative value of each watched fact.
export function makeProbes(world, fields) {
  return fields.flatMap((f) => f.values.filter((v) => v !== get(world, f.path))
    .map((value) => ({ path: f.path, value })))
    .map((p, id) => ({ id, ...p, world: set(world, p.path, p.value) }));
}

// Turn "which single changes flipped the decision" into checkable conditions.
export function deriveConditions(world, probes, answers) {
  const flipped = (p) => answers.get(p.id) !== true; // missing answer counts as flipped
  const paths = [...new Set(probes.map((p) => p.path))];
  return paths.flatMap((path) => {
    const mine = probes.filter((p) => p.path === path);
    if (!mine.some(flipped)) return [];
    const now = get(world, path);
    const safe = mine.filter((p) => !flipped(p)).map((p) => p.value);
    if (typeof now !== 'number') return [safe.length ? { path, op: 'in', value: [now, ...safe], source: 'skeptic' }
      : { path, op: 'eq', value: now, source: 'skeptic' }];
    const out = [];
    const below = mine.filter((p) => flipped(p) && p.value < now).map((p) => p.value);
    const above = mine.filter((p) => flipped(p) && p.value > now).map((p) => p.value);
    if (below.length) {
      const edge = Math.max(...below);
      out.push({ path, op: 'gte', value: Math.min(now, ...safe.filter((v) => v > edge)), source: 'skeptic' });
    }
    if (above.length) {
      const edge = Math.min(...above);
      out.push({ path, op: 'lte', value: Math.max(now, ...safe.filter((v) => v < edge)), source: 'skeptic' });
    }
    if (out.length === 2 && out[0].value === out[1].value) return [{ path, op: 'eq', value: out[0].value, source: 'skeptic' }];
    return out;
  });
}

export function checkPlan(plan, scenario, world) {
  if (!plan?.action || !scenario.tools.includes(plan.action.tool)) throw new Error('plan: unknown or missing tool');
  if (!Array.isArray(plan.conditions)) throw new Error('plan: conditions missing');
  const known = new Set(scenario.fields.map((f) => f.path));
  // Drop conditions the model invented or that are already false.
  return plan.conditions.filter((c) => known.has(c.path) && holds(c, world)).map((c) => ({ ...c, source: 'planner' }));
}

// Planner proposes, Skeptic probes. If the Skeptic cannot run, guard every watched fact.
export async function propose(scenario, world, model) {
  const trace = [];
  const plan = await model.plan(scenario, world);
  const own = checkPlan(plan, scenario, world);
  trace.push({ agent: 'planner', note: `proposed ${plan.action.tool}, named ${own.length} condition(s)` });
  const probes = makeProbes(world, scenario.fields);
  let found, degraded = false;
  try {
    const answers = await model.probe(scenario, plan.action, probes);
    found = deriveConditions(world, probes, answers);
    trace.push({ agent: 'skeptic', note: `tried ${probes.length} changed worlds, ${found.length} condition(s) mattered` });
  } catch (e) {
    degraded = true;
    found = scenario.fields.map((f) => ({ path: f.path, op: 'eq', value: get(world, f.path), source: 'fail-closed' }));
    trace.push({ agent: 'skeptic', note: `unavailable (${e.message}); guarding every watched fact` });
  }
  const have = new Set(own.map((c) => stable([c.path, c.op, c.value])));
  const pinned = new Set(own.filter((c) => c.op === 'eq').map((c) => c.path)); // already the strictest possible
  const conditions = [...own, ...found.filter((c) => !have.has(stable([c.path, c.op, c.value])) && !pinned.has(c.path))];
  return { action: plan.action, reason: plan.reason ?? '', conditions, plannerOnly: own, degraded, trace };
}

export const approve = (proposal, world) =>
  ({ action: structuredClone(proposal.action), conditions: proposal.conditions, seen: structuredClone(world), used: false });

// The Gate. `action` is what is about to run; it must be exactly what was approved, and only once.
export function gate(approval, liveWorld, action = approval.action) {
  if (approval.used) return { run: false, why: 'approval already used', broken: [] };
  if (!sameAction(action, approval.action)) return { run: false, why: 'action differs from what was approved', broken: [] };
  const broken = approval.conditions.filter((c) => !holds(c, liveWorld))
    .map((c) => ({ ...c, then: get(approval.seen, c.path), now: get(liveWorld, c.path) }));
  if (broken.length) return { run: false, why: 'the facts behind this approval changed', broken };
  approval.used = true; // claim before the side effect
  return { run: true, why: 'every condition still holds', broken: [] };
}
