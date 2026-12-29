# StillTrue

**Your yes expires when the facts change.**

An AI agent asks to do something, a person approves, and the action runs later. Meanwhile the facts may have changed. StillTrue records *why* the yes was valid and checks those reasons again, in plain code, at the moment of action.

## Try it (about 60 seconds)
1. Press **Let the agent ask**, then **Approve**.
2. Change a fact, for example *Bank dispute* to *open*.
3. Press **Run it now** and compare the two cards.
4. Try again changing only *Customer note*: StillTrue lets it run.

## Run locally
    node --test                        # tests, no dependencies
    node server.mjs                    # http://localhost:3000, practice mode
    GEMINI_API_KEY=... node server.mjs # live agents

Without a key the page runs in **practice mode**: a rule-based stand-in that is not an AI. The page says which mode you are in.

## How it works
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Measuring it
`node scripts/bench.mjs --live` scores four approaches (run anyway, stop on any change, Planner's conditions only, StillTrue) against each scenario's written policy, for every single change and every pair of changes. Practice-mode numbers only check the mechanism and say nothing about model quality.

## Limits
- The Skeptic changes one fact at a time. Two changes that are each safe alone can be unsafe together.
- Only facts in the snapshot are covered, and only the alternative values listed for them are tried.
- Numeric bounds come from those listed values, so they can be tighter than the real rule.
- A wrong Skeptic answer can loosen or tighten a condition. A person still reads the conditions before approving.
- The demo acts on invented data. A real system must check and act in one transaction.

## Prior work
Stale approvals are a known problem (time-of-check to time-of-use). Binding an approval to an exact action or a state hash already exists. What this project tries is *finding which facts matter* by changing them and seeing whether the decision changes. We do not claim it is the first.

## Disclosure
Built during the Zyrelyx Global AI Hackathon window (December 2026). Code and text written with Claude (Anthropic). Live agents use the Google Gemini API. Fonts: Unbounded and Figtree (OFL). MIT license.
