export const RULES = ["first-pass", "rank-all", "best-of"];
export const isSha = (s) => /^[0-9a-f]{7,64}$/i.test(s);

const shaMatches = (want, got) => {
    const a = want.trim().toLowerCase();
    const b = got.trim().toLowerCase();
    return isSha(a) && isSha(b) && (a.startsWith(b) || b.startsWith(a));
};

/** Why a worker result can't be counted, or null when it records everything its brief asked for. */
export function missingRecord(result, { shas = [], method = "" } = {}) {
    if (!result) return "no result";
    if (!result.evidence?.trim()) return "missing evidence";
    const recorded = (result.shas ?? []).filter((got) => shas.filter((want) => shaMatches(want, got)).length === 1);
    const missing = shas.filter((want) => !recorded.some((got) => shaMatches(want, got)));
    if (missing.length) return `did not record the commits it was given: ${missing.join(", ")}`;
    if (method.trim() && result.method?.trim() !== method.trim()) return "did not record the requested method exactly";
    if (result.status === "ISSUES" && !(result.issues ?? []).length) return "reported ISSUES without listing any";
    if (result.issues?.length && result.status !== "ISSUES") return "listed findings without reporting ISSUES";
    if (result.issues?.some((x) => !x.title.trim() || !x.evidence.trim())) return "issue missing a title or evidence";
    return null;
}

/**
 * Picks per-slice outcomes from settled units.
 * units: { slice, arm, result, gap, order }[]; order is completion order, lower finished first.
 * ranking(sliceUnits) is only consulted for rank-all and best-of and returns units best first.
 */
export async function select(units, { arms, rule }, ranking) {
    const slices = [...new Set(units.map((u) => u.slice))];
    const out = [];
    for (const slice of slices) {
        const group = units.filter((u) => u.slice === slice);
        const valid = group.filter((u) => !u.gap && !u.saveError && u.result.status !== "BLOCKED");
        const gaps = [];
        for (const u of group) {
            if (u.gap) gaps.push(`arm ${u.arm}: ${u.gap}`);
            else if (u.result.status === "BLOCKED") gaps.push(`arm ${u.arm}: blocked: ${u.result.summary}`);
            if (u.saveError) gaps.push(`arm ${u.arm}: ${u.saveError}`);
        }
        let chosen = null;
        let ranked = null;
        if (arms <= 1) {
            chosen = valid[0] ?? null;
        } else if (rule === "first-pass") {
            chosen = valid.filter((u) => u.result.status === "PASS").sort((a, b) => a.order - b.order)[0] ?? null;
        } else if (valid.length) {
            const order = valid.length === 1 ? valid : await ranking(valid);
            if (order?.length !== valid.length || !valid.every((u) => order.includes(u))) {
                gaps.push("missing or invalid judge ranking");
            } else {
                chosen = order[0];
                if (rule === "rank-all") ranked = order;
            }
        }
        const status = group.some((u) => !u.gap && u.result.status === "ISSUES") ? "ISSUES" : gaps.length ? "INCOMPLETE" : "PASS";
        out.push({ slice, chosen, ranked, status, gap: gaps.join("; ") || null });
    }
    return out;
}

/** ISSUES when anything proved a defect, INCOMPLETE when a slice has a gap or was blocked, else PASS. A gap never passes. */
export function verdict(selected) {
    if (selected.some((s) => s.status === "ISSUES")) return "ISSUES";
    return selected.length && selected.every((s) => s.status === "PASS") ? "PASS" : "INCOMPLETE";
}
