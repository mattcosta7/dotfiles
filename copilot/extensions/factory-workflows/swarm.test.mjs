import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { swarm } from "./swarm.mjs";

const pass = { status: "PASS", summary: "ok", evidence: "node check: ok", issues: [], shas: [], method: "" };
const defect = { ...pass, status: "ISSUES", issues: [{ title: "wrong sum", evidence: "add(1,2) returned 4" }] };

function run(args, agent) {
    return swarm.run({
        args: { task: "check arithmetic", ...args },
        runId: "fixture",
        phase() {},
        log() {},
        pipeline: (items, step) => Promise.all(items.map((item) => step(null, item))),
        agent,
    });
}

test("the fastest passing arm wins without erasing another arm's finding", async () => {
    const r = await run({ arms: 2, rule: "first-pass" }, (_, { label }) => label === "worker:0" ? pass : defect);
    assert.equal(r.slices[0].chosen.arm, 0);
    assert.equal(r.verdict, "ISSUES");
    assert.equal(r.slices[0].status, "ISSUES");
    assert.match(r.report, /wrong sum.*returned 4/);
});

test("multiline command output stays inside one issue bullet", async () => {
    const r = await run({}, () => ({ ...defect, issues: [{ title: "bad sum", evidence: "node sum\r\n4\n- expected 3" }] }));
    assert.equal(r.report.split("Issues:\n")[1], "- (whole task) (arm 0): bad sum: node sum 4 - expected 3");
});

test("a missing, partial or duplicate judge response cannot select a winner", async () => {
    const a = { label: "Result A", reason: "a" };
    for (const judge of [null, { ranking: [a] }, { ranking: [a, a] }]) {
        const r = await run({ arms: 2, rule: "rank-all" }, (_, { label }) => label.startsWith("rank:") ? judge : pass);
        assert.equal(r.verdict, "INCOMPLETE");
        assert.equal(r.slices[0].chosen, null);
        assert.equal(r.slices[0].ranking, null);
        assert.match(r.report, /ranking/);
    }
});

test("invalid commit identifiers fail before workers start", async () => {
    for (const sha of ["HEAD", "abc123", " "]) {
        await assert.rejects(run({ shas: [sha] }, () => assert.fail("worker started")), /args.shas/);
    }
});

test("an invalid worker gets one retry, then remains a gap alongside a passing arm", async () => {
    let attempts = 0;
    const r = await run({ arms: 2, rule: "first-pass", method: "10 runs" }, (_, { label }) => {
        if (label === "worker:0") return { ...pass, method: "10 runs" };
        attempts++;
        return { ...pass, method: "one run" };
    });
    assert.equal(attempts, 2);
    assert.equal(r.verdict, "INCOMPLETE");
    assert.match(r.report, /arm 1: .*method/);
});

function fixture(t) {
    const repo = mkdtempSync(join(tmpdir(), "swarm-"));
    t.after(() => rmSync(repo, { recursive: true, force: true }));
    const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
    git("init", "-q", "-b", "main");
    git("config", "commit.gpgSign", "false");
    git("config", "core.hooksPath", join(repo, ".git/hooks"));
    writeFileSync(join(repo, "input.txt"), "base");
    git("add", "input.txt");
    git("-c", "user.name=fixture", "-c", "user.email=fixture@localhost", "commit", "--no-gpg-sign", "-qm", "base");
    const wt = join(repo, ".factory-worktrees/swarm-fixture-0");
    return { repo, git, wt, file: join(wt, "sum.txt") };
}

