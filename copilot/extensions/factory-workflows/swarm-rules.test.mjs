import { test } from "node:test";
import assert from "node:assert/strict";
import { missingRecord, select, verdict } from "./swarm-rules.mjs";

const ok = (status = "PASS", extra = {}) => ({ status, summary: "checked", evidence: "node --test: 1 pass", issues: [], shas: [], method: "", ...extra });

test("a result must record every commit it was given, by prefix either way", () => {
    const shas = ["abc1234def", "9999999aaa"];
    assert.equal(missingRecord(ok("PASS", { shas: ["abc1234", "9999999aaaffff"] }), { shas }), null);
    assert.match(missingRecord(ok("PASS", { shas: ["abc1234"] }), { shas }), /9999999aaa/);
    assert.match(missingRecord(ok("PASS", { shas: ["abc"] }), { shas: ["abc1234"] }), /abc1234/);
    assert.match(missingRecord(ok("PASS", { shas: ["abc1234"] }), { shas: ["abc1234a", "abc1234b"] }), /abc1234a/);
});

test("a worker must supply evidence and record the requested method, not a different one", () => {
    assert.match(missingRecord(ok("PASS", { evidence: " " })), /evidence/);
    assert.match(missingRecord(ok(), { method: "10 runs" }), /method/);
    assert.match(missingRecord(ok("PASS", { method: "did not run" }), { method: "10 runs" }), /method/);
    assert.equal(missingRecord(ok("PASS", { method: "10 runs" }), { method: "10 runs" }), null);
});

test("ISSUES without any listed issue is not a usable result", () => {
    assert.match(missingRecord(ok("ISSUES")), /without listing/);
    assert.match(missingRecord(ok("ISSUES", { issues: [{ title: "bad", evidence: " " }] })), /evidence/);
    assert.match(missingRecord(ok("PASS", { issues: [{ title: "bad", evidence: "proof" }] })), /ISSUES/);
    assert.equal(missingRecord(ok("ISSUES", { issues: [{ title: "t", evidence: "e" }] })), null);
    assert.equal(missingRecord(null), "no result");
});

test("coverage: a slice with only gaps is a gap, and a gap never passes", async () => {
    const units = [
        { slice: "a", arm: 0, result: ok(), gap: null, order: 0 },
        { slice: "b", arm: 0, result: null, gap: "no result", order: 1 },
    ];
    const s = await select(units, { arms: 1 }, async () => assert.fail("no ranking in coverage"));
    assert.equal(s[0].chosen.slice, "a");
    assert.match(s[1].gap, /no result/);
    assert.equal(verdict(s), "INCOMPLETE");
});

test("first-pass picks the earliest finishing PASS, but blocked workers prove no defect", async () => {
    const units = [
        { slice: null, arm: 0, result: ok(), gap: null, order: 2 },
        { slice: null, arm: 1, result: ok(), gap: null, order: 1 },
        { slice: null, arm: 2, result: ok("BLOCKED"), gap: null, order: 0 },
    ];
    const [s] = await select(units, { arms: 3, rule: "first-pass" }, async () => assert.fail());
    assert.equal(s.chosen.arm, 1);

    const none = await select(units.map((u) => ({ ...u, result: ok("BLOCKED") })), { arms: 3, rule: "first-pass" }, async () => assert.fail());
    assert.equal(none[0].chosen, null);
    assert.equal(verdict(none), "INCOMPLETE");
});

test("rank-all keeps the full ranking; best-of keeps only the winner; gaps are not ranked", async () => {
    const units = [
        { slice: "x", arm: 0, result: ok(), gap: null, order: 0 },
        { slice: "x", arm: 1, result: ok(), gap: null, order: 1 },
        { slice: "x", arm: 2, result: null, gap: "worker failed", order: 2 },
    ];
    const reverse = async (group) => {
        assert.equal(group.length, 2);
        return [...group].reverse();
    };
    const [all] = await select(units, { arms: 3, rule: "rank-all" }, reverse);
    assert.deepEqual(all.ranked.map((u) => u.arm), [1, 0]);
    const [best] = await select(units, { arms: 3, rule: "best-of" }, reverse);
    assert.equal(best.chosen.arm, 1);
    assert.equal(best.ranked, null);
});

test("verdict: ISSUES outranks gaps, PASS needs every slice to pass", () => {
    const pass = { status: "PASS" };
    assert.equal(verdict([pass, pass]), "PASS");
    assert.equal(verdict([pass, { status: "INCOMPLETE" }]), "INCOMPLETE");
    assert.equal(verdict([{ status: "INCOMPLETE" }, { status: "ISSUES" }]), "ISSUES");
});
