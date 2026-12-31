# StillTrue

**Your yes expires when the facts change.**

An AI agent asks to do something, a person approves, and the action runs later. Meanwhile the facts may have changed. StillTrue records *why* the yes was valid and checks those reasons again, in plain code, at the moment of action.

## Try it (about 60 seconds)
**Live demo:** https://shahriarsharif406.github.io/stilltrue/ (static host, so it runs in practice mode: rules, not AI)

**Video (1 min, practice mode):** https://youtu.be/eE_UTwFtP68

1. Press **Let the agent ask**, then **Approve**.
2. Change a fact, for example *Bank dispute* to *open*.
3. Press **Run it now** and compare the two cards.
4. Try again changing only *Customer note*: StillTrue lets it run.
5. In *Reorder stock*, set *On hand* to 30 and *On the way* to 20: each is harmless alone, together they block.
6. After approving, press **Stress test** to replay every single change and pair.

## Run locally
    node --test                        # tests, no dependencies
    node server.mjs                    # http://localhost:3000, practice mode
    GEMINI_API_KEY=... node server.mjs # live agents

Without a key the page runs in **practice mode**: a rule-based stand-in that is not an AI. The page says which mode you are in.

## Use it in front of your own tool
```js
import { guard } from './src/guard.mjs';
const g = guard({ readFacts, execute });
const approval = await g.approve({ action, conditions }); // after a person says yes
const verdict = await g.run(approval);                    // fresh facts are checked first
```

## How it works
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Measuring it
`node scripts/bench.mjs --live` scores four approaches (run anyway, stop on any change, Planner's conditions only, StillTrue) against each scenario's written policy, for every single change and every pair of changes. Practice-mode numbers only check the mechanism and say nothing about model quality.

### Measured result

| Approach | Wrong actions run | Needless stops |
|---|---|---|
| Run the approval anyway | 125 / 162 | 0 |
| Stop on any change | 0 | 37 / 162 |
| Planner's conditions only | 6 / 162 | 6 / 162 |
| **StillTrue (Planner + Skeptic + gate)** | **0** | **10 / 162** |

Live run on 31 Dec 2026: 4 hand-written scenarios, 162 single and paired late changes, one run. Every answer came from the fallback model `gemini-3.5-flash-lite`; the primary model returned none. [Run log](https://github.com/shahriarsharif406/stilltrue/actions/runs/52970238971).

## Limits
- The Skeptic changes one and two facts at a time. Three changes that are safe in pairs can be unsafe together.
- A rule for two numbers assumes moving further in the same direction stays unsafe.
- A receipt hash detects edits; it is not a signature.
- Only facts in the snapshot are covered, and only the alternative values listed for them are tried.
- Numeric bounds come from those listed values, so they can be tighter than the real rule.
- A wrong Skeptic answer can loosen or tighten a condition. A person still reads the conditions before approving.
- The demo acts on invented data. A real system must check and act in one transaction.

## Prior work
Stale approvals are a known problem (time-of-check to time-of-use). Binding an approval to an exact action or a state hash already exists. What this project tries is *finding which facts matter* by changing them and seeing whether the decision changes. We do not claim it is the first.

## Disclosure
Built during the Zyrelyx Global AI Hackathon window (December 2026). Code and text written with Claude (Anthropic). Live agents use the Google Gemini API. Fonts: Unbounded and Figtree (OFL). MIT license.
