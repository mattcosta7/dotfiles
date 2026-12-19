---
name: swarm
description: Use for /swarm, "swarm this", or an explicit request for parallel workers covering distinct slices or racing on identical briefs. Return one consolidated report. Broad scope alone does not request a swarm.
argument-hint: The task, and the slices or race to run
---

# Swarm

Adapted from [pstack swarm](https://github.com/cursor/plugins/blob/main/pstack/skills/swarm/SKILL.md) by Lauren Tan (MIT). See [the license](../../NOTICE-pstack-LICENSE.txt).

Run only when requested. Use **arena** instead when the goal is one best implementation grafted from several attempts.

## Frame

1. State the done predicate and the report the swarm must return.
2. Pick the shape. Partition into slices (coverage), race N workers on identical briefs, or both. For a race, declare the rule before spawning: `first-pass` (earliest PASS wins), `rank-all` (keep the full ranking) or `best-of` (keep only the winner).
3. Write one brief every worker shares: goal, how to verify, and what to report. Resolve refs to full commit SHAs before launch. The workflow accepts distinct, unambiguous IDs of 7 to 64 hexadecimal characters. A measurement brief also names the method: sample count, what one sample is, and order.
4. Give each worker its own writable output when it writes.

## Prefer the workflow

In Copilot CLI with experimental features on, run the `swarm` dynamic workflow:

```json
{ "task": "...", "slices": ["..."], "arms": 2, "rule": "rank-all", "models": ["..."], "shas": ["..."], "method": "...", "writes": false }
```

Only `task` is required. `arms` above 1 requires `rule`. `models` are assigned to arms round robin; omit them to inherit the session model. `agent` picks a custom agent for workers, and `rubric` guides ranking. At most six workers run at once.

`writes: true` gives each worker a worktree under `.factory-worktrees/` and saves changes on a `swarm/<run>-<n>` branch. Report the branch for each saved result. If saving fails, give the recovery path. Never reuse a colliding worktree or force-remove unsaved work.

Require `PASS`, `ISSUES` or `BLOCKED` with evidence. Each finding needs its own title and evidence. Require the requested SHAs and exact method string when specified. Retry an invalid record once, then mark a gap. These checks validate the record, not the truth of the worker's claims. Inspect the evidence before relying on it.

Choose a winner separately from the verdict. Keep findings from every valid arm. Any finding means `ISSUES`. Otherwise any blocked worker, gap, save failure or missing or invalid judge ranking means `INCOMPLETE`. Only a complete, clean run earns `PASS`. Never invent a ranking from submission order.

## By hand

Where workflows aren't available, follow the same rules with the `task` tool. Launch batches of at most six with standalone briefs. Read each terminal result. Record dropouts, apply the same retry rule and aggregate across all arms.

## Report

One in-chat report: a result table (slice, arm, model, status, summary), one line per issue, gaps and dropouts, and the race rule when used.
