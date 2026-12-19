# Eval

Use for evaluating a skill, prompt, or instruction change. You own the experiment design: plan, blind, run, synthesize. Scale the design to the change. Skip full evals for mechanical fixes, and use only the controls that can change the merge decision.

Adapted from the pstack eval playbook by Lauren Tan (MIT). See [the license](../../NOTICE-pstack-LICENSE.txt). The with/without method follows the **skill-optimizer** skill. Existing harnesses are in `copilot/evals/` (`copilot/evals/run.sh`, `copilot/evals/react/README.md`).

**Blinding rules.** Candidates must not learn they are in an experiment.

- Keep experiment labels, grading instructions, variant names and hidden checks out of candidate-visible paths and prompts. Preserve ordinary project names and commands such as `test/`, `npm test` and `benchmark.js`. Blind the comparison, not the task.
- The candidate prompt reads like an organic user request. State the goal, not the meta.
- Don't ask the candidate to list which skills, principles, or files it applied. Grade chain-following from code shape and files read, not self-report.
- Use project-shaped directory and slug names a user might pick.
- Don't tell a candidate other candidates exist.
- The judge may know it is judging but sees outputs by sanitized label only, never by model name.
- When comparing two variants, one judge scores both sets in one pass on one scale, blind to which set each output came from. For pairwise judging, swap A/B order across two passes (count order flips as ties) and check whether winners are simply longer.

1. Frame and preregister. Freeze the variants, tasks, grading checks, exclusion rule and promote threshold before running. Pair the variant with an unmodified control arm on identical `(task, model)` cells. Add a negative-control task when the edit could over-trigger or bloat unrelated work. For multi-part edits, ablate (minimal subset or leave-one-out) so dead clauses do not ride along. Write deterministic checks first. Write a 3 to 6 criterion rubric only for subjective dimensions, and hold both back from candidates. Checkable: a written plan with the threshold exists before any run.
2. Set up sanitized environments. Each candidate gets its own working directory with the variant in place and the context an organic task would have, such as a project skeleton. For a skill under test, follow the per-arm `COPILOT_HOME` pattern in `copilot/evals/react/README.md`. Checkable: each directory contains nothing that names the experiment.
3. Author organic prompts, as a user would type them. Pilot the control once to rule out ceiling or floor effects before scaling up. Checkable: the pilot result is recorded.
4. Run N candidates in parallel, at most 6 at once, with `copilot -p ... --output-format json`, the same prompt per `(task, model)` cell, and the configured default models. Run `k >= 2` trials per cell when random variance could flip the verdict. Report the spread or `pass^k`, and call gaps inside noise inconclusive. Checkable: one JSONL transcript per run.
5. Grade deterministically first. Then run one blinded judge, from a different model family than yours where one is configured, over sanitized labels and the subjective rubric only. Skip the judge when the deterministic checks decide the outcome. Checkable: a per-run grade table.
6. Verify manipulation adherence and zero contamination from the transcripts, not self-report. Summarize each JSONL transcript with `copilot/evals/react/telemetry.mjs` (loaded skills, fetches) and read the tool calls themselves. Confirm the treatment loaded the variant and the control never read sibling variants, git history, or other runs. When dropouts or non-adherence occur, report intention-to-treat totals over all assigned runs before any per-protocol slice. Checkable: each run is marked adherent or not, with the transcript line that shows it.
7. Read every candidate output end to end and compare it to the judge's verdict. Disagreement means a biased judge or an ambiguous rubric. When quality is human-read prose or judgment, include blinded baseline-vs-variant pairs so the user can judge directly. Then synthesize. Checkable: each disagreement is explained.

**Reply.** The variant under test, checks and rubric, per-candidate notes, the judge's verdict if run, blinded pairs when prose or judgment matters, your synthesis, and a recommendation to promote, trim or reject the variant.
