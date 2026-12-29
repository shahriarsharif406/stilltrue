// Put StillTrue in front of any tool of your own.
import { approve, gate } from './engine.mjs';
export function guard({ readFacts, execute }) {
  return {
    // proposal: { action, conditions } from propose(), or written by hand
    async approve(proposal) { return approve(proposal, await readFacts()); },
    async run(approval) {
      const verdict = gate(approval, await readFacts()); // fresh facts, at the last moment
      if (!verdict.run) return verdict;
      return { ...verdict, result: await execute(approval.action) };
    },
  };
}
