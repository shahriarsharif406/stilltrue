# Architecture

```mermaid
flowchart LR
  W[(Facts)] --> P[Planner agent]
  P -->|action + conditions| S[Skeptic agent]
  W -->|one changed fact per world| S
  S -->|which changes flip the decision| M[Merge conditions]
  M --> H{{Human approves}}
  H --> G[Gate: plain code]
  W2[(Facts now)] --> G
  G -->|all hold, same action, unused| X[Run once]
  G -->|something broke| P
```

| Part | File | Model call? |
|---|---|---|
| Planner: proposes one action and names what it depends on | src/gemini.mjs | yes |
| Skeptic: decides each changed world without seeing the proposal | src/gemini.mjs | yes, one call for single changes, one for pairs |
| Control: the unchanged world must match the proposal, or the person is warned | src/engine.mjs | no |
| Receipt and `guard()` wrapper | src/receipt.mjs, src/guard.mjs | no |
| Condition derivation and merge | src/engine.mjs | no |
| Gate | src/engine.mjs | no |

**Fail closed.** If the Skeptic cannot answer, every watched fact is guarded. A missing or unreadable answer counts as "the decision changed". Unknown operators and missing facts block. An approval is single-use and bound to the exact action.

**Reliability.** Structured output, 20 s timeout, retry with backoff, fallback model (`STILLTRUE_MODEL`, `STILLTRUE_FALLBACK`), results cached for 10 minutes. The public endpoint accepts only the built-in scenarios and listed values.