test("a failed commit preserves the worker's file and reports its location", async (t) => {
    const { repo, wt, file } = fixture(t);
    writeFileSync(join(repo, ".git/hooks/prepare-commit-msg"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    const result = await run({ writes: true, repo }, () => {
        writeFileSync(file, "uncommitted");
        return pass;
    });
    assert.equal(result.verdict, "INCOMPLETE");
    assert.ok(result.report.includes(wt));
    assert.equal(readFileSync(file, "utf8"), "uncommitted");
});

test("a colliding worktree is neither used nor cleaned up", async (t) => {
    const { repo, git, wt, file } = fixture(t);
    git("worktree", "add", "-q", "-b", "existing", wt);
    writeFileSync(file, "keep");
    await assert.rejects(run({ writes: true, repo }, () => assert.fail("worker started")), /could not create worktree/);
    assert.equal(readFileSync(file, "utf8"), "keep");
    assert.equal(git("branch", "--list", "swarm/*"), "");
});

test("a required filter failing mid-checkout leaves no partial worktree or branch", async (t) => {
    const { repo, git, wt } = fixture(t);
    writeFileSync(join(repo, ".gitattributes"), "input.txt filter=strict\n");
    git("add", ".gitattributes");
    git("-c", "user.name=fixture", "-c", "user.email=fixture@localhost", "commit", "-qm", "require filter");
    git("config", "filter.strict.smudge", "false");
    git("config", "filter.strict.required", "true");
    await assert.rejects(run({ writes: true, repo }, () => assert.fail("worker started")), /filter/);
    assert.equal(git("branch", "--list", "swarm/*"), "");
    assert.equal(existsSync(wt), false);
    assert.equal(git("worktree", "list", "--porcelain").match(/^worktree /gm).length, 1);
});

test("a rejected post-checkout hook leaves neither the worker branch nor its checkout", async (t) => {
    const { repo, git, wt } = fixture(t);
    writeFileSync(join(repo, ".git/hooks/post-checkout"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    await assert.rejects(run({ writes: true, repo }, () => assert.fail("worker started")), /could not check out branch/);
    assert.equal(git("branch", "--list", "swarm/*"), "");
    assert.equal(existsSync(wt), false);
    assert.equal(git("worktree", "list", "--porcelain").match(/^worktree /gm).length, 1);
});

test("a rejected checkout hook's unsaved output is preserved", async (t) => {
    const { repo, git, file } = fixture(t);
    writeFileSync(join(repo, ".git/hooks/post-checkout"), "#!/bin/sh\necho keep > sum.txt\nexit 1\n", { mode: 0o755 });
    await assert.rejects(run({ writes: true, repo }, () => assert.fail("worker started")), /could not check out branch/);
    assert.equal(readFileSync(file, "utf8"), "keep\n");
    assert.equal(git("worktree", "list", "--porcelain").match(/^worktree /gm).length, 2);
});

for (const collision of ["branch", "directory"]) {
    test(`second-worker ${collision} collision rolls back only owned resources`, async (t) => {
        const { repo, git, wt } = fixture(t);
        const other = join(repo, ".factory-worktrees/swarm-fixture-1");
        if (collision === "branch") git("branch", "swarm/fixture-1");
        else {
            mkdirSync(other, { recursive: true });
            writeFileSync(join(other, "mine"), "keep");
        }
        const before = git("show-ref", "--heads");
        await assert.rejects(run({ writes: true, repo, slices: ["a", "b"] }, () => assert.fail("worker started")), /could not create/);
        assert.equal(git("show-ref", "--heads"), before);
        assert.equal(existsSync(wt), false);
        if (collision === "directory") assert.equal(readFileSync(join(other, "mine"), "utf8"), "keep");
        else assert.equal(existsSync(other), false);
    });
}

test("a worker detaching HEAD keeps its draft and recovery path", async (t) => {
    const { repo, git, wt, file } = fixture(t);
    const result = await run({ writes: true, repo }, () => {
        assert.equal(readFileSync(join(wt, "input.txt"), "utf8"), "base");
        git("-C", wt, "switch", "-q", "--detach");
        writeFileSync(file, "draft");
        return pass;
    });
    assert.equal(result.verdict, "INCOMPLETE");
    assert.ok(result.report.includes(wt));
    assert.equal(readFileSync(file, "utf8"), "draft");
});

test("cleanup keeps committed output but removes clean worktrees and empty branches", async (t) => {
    const { repo, git, wt, file } = fixture(t);
    const result = await run({ writes: true, repo, slices: ["sum", "difference"] }, (_, { label }) => {
        if (label === "worker:0") writeFileSync(file, "3");
        return pass;
    });
    assert.equal(result.verdict, "PASS");
    const branch = result.rows[0].branch;
    assert.equal(git("show", `${branch}:sum.txt`), "3");
    assert.equal(git("branch", "--list", "swarm/*", "--format=%(refname:short)"), branch);
    assert.equal(existsSync(wt), false);
    assert.equal(git("worktree", "list", "--porcelain").match(/^worktree /gm).length, 1);
    assert.ok(result.report.includes(branch));
});

test("a worker that already committed its output still gets a recovery branch", async (t) => {
    const { repo, git, wt, file } = fixture(t);
    const result = await run({ writes: true, repo }, () => {
        writeFileSync(file, "3");
        git("-C", wt, "add", "sum.txt");
        git("-C", wt, "-c", "user.name=fixture", "-c", "user.email=fixture@localhost", "commit", "-qm", "saved");
        return pass;
    });
    const branch = "swarm/fixture-0";
    assert.equal(result.rows[0].branch, branch);
    assert.equal(result.slices[0].chosen.branch, branch);
    assert.ok(result.report.includes(branch));
    assert.equal(git("show", `${branch}:sum.txt`), "3");
});
