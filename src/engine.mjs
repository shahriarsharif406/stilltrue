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
  if (c.op === 'never') // two facts that are only unsafe together
    return Array.isArray(c.all) && c.all.every((x) => get(world, x.path) !== undefined) && !c.all.every((x) => holds(x, world));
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

// Pairs are only worth probing when each change was harmless on its own.
export function makePairProbes(world, probes, answers) {
  const safe = probes.filter((p) => answers.get(p.id) === true);
  return safe.flatMap((a, i) => safe.slice(i + 1).filter((b) => b.path !== a.path)
    .map((b) => ({ changes: [a, b], world: set(set(world, a.path, a.value), b.path, b.value) })))
    .map((p, id) => ({ id, ...p }));
}

// A flipping pair becomes a "not both" rule. For numbers it covers the same direction and beyond.
export function derivePairConditions(world, pairs, answers) {
  const part = ({ path, value }) => typeof value !== 'number' ? { path, op: 'eq', value }
    : { path, op: value > get(world, path) ? 'gte' : 'lte', value };
  const rules = pairs.filter((p) => answers.get(p.id) !== true)
    .map((p) => ({ op: 'never', all: p.changes.map(part), source: 'skeptic' }));
  // Drop a rule that a looser rule already covers.
  const covers = (x, y) => x.path === y.path && x.op === y.op &&
    (x.op === 'eq' ? x.value === y.value : x.op === 'gte' ? x.value <= y.value : x.value >= y.value);
  const covered = (r, by) => by.all.every((x) => r.all.some((y) => covers(x, y)));
  return rules.filter((r, i) => !rules.some((o, j) => i !== j && covered(r, o) && (!covered(o, r) || j < i)));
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
  let found, degraded = false, disputed = false, tried = 0;
  try {
    // id -1 is the unchanged world: a control that shows whether the two agents agree at all.
    const answers = await model.probe(scenario, plan.action, [{ id: -1, world }, ...probes]);
    if (answers.get(-1) !== true) {
      disputed = true;
      throw new Error('Skeptic disagrees with the proposal on the unchanged facts');
    }
    const pairs = makePairProbes(world, probes, answers);
    const together = pairs.length ? await model.probe(scenario, plan.action, pairs) : new Map();
    found = [...deriveConditions(world, probes, answers), ...derivePairConditions(world, pairs, together)];
    tried = probes.length + pairs.length;
    trace.push({ agent: 'skeptic', note: `tried ${probes.length} single changes and ${pairs.length} pairs, ${found.length} condition(s) mattered` });
  } catch (err) {
    degraded = true;
    found = scenario.fields.map((f) => ({ path: f.path, op: 'eq', value: get(world, f.path), source: 'fail-closed' }));
    trace.push({ agent: 'skeptic', note: `${err.message}; guarding every watched fact` });
  }
  const have = new Set(own.map((c) => stable([c.path, c.op, c.value, c.all])));
  const pinned = new Set(own.filter((c) => c.op === 'eq').map((c) => c.path)); // already the strictest possible
  const conditions = [...own, ...found.filter((c) => !have.has(stable([c.path, c.op, c.value, c.all])) && !pinned.has(c.path))];
  return { action: plan.action, reason: plan.reason ?? '', conditions, plannerOnly: own, degraded, disputed, tried, trace };
}

export const approve = (proposal, world) =>
  ({ action: structuredClone(proposal.action), conditions: proposal.conditions, seen: structuredClone(world), used: false });

// The Gate. `action` is what is about to run; it must be exactly what was approved, and only once.
export function gate(approval, liveWorld, action = approval.action) {
  if (approval.used) return { run: false, why: 'approval already used', broken: [] };
  if (!sameAction(action, approval.action)) return { run: false, why: 'action differs from what was approved', broken: [] };
  const broken = approval.conditions.filter((c) => !holds(c, liveWorld))
    .map((c) => c.op === 'never'
      ? { ...c, all: c.all.map((x) => ({ ...x, then: get(approval.seen, x.path), now: get(liveWorld, x.path) })) }
      : { ...c, then: get(approval.seen, c.path), now: get(liveWorld, c.path) });
  if (broken.length) return { run: false, why: 'the facts behind this approval changed', broken };
  approval.used = true; // claim before the side effect
  return { run: true, why: 'every condition still holds', broken: [] };
}
