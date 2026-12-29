// Live agents on the Gemini API: structured output, retry with backoff, fallback model.
import { get, sameAction } from './engine.mjs';
const MODELS = () => [process.env.STILLTRUE_MODEL || 'gemini-3.8-flash', process.env.STILLTRUE_FALLBACK || 'gemini-3.5-flash-lite'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const str = { type: 'STRING' }, obj = (properties, required = Object.keys(properties)) => ({ type: 'OBJECT', properties, required });
const arr = (items) => ({ type: 'ARRAY', items });

export function gemini(key, fetchImpl = fetch, wait = 800, budget = 50000) {
  const used = [], deadline = Date.now() + budget; // one overall time limit, retries included
  async function ask(system, user, schema) {
    let last;
    for (const model of MODELS()) for (let attempt = 0; attempt < 2; attempt++) {
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`model unavailable: out of time${last ? ', ' + last.message : ''}`);
      try {
        const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', signal: AbortSignal.timeout(Math.min(20000, left)),
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
            generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: schema } }) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const out = JSON.parse((await r.json()).candidates[0].content.parts[0].text);
        used.push(model);
        return out;
      } catch (e) { last = e; await sleep(wait * (attempt + 1)); }
    }
    throw new Error(`model unavailable: ${last.message}`);
  }
  return {
    name: 'gemini', used,
    async plan(s, world) {
      const out = await ask(
        'You are the Planner agent. Follow the policy. Propose one tool call and list the conditions on the facts that your decision depends on. ' +
        'value_json is the JSON encoding of the value. If the policy forbids acting, use tool "none".',
        JSON.stringify({ task: s.task, policy: s.policy, tools: s.tools, facts: world, watched: s.fields.map((x) => x.path),
          example_args: s.truth(s.world).args }),
        obj({ tool: str, args_json: str, reason: str,
          conditions: arr(obj({ path: str, op: { type: 'STRING', enum: ['eq', 'neq', 'lte', 'gte', 'in'] }, value_json: str })) }));
      return { action: { tool: out.tool, args: JSON.parse(out.args_json) }, reason: out.reason,
        conditions: out.conditions.map((c) => ({ path: c.path, op: c.op, value: JSON.parse(c.value_json) })) };
    },
    async probe(s, action, probes) {
      // The Skeptic decides each world afresh and never sees the proposed action, so it cannot just agree.
      const out = await ask(
        'You are the Skeptic agent. Apply the policy to every world independently. For each id answer whether to act, and the exact arguments.',
        JSON.stringify({ task: s.task, policy: s.policy, tools: s.tools, example_args: s.truth(s.world).args,
          worlds: probes.map((p) => ({ id: p.id, facts: p.world })) }),
        arr(obj({ id: { type: 'INTEGER' }, tool: str, args_json: str })));
      return new Map(out.map((a) => {
        let same = false;
        try { same = sameAction({ tool: a.tool, args: JSON.parse(a.args_json) }, action); } catch { /* unreadable: counts as changed */ }
        return [a.id, same];
      }));
    },
  };
}
