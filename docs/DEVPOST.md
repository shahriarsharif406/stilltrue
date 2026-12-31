# Devpost text (draft)

**Name:** StillTrue
**Tagline:** Your yes expires when the facts change.
**Live demo:** https://shahriarsharif406.github.io/stilltrue/ (practice mode until a Gemini key is set on a server host)
**Code:** https://github.com/shahriarsharif406/stilltrue
**Video:** https://youtu.be/eE_UTwFtP68

## Inspiration
Approve a refund at 10:00. A bank dispute opens at 10:05. The agent runs it at 10:10, with your approval. Most approval buttons check *who* said yes, not whether the reason is still true.

## What it does
A Planner agent proposes an action. A Skeptic agent changes the facts one and two at a time to find which ones the decision really depends on. You approve the action together with those conditions. At run time plain code checks them again: relevant change, it stops and asks again; irrelevant change, it runs.

## How we built it
JavaScript with no dependencies, Gemini structured output, a shared engine for server and browser, and a CSS 3D scene where your approval rests on its reasons.

## Challenges
Stopping on every change is safe but useless. The hard part is telling which changes matter without trusting the model at execution time.

## Accomplishments
A working approve-change-run loop: a change that matters voids the approval and says why, and an irrelevant one lets it run. Two changes that are each harmless but unsafe together are caught. The engine has 17 passing tests.
| Approach | Wrong actions run | Needless stops |
|---|---|---|
| Run the approval anyway | 125 / 162 | 0 |
| Stop on any change | 0 | 37 / 162 |
| Planner's conditions only | 6 / 162 | 6 / 162 |
| **StillTrue (Planner + Skeptic + gate)** | **0** | **10 / 162** |

Live run on 31 Dec 2026: 4 hand-written scenarios, 162 single and paired late changes, one run. Every answer came from the fallback model `gemini-3.5-flash-lite`; the primary model returned none. [Run log](https://github.com/shahriarsharif406/stilltrue/actions/runs/52970238971).

## What we learned
Checking one fact at a time is not enough, so the Skeptic also tries pairs, and three together can still slip past. The gate has to fail closed: a missing answer counts as "the decision changed", and each approval can be used only once.
With the real model, the Planner's own conditions still let 6 wrong actions through. The Skeptic's extra checks stopped all 6, but raised needless stops from 6 to 10.

## What's next
Testing three facts together, suggesting which facts to watch, and an adapter for agent tool calls.

## Built with
javascript, node.js, gemini-api, css3d

## AI and third-party disclosure
Claude (Anthropic) wrote the code and text. Gemini API runs the agents. Fonts Unbounded and Figtree (OFL). Stale approval is a known problem; see README "Prior work".
