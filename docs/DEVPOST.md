# Devpost text (draft)

**Name:** StillTrue
**Tagline:** Your yes expires when the facts change.

## Inspiration
Approve a refund at 10:00. A bank dispute opens at 10:05. The agent runs it at 10:10, with your approval. Most approval buttons check *who* said yes, not whether the reason is still true.

## What it does
A Planner agent proposes an action. A Skeptic agent changes the facts one and two at a time to find which ones the decision really depends on. You approve the action together with those conditions. At run time plain code checks them again: relevant change, it stops and asks again; irrelevant change, it runs.

## How we built it
JavaScript with no dependencies, Gemini structured output, a shared engine for server and browser, and a CSS 3D scene where your approval rests on its reasons.

## Challenges
Stopping on every change is safe but useless. The hard part is telling which changes matter without trusting the model at execution time.

## Accomplishments
[FILL after the live benchmark: real numbers only]

## What we learned
[FILL after the live benchmark]

## What's next
Testing three facts together, suggesting which facts to watch, and an adapter for agent tool calls.

## Built with
javascript, node.js, gemini-api, css3d

## AI and third-party disclosure
Claude (Anthropic) wrote the code and text. Gemini API runs the agents. Fonts Unbounded and Figtree (OFL). Stale approval is a known problem; see README "Prior work".
