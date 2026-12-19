---
name: swarm
description: Fan out parallel workers over slices of a task or identical briefs, then return one consolidated report. Use for /swarm, "swarm this", or broad coverage (every route, module or commit), races between models, gauntlets of checks, and repeated measurements across SHAs.
argument-hint: The task, and the slices or race to run
---

# Swarm

Adapted from [pstack swarm](https://github.com/cursor/plugins/blob/main/pstack/skills/swarm/SKILL.md) by Lauren Tan (MIT). See [the license](../../NOTICE-pstack-LICENSE.txt).

Run only when requested. Use **arena** instead when the goal is one best implementation grafted from several attempts.

## Frame

1. State the done predicate and the report the swarm must return.
2. Pick the shape. Partition into slices (coverage), race N workers on identical briefs, or both. For a race, declare the rule before spawning: `first-pass` (earliest PASS wins), `rank-all` (keep the full ranking) or `best-of` (keep only the winner).
3. Write one brief every worker shares: goal, how to verify, and what to report. When workers verify or measure commits, name the exact SHAs. A measurement brief also names the method: sample count, what one sample is, and order.
4. Give each worker its own writable output when it writes.

## Prefer the workflow

In Copilot CLI with experimental features on, run the `swarm` dynamic workflow:

```json
{ "task": "...", "slices": ["..."], "arms": 2, "rule": "rank-all", "models": ["..."], "shas": ["..."], "method": "...", "writes": false }
```

Only `task` is required. `arms` above 1 requires `rule`. `models` are assigned to arms round robin; omit them to inherit the session model. `agent` picks a custom agent for workers, and `rubric` guides ranking. `writes: true` gives each worker its own worktree under `.factory-worktrees/` and leaves its changes on a `swarm/<run>-<n>` branch; the worktrees are removed at the end. At most 6 workers run at once.

The workflow enforces the contract: workers report `PASS`, `ISSUES` or `BLOCKED` with evidence, and `ISSUES` lists every provable issue. A result that does not record the SHAs and method its brief names is respawned once, then recorded as a gap. A gap never counts as a pass. The verdict is `ISSUES` when anything proved a defect, `INCOMPLETE` when a slice has a gap or was blocked, else `PASS`. Present its `report` field, then name each gap.

## By hand

Where workflows aren't available, run the same steps with the `task` tool: launch every worker in one message (background mode, at most 6 at once), with a standalone brief per worker. If a worker drops out, continue with the rest and note it. Read each terminal result, drop one that omits the named SHAs or method, and respawn that worker once. Apply the declared race rule. Don't paste raw worker output.

## Report

One in-chat report: a result table (slice, arm, model, status, summary), one line per issue, gaps and dropouts, and the race rule when used.
