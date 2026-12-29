// Practice mode: a rule-based stand-in, NOT an AI. It reads the policy written as code, so its probe
// answers are right by construction. It shows how the mechanism works, not how good a model is.
import { sameAction } from './engine.mjs';
const obvious = { // the conditions a hurried planner would name
  refund: [{ path: 'order.refunded', op: 'eq', value: 0 }],
  invite: [{ path: 'meeting.status', op: 'eq', value: 'scheduled' }],
  server: [{ path: 'server.cpu', op: 'lte', value: 4 }],
  stock: [{ path: 'stock.onHand', op: 'lte', value: 30 }],
};
export const practice = {
  name: 'practice (no AI)',
  async plan(s, world) { return { action: s.truth(world), reason: s.policy, conditions: obvious[s.id] }; },
  async probe(s, action, probes) { return new Map(probes.map((p) => [p.id, sameAction(s.truth(p.world), action)])); },
};
