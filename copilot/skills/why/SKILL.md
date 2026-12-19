---
name: why
description: Investigate why code or a design decision has its current shape using source history, PRs, issues and relevant operational evidence. Use for design rationale, historical tradeoffs, unexplained thresholds, defensive code or "why did we choose this".
---

# Why

Adapted from [pstack why](https://github.com/cursor/plugins/blob/main/pstack/skills/why/SKILL.md) by Lauren Tan (MIT). See [the license](../../NOTICE-pstack-LICENSE.txt).

Answer from the record, not the code. Current code shows behavior, not the author's intent.

1. Anchor the target: a symbol, file, threshold or decision. State how you read a vague reference, and ask only when another reading would change the search.
2. Trace it with `git blame`, path-scoped `git log --follow`, the introducing patch and each later change. Read the PRs, reviews and linked issues with `gh`, after confirming which repository a PR number belongs to. Search incidents, experiments or docs only when the trail is thin and they can answer a concrete open question.
3. Label every claim. **Established:** a cited record states the rationale, so quote only the passage needed. **Inferred:** evidence supports it, so give the facts and the competing explanations. **Unknown:** the record does not say. Name the sources you checked and the ones you could not reach. A null result is not proof there was no reason.
4. Lead with the strongest supported explanation, then link the evidence, name the gaps, and say whether the reason still applies today. If the user is weighing a change, say what to preserve and what must not come back. Stay read-only.
