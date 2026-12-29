// Scores four ways of handling a late approval against the written policy.
import { approve, gate, sameAction, set, stable } from './engine.mjs';
export function changesFor(s) { // every single change, plus every pair (pairs are NOT probed by the Skeptic)
  const singles = s.fields.flatMap((f) => f.values.slice(1).map((v) => [[f.path, v]]));
  const pairs = singles.flatMap((a, i) => singles.slice(i + 1).filter((b) => b[0][0] !== a[0][0]).map((b) => [a[0], b[0]]));
  return { singles, pairs };
}
export const applyChange = (world, change) => change.reduce((w, [p, v]) => set(w, p, v), world);
export function score(s, proposal, changes) {
  const names = ['runs anyway', 'stop on any change', 'planner conditions only', 'StillTrue'];
  const tally = Object.fromEntries(names.map((n) => [n, { wrongRuns: 0, needlessStops: 0, total: changes.length }]));
  for (const change of changes) {
    const now = applyChange(s.world, change), ok = sameAction(s.truth(now), proposal.action);
    const ran = {
      'runs anyway': true,
      'stop on any change': stable(now) === stable(s.world),
      'planner conditions only': gate(approve({ ...proposal, conditions: proposal.plannerOnly }, s.world), now).run,
      StillTrue: gate(approve(proposal, s.world), now).run,
    };
    for (const n of names) { if (ran[n] && !ok) tally[n].wrongRuns++; if (!ran[n] && ok) tally[n].needlessStops++; }
  }
  return tally;
}
