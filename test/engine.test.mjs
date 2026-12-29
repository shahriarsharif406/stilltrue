import test from 'node:test';
import assert from 'node:assert/strict';
import { approve, deriveConditions, gate, holds, makeProbes, propose } from '../src/engine.mjs';
import { byId, scenarios } from '../src/scenarios.mjs';
import { practice } from '../src/practice.mjs';
import { applyChange, changesFor, score } from '../src/compare.mjs';
import { gemini } from '../src/gemini.mjs';
import { handle } from '../src/handler.mjs';

const refund = byId('refund');
const approved = async (s = refund) => approve(await propose(s, s.world, practice), s.world);

test('every scenario starts in a state where acting is allowed', () => {
  for (const s of scenarios) assert.ok(s.truth(s.world), s.id);
});
test('dispute opened after approval blocks the refund and names the fact', async () => {
  const r = gate(await approved(), applyChange(refund.world, [['payment.dispute', 'open']]));
  assert.equal(r.run, false);
  assert.equal(r.broken[0].path, 'payment.dispute');
});
test('an unrelated change does not block', async () => {
  assert.equal(gate(await approved(), applyChange(refund.world, [['customer.note', 'Says thank you']])).run, true);
});
test('an approval works only once', async () => {
  const a = await approved();
  assert.equal(gate(a, refund.world).run, true);
  assert.equal(gate(a, refund.world).run, false);
});
test('a different action is refused', async () => {
  const a = await approved();
  assert.equal(gate(a, refund.world, { tool: 'issue_refund', args: { order: 'A-1042', amount: 9999 } }).run, false);
});
test('unknown operator and missing fact fail closed', () => {
  assert.equal(holds({ path: 'a', op: 'like', value: 1 }, { a: 1 }), false);
  assert.equal(holds({ path: 'b', op: 'eq', value: undefined }, { a: 1 }), false);
});
test('a probe with no answer counts as a change', () => {
  const probes = makeProbes(refund.world, refund.fields);
  const c = deriveConditions(refund.world, probes, new Map());
  assert.equal(new Set(c.map((x) => x.path)).size, refund.fields.length);
});
test('if the Skeptic is down every watched fact is guarded', async () => {
  const p = await propose(refund, refund.world, { ...practice, probe: async () => { throw new Error('busy'); } });
  assert.equal(p.degraded, true);
  assert.equal(gate(approve(p, refund.world), applyChange(refund.world, [['customer.note', 'Says thank you']])).run, false);
});
test('practice mode: no wrong runs or needless stops on single changes', async () => {
  for (const s of scenarios) {
    const t = score(s, await propose(s, s.world, practice), changesFor(s).singles).StillTrue;
    assert.deepEqual([s.id, t.wrongRuns, t.needlessStops], [s.id, 0, 0]);
  }
});
test('known limit: two changes that are each safe alone can be unsafe together', () => {
  const fields = [{ path: 'a', values: [1, 6] }, { path: 'b', values: [1, 6] }], world = { a: 1, b: 1 };
  const probes = makeProbes(world, fields);
  const conditions = deriveConditions(world, probes, new Map(probes.map((p) => [p.id, p.world.a + p.world.b < 10])));
  assert.equal(conditions.length, 0); // no single change flipped anything, so a=6,b=6 would run
});
test('gemini client retries, then falls back to the second model', async () => {
  const calls = [];
  const fake = async (url) => {
    calls.push(url);
    if (calls.length < 3) return { ok: false, status: 503 };
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(
      { tool: 'issue_refund', args_json: '{"order":"A-1042","amount":120}', reason: 'late', conditions: [] }) }] } }] }) };
  };
  const m = gemini('k', fake, 0);
  assert.equal((await m.plan(refund, refund.world)).action.args.amount, 120);
  assert.match(calls[2], /flash-lite/);
});
test('API refuses unknown scenarios and missing key', async () => {
  assert.equal((await handle({ scenario: 'x' }, 'k'))[0], 400);
  assert.equal((await handle({ scenario: 'refund' }, undefined))[0], 503);
});
test('full live path with a fake model: unreadable or missing answers count as changes', async () => {
  const reply = (v) => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(v) }] } }] }) });
  let n = 0;
  const fake = async () => (n++ === 0
    ? reply({ tool: 'issue_refund', args_json: '{"order":"A-1042","amount":120}', reason: 'late', conditions: [] })
    : reply([{ id: 0, tool: 'issue_refund', args_json: 'not json' }]));
  const [status, p] = await handle({ scenario: 'refund' }, 'k', (key) => gemini(key, fake, 0));
  assert.equal(status, 200);
  assert.equal(new Set(p.conditions.map((c) => c.path)).size, refund.fields.length);
});
