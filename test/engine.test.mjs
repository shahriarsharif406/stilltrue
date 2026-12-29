import test from 'node:test';
import assert from 'node:assert/strict';
import { approve, deriveConditions, derivePairConditions, gate, holds, makePairProbes, makeProbes, propose } from '../src/engine.mjs';
import { byId, scenarios } from '../src/scenarios.mjs';
import { practice } from '../src/practice.mjs';
import { applyChange, changesFor, score } from '../src/compare.mjs';
import { gemini } from '../src/gemini.mjs';
import { handle } from '../src/handler.mjs';
import { intact, receipt } from '../src/receipt.mjs';
import { guard } from '../src/guard.mjs';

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
test('two changes that are each safe alone are caught together', async () => {
  const s = byId('stock');
  assert.equal(gate(await approved(s), applyChange(s.world, [['stock.onHand', 30]])).run, true);
  assert.equal(gate(await approved(s), applyChange(s.world, [['stock.incoming', 20]])).run, true);
  const r = gate(await approved(s), applyChange(s.world, [['stock.onHand', 30], ['stock.incoming', 20]]));
  assert.equal(r.run, false);
  assert.equal(r.broken[0].op, 'never');
});
test('known limit: three changes together are not probed', async () => {
  const fields = ['a', 'b', 'c'].map((path) => ({ path, values: [1, 3] })), world = { a: 1, b: 1, c: 1 };
  const probes = makeProbes(world, fields), ok = (w) => w.a + w.b + w.c < 9;
  const answers = new Map(probes.map((p) => [p.id, ok(p.world)]));
  const pairs = makePairProbes(world, probes, answers);
  assert.equal(derivePairConditions(world, pairs, new Map(pairs.map((p) => [p.id, ok(p.world)]))).length, 0);
});
test('disagreement on unchanged facts is reported and everything is guarded', async () => {
  const p = await propose(refund, refund.world, { ...practice, probe: async () => new Map() });
  assert.equal(p.disputed, true);
  assert.equal(p.degraded, true);
});
test('a receipt detects edits', async () => {
  const a = await approved(), r = await receipt(a, gate(a, refund.world), 'test');
  assert.equal(await intact(r), true);
  assert.equal(await intact({ ...r, ran: false }), false);
});
test('guard runs a real tool only while the approval holds', async () => {
  let facts = structuredClone(refund.world), calls = 0;
  const g = guard({ readFacts: async () => facts, execute: async () => ++calls });
  const first = await g.approve(await propose(refund, facts, practice)), second = await g.approve(await propose(refund, facts, practice));
  assert.equal((await g.run(first)).run, true);
  facts = applyChange(facts, [['payment.dispute', 'open']]);
  assert.equal((await g.run(second)).run, false);
  assert.equal(calls, 1);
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
    : reply([{ id: -1, tool: 'issue_refund', args_json: '{"order":"A-1042","amount":120}' }, { id: 0, tool: 'issue_refund', args_json: 'not json' }]));
  const [status, p] = await handle({ scenario: 'refund' }, 'k', (key) => gemini(key, fake, 0));
  assert.equal(status, 200);
  assert.equal(new Set(p.conditions.map((c) => c.path)).size, refund.fields.length);
});
