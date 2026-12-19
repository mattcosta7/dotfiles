import { defineWorkflow } from "@github/copilot-sdk/extension";
import { MODELS, WORKTREE_ADD_TIMEOUT, bool, commitAll, int, obj, oneOf, repoRoot, sh, str, strList, worktreeDir } from "./lib.mjs";
import { RULES, missingRecord, select, verdict } from "./swarm-rules.mjs";

const RESULT_SCHEMA = obj({
    status: oneOf("PASS", "ISSUES", "BLOCKED"),
    summary: str,
    evidence: str,
    issues: { type: "array", items: obj({ title: str, evidence: str }) },
    shas: strList,
    method: str,
});
const RANK_SCHEMA = obj({ ranking: { type: "array", items: obj({ label: str, reason: str }) } });

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const swarm = defineWorkflow({
    meta: {
        name: "swarm",
        description:
            "Fan out parallel workers on slices of a task (coverage), identical briefs (race), or both, then return one report. " +
            "Workers report PASS, ISSUES or BLOCKED with evidence; a result that doesn't record the commits and method its brief names is respawned once, then counted as a gap, and a gap never passes. " +
            "args: { task: string, slices?: string[], arms?: integer, rule?: 'first-pass'|'rank-all'|'best-of', models?: string[], shas?: string[], method?: string, rubric?: string[], agent?: string, writes?: boolean, repo?: string } " +
            "where task is the shared brief (goal, how to verify, what to report), slices partition the work, arms > 1 races that many workers per slice and requires rule, " +
            "models are assigned to arms round-robin (omit to inherit), and writes gives each worker its own worktree and branch.",
        phases: [{ title: "Frame" }, { title: "Fan out" }, { title: "Aggregate" }, { title: "Report" }],
        limits: { maxConcurrentSubagents: 6 },
        argsSchema: {
            type: "object",
            required: ["task"],
            properties: {
                task: str,
                slices: strList,
                arms: int,
                rule: oneOf(...RULES),
                models: strList,
                shas: strList,
                method: str,
                rubric: strList,
                agent: str,
                writes: bool,
                repo: str,
            },
        },
    },
    run: async (ctx) => {
        const { task } = ctx.args;
        if (!task?.trim()) throw new Error("args.task must be a non-empty string");
        const slices = (ctx.args.slices ?? []).filter((s) => s.trim());
        const arms = Number.isInteger(ctx.args.arms) && ctx.args.arms > 0 ? ctx.args.arms : 1;
        const rule = ctx.args.rule;
        if (arms > 1 && !RULES.includes(rule)) throw new Error(`args.rule must be one of ${RULES.join(", ")} when arms > 1; declare it before spawning`);
        const models = ctx.args.models ?? [];
        const shas = (ctx.args.shas ?? []).filter((s) => s.trim());
        const method = ctx.args.method?.trim() ?? "";
        const writes = ctx.args.writes === true;
        const root = writes ? await repoRoot(ctx.args.repo || process.cwd()) : null;
        const slug = ctx.runId.replace(/[^a-z0-9]/gi, "").slice(0, 8).toLowerCase();

        ctx.phase("Frame");
        const units = [];
        for (const slice of slices.length ? slices : [null]) {
            for (let arm = 0; arm < arms; arm++) {
                const index = units.length;
                units.push({ index, slice, arm, model: models.length ? models[arm % models.length] : null });
            }
        }
        ctx.log(`${units.length} worker(s): ${slices.length || 1} slice(s) x ${arms} arm(s)${arms > 1 ? `, rule ${rule}` : ""}`);

        const worktrees = [];
        try {
            return await fanOut();
        } finally {
            for (const wt of worktrees) await sh("git", ["worktree", "remove", "--force", wt], root);
        }

        async function fanOut() {
            const base = writes ? (await sh("git", ["rev-parse", "HEAD"], root)).out.trim() : null;
            if (writes) {
                for (const u of units) {
                    u.wt = await worktreeDir(root, `swarm-${slug}-${u.index}`);
                    u.branch = `swarm/${slug}-${u.index}`;
                    const add = await sh("git", ["worktree", "add", "-b", u.branch, u.wt, base], root, WORKTREE_ADD_TIMEOUT);
                    if (add.code !== 0 && !/already exists/.test(add.out)) throw new Error(`could not create worktree ${u.wt}: ${add.out}`);
                    worktrees.push(u.wt);
                }
            }

            ctx.phase("Fan out");
            let finished = 0;
            const brief = (u, retry) =>
                [
                    task,
                    u.slice ? `Your slice: ${u.slice}\nCover this slice only.` : "",
                    shas.length ? `Work against exactly these commits: ${shas.join(", ")}. Put each SHA you actually used in shas.` : "",
                    method ? `Method: ${method}\nPut the method you actually followed in method.` : "",
                    writes
                        ? `Work only inside ${u.wt}; it is your own copy of the repository. Do not commit, push or create branches.`
                        : `Do not modify tracked files. Put scratch files under ./.scratch/swarm-${slug}-${u.index}/ and nowhere else.`,
                    "Report status PASS, ISSUES or BLOCKED, with the commands you ran and their output as evidence. If you can prove a defect, report ISSUES and list every issue you can prove, not only the first. Use BLOCKED only when you could not do the work, and say what stopped you.",
                    retry ? `A previous attempt at this brief was rejected: ${retry}. Fix that in this attempt.` : "",
                ]
                    .filter(Boolean)
                    .join("\n\n");
            const call = (u, retry) =>
                ctx.agent(brief(u, retry), {
                    ...(ctx.args.agent ? { agent: ctx.args.agent } : {}),
                    ...(u.model ? { model: u.model } : {}),
                    label: `worker:${u.index}${retry ? ":retry" : ""}`,
                    schema: RESULT_SCHEMA,
                });

            const settled = await ctx.pipeline(
                units,
                async (_, u) => {
                    let result = await call(u, "");
                    let why = missingRecord(result, { shas, method });
                    let respawned = false;
                    if (why) {
                        ctx.log(`worker ${u.index}: ${why}; respawning once`);
                        respawned = true;
                        result = await call(u, why);
                        why = missingRecord(result, { shas, method });
                    }
                    if (writes && u.wt) u.changed = await commitAll(u.wt, `swarm worker ${u.index}${u.model ? ` (${u.model})` : ""}`);
                    return { ...u, result, gap: why, respawned, order: finished++ };
                }
            );
            const done = settled.map((s, i) => s ?? { ...units[i], result: null, gap: "worker failed", respawned: false, order: Infinity });

            ctx.phase("Aggregate");
            const rubric = (ctx.args.rubric ?? []).filter((r) => r.trim());
            const ranking = async (group) => {
                const labelled = group.map((u, i) => ({ u, label: `Result ${LETTERS[i] ?? i}` }));
                const r = await ctx.agent(
                    `Rank these results for the same brief, best first. Judge from the evidence each one shows, not from how confident it sounds. Prefer results whose claims are backed by commands and output.\n\nBrief:\n${task}${group[0].slice ? `\n\nSlice: ${group[0].slice}` : ""}${rubric.length ? `\n\nCriteria:\n${rubric.map((c, i) => `${i + 1}. ${c}`).join("\n")}` : ""}\n\n${labelled
                        .map(({ u, label }) => `${label}${u.branch ? ` (changes on branch ${u.branch}; read with git -C ${root} diff ${base}..${u.branch})` : ""}\nStatus: ${u.result.status}\nSummary: ${u.result.summary}\nEvidence: ${u.result.evidence}\nIssues:\n${u.result.issues.map((x) => `- ${x.title}: ${x.evidence}`).join("\n") || "none"}`)
                        .join("\n\n")}\n\nReturn every label exactly once in ranking.`,
                    { agent: "Reviewer", model: MODELS.verifier, label: `rank:${group[0].index}`, schema: RANK_SCHEMA }
                );
                const order = (r?.ranking ?? []).map((x) => labelled.find((l) => l.label === x.label)?.u).filter(Boolean);
                return [...new Set([...order, ...group])];
            };
            const selected = await select(done, { arms, rule }, ranking);

            ctx.phase("Report");
            if (writes) {
                for (const u of done) if (!u.changed) await sh("git", ["branch", "-D", u.branch], root);
            }
            const sliceName = (s) => s ?? "(whole task)";
            const rows = done.map((u) => ({
                slice: sliceName(u.slice),
                arm: u.arm,
                model: u.model ?? "inherited",
                status: u.gap ? "GAP" : u.result.status,
                summary: u.gap ? u.gap : u.result.summary,
                respawned: u.respawned,
                ...(writes && u.changed ? { branch: u.branch } : {}),
            }));
            const issues = selected.flatMap((s) => (s.chosen?.result.issues ?? []).map((x) => `${sliceName(s.slice)}: ${x.title}`));
            const gaps = selected.filter((s) => s.gap).map((s) => `${sliceName(s.slice)}: ${s.gap}`);
            const overall = verdict(selected);
            const cell = (v) => String(v).replace(/\|/g, "&#124;").replace(/\n/g, " ");
            const report = [
                `**Swarm verdict: ${overall}**${arms > 1 ? ` (rule: ${rule})` : ""}`,
                "",
                "| Slice | Arm | Model | Status | Summary |",
                "|---|---|---|---|---|",
                ...rows.map((r) => `| ${cell(r.slice)} | ${r.arm} | ${cell(r.model)} | ${r.status}${r.respawned ? " (respawned)" : ""} | ${cell(r.summary)} |`),
                ...(issues.length ? ["", "Issues:", ...issues.map((i) => `- ${i}`)] : []),
                ...(gaps.length ? ["", "Gaps (not passes):", ...gaps.map((g) => `- ${g}`)] : []),
            ].join("\n");

            return {
                verdict: overall,
                rule: arms > 1 ? rule : null,
                report,
                slices: selected.map((s) => ({
                    slice: sliceName(s.slice),
                    status: s.gap ? "GAP" : s.chosen ? s.chosen.result.status : "NO-PASS",
                    chosen: s.chosen ? { arm: s.chosen.arm, model: s.chosen.model ?? "inherited", ...(s.chosen.changed ? { branch: s.chosen.branch } : {}) } : null,
                    ranking: s.ranked?.map((u) => ({ arm: u.arm, model: u.model ?? "inherited", status: u.result.status })) ?? null,
                    result: s.chosen?.result ?? null,
                    gap: s.gap ?? s.note ?? null,
                })),
                rows,
                issues,
                gaps,
            };
        }
    },
});
