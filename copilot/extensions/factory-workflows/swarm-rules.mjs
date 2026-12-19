export const RULES = ["first-pass", "rank-all", "best-of"];

const shaMatches = (want, got) => {
    const a = want.trim().toLowerCase();
    const b = got.trim().toLowerCase();
    return a.length >= 7 && b.length >= 7 && (a.startsWith(b) || b.startsWith(a));
};

/** Why a worker result can't be counted, or null when it records everything its brief asked for. */
export function missingRecord(result, { shas = [], method = "" } = {}) {
    if (!result) return "no result";
    const missing = shas.filter((want) => !(result.shas ?? []).some((got) => shaMatches(want, got)));
    if (missing.length) return `did not record the commits it was given: ${missing.join(", ")}`;
    if (method.trim() && !result.method?.trim()) return "did not record the method it used";
    if (result.status === "ISSUES" && !(result.issues ?? []).length) return "reported ISSUES without listing any";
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
        const valid = group.filter((u) => !u.gap);
        if (valid.length === 0) {
            out.push({ slice, gap: group.map((u) => u.gap).join("; ") || "no result" });
            continue;
        }
        if (arms <= 1) {
            out.push({ slice, chosen: valid[0] });
            continue;
        }
        if (rule === "first-pass") {
            const first = valid.filter((u) => u.result.status === "PASS").sort((a, b) => a.order - b.order)[0];
            out.push(first ? { slice, chosen: first } : { slice, chosen: null, note: "no arm passed" });
            continue;
        }
        const ranked = valid.length === 1 ? valid : await ranking(valid);
        out.push({ slice, chosen: ranked[0] ?? null, ranked: rule === "rank-all" ? ranked : null });
    }
    return out;
}

/** ISSUES when anything proved a defect, INCOMPLETE when a slice has a gap or was blocked, else PASS. A gap never passes. */
export function verdict(selected) {
    if (selected.some((s) => s.chosen?.result.status === "ISSUES" || (!s.gap && !s.chosen))) return "ISSUES";
    if (selected.some((s) => s.gap || s.chosen?.result.status !== "PASS")) return "INCOMPLETE";
    return "PASS";
}
