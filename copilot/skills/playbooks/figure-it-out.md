# Figure it out

Use only when no narrower playbook fits. For a small reversible task, state the goal, make the smallest change and check it directly. No separate plan, agents or decision log.

Adapted from [pstack figure-it-out](https://github.com/cursor/plugins/blob/main/pstack/skills/figure-it-out/SKILL.md) by Lauren Tan (MIT). See [the license](../../NOTICE-pstack-LICENSE.txt).

1. Inspect the code. Write down what success looks like, how to disprove it, the scope and the biggest unknown. Capture the current behavior before changing it.
2. Design a short sequence of independently verifiable changes. Start with the riskiest assumption. Give each step a concrete check and a stopping condition. Share the plan before a long run.
3. Settle empirical choices with the smallest experiment. Ask about irreversible actions or product decisions an experiment cannot settle. Use `arena` only when competing designs justify it and the user requested that scale.
4. Work directly unless independent tasks warrant parallel work. Give each writer an isolated worktree and a clear scope. Run at most six workers at once.
5. Compare each result with the baseline on the real artifact. Record the evidence for keeping or dropping a change. Treat inconclusive results as unverified. Use `show-me-your-work` only when requested.
6. Check the whole result against the original goal. Report the evidence, tradeoffs and remaining gaps.
