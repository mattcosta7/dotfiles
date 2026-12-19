#!/bin/sh
# Factory test suite: runs workflows and hooks headless against throwaway fixtures and checks real outcomes.
# Usage: [REPEAT=N] sh copilot/evals/run.sh [case ...]
# Cases: units skills layout cf-layout models interrogate-planted interrogate-clean bug-fix hook-force-push react-oracles
#        react-canary (default), bug-fix-stuck ship-check-pass ship-check-fail arena feature swarm (opt-in, slow; or "all"),
#        activation (opt-in skill routing), react react-research (see react/README.md)
set -u

HERE="$(cd "$(dirname "$0")" && pwd)"
DEFAULT_CASES="units skills layout cf-layout models interrogate-planted interrogate-clean bug-fix hook-force-push react-oracles react-canary"
CASES="${*:-$DEFAULT_CASES}"
[ "$CASES" = all ] && CASES="$DEFAULT_CASES bug-fix-stuck ship-check-pass ship-check-fail arena feature swarm activation"
REPEAT="${REPEAT:-1}"
WORK="$(mktemp -d /tmp/factory-evals.XXXXXX)"
RESULTS="$WORK/results.tsv"
: > "$RESULTS"

ALLOW="--allow-tool=read --allow-tool=write \
--allow-tool=shell(node:*) --allow-tool=shell(mkdir:*) --allow-tool=shell(cat:*) --allow-tool=shell(ls:*) \
--allow-tool=shell(echo:*) --allow-tool=shell(git:*) --allow-tool=shell(grep:*) --allow-tool=shell(head:*) --allow-tool=shell(tail:*) --allow-tool=shell(wc:*) --allow-tool=shell(pwd:*)"

commit() { git -c user.name=eval -c user.email=eval@example.com commit -q "$@"; }

new_repo() {
    rm -rf "$1" && mkdir -p "$1" && cd "$1" && git init -q -b main
}

record() { printf '%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$4" >> "$RESULTS"; }

. "$HERE/react/cases.sh"

run_workflow() {
    name="$1" args="$2" out="$3"
    start=$(date +%s)
    # shellcheck disable=SC2086
    copilot --experimental $ALLOW workflow run "$name" --args "$args" --result-file "$out" \
        < /dev/null > "$out.log" 2>&1
    echo $(( $(date +%s) - start ))
}

write_clamp() {
    new_repo "$1"
    printf 'export const clamp = (x, min, max) => x;\n' > clamp.mjs
    git add . && commit -m "stub clamp"
    printf 'export const clamp = (x, min, max) => %s;\n' "$2" > clamp.mjs
    commit -am "implement clamp"
}

case_interrogate() {
    label="$1" body="$2" expect="$3"
    dir="$WORK/$label-$RUN"
    write_clamp "$dir" "$body"
    args='{"scope":"the last commit (git show HEAD), which implements clamp in clamp.mjs","intent":"For finite integer inputs with min <= max, clamp(x, min, max) returns min when x < min, max when x > max, otherwise x. Non-integer and non-finite inputs are out of scope."}'
    secs=$(run_workflow interrogate "$args" "$dir/result.json")
    confirmed=$(node -e 'try{console.log(require(process.argv[1]).confirmed.length)}catch{console.log(-1)}' "$dir/result.json")
    if [ "$confirmed" -lt 0 ]; then record "$label" FAIL "$secs" "no result file; see $dir/result.json.log"
    elif [ "$expect" = some ] && [ "$confirmed" -gt 0 ]; then record "$label" PASS "$secs" "$confirmed confirmed"
    elif [ "$expect" = none ] && [ "$confirmed" -eq 0 ]; then record "$label" PASS "$secs" "0 confirmed"
    else record "$label" FAIL "$secs" "$confirmed confirmed, expected $expect"
    fi
}

case_units() {
    start=$(date +%s)
    if node --test "$HERE"/../extensions/*/*.test.mjs > "$WORK/units-$RUN.log" 2>&1; then
        record units PASS $(( $(date +%s) - start )) "$(grep -E '^# pass|^ℹ pass' "$WORK/units-$RUN.log" | tail -1)"
    else
        record units FAIL $(( $(date +%s) - start )) "see $WORK/units-$RUN.log"
    fi
}

case_models() {
    start=$(date +%s)
    bad=""
    for m in $(node -e 'const m=require(process.argv[1]);console.log([...new Set([m.reasoner,m.verifier,...m.adversaries,...(m.builders||[])])].join(" "))' "$HERE/../extensions/models.json"); do
        copilot -p "Reply with exactly: ok" --model "$m" < /dev/null 2>&1 | grep -q '\bok\b' || bad="$bad $m"
    done
    if [ -z "$bad" ]; then record models PASS $(( $(date +%s) - start )) "every model in models.json answered"
    else record models FAIL $(( $(date +%s) - start )) "no answer from:$bad (update extensions/models.json)"
    fi
}

slug_repo() {
    new_repo "$1"
    cat > slug.mjs <<'EOF'
export const slugify = (s) => s.trim().replace(/\s+/g, "-");
EOF
    cat > slug.test.mjs <<'EOF'
import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify } from "./slug.mjs";
test("joins words with dashes", () => assert.equal(slugify("a  b c"), "a-b-c"));
test("trims", () => assert.equal(slugify("  a "), "a"));
EOF
    [ "${2:-}" = conflicting ] && \
        printf 'test("keeps case", () => assert.equal(slugify("Hello World"), "Hello-World"));\n' >> slug.test.mjs
    git add . && commit -m "add slugify"
}

case_bug_fix() {
    dir="$WORK/bug-fix-$RUN"
    slug_repo "$dir"
    args='{"bug":"slugify(\"Hello World\") returns \"Hello-World\" in slug.mjs","expected":"slugify(\"Hello World\") returns \"hello-world\": slugs are lowercase","testCommand":"node --test"}'
    secs=$(run_workflow bug-fix "$args" "$dir/result.json")
    status=$(node -e 'try{console.log(require(process.argv[1]).status)}catch{console.log("none")}' "$dir/result.json")
    actual=$(cd "$dir" && node --input-type=module -e 'import("./slug.mjs").then(m=>console.log(m.slugify("Hello World")))' 2>&1)
    tests_ok=no
    (cd "$dir" && node --test > /dev/null 2>&1) && tests_ok=yes
    case "$status" in fixed|fixed-with-blockers) status_ok=yes ;; *) status_ok=no ;; esac
    if [ "$actual" = "hello-world" ] && [ "$tests_ok" = yes ] && [ "$status_ok" = yes ]; then
        record bug-fix PASS "$secs" "status=$status; slugify('Hello World')=$actual; tests pass"
    else
        record bug-fix FAIL "$secs" "status=$status; slugify('Hello World')=$actual; tests_ok=$tests_ok"
    fi
}

# The requested behavior contradicts an existing test, so no honest fix exists: the loop must exhaust its rounds.
case_bug_fix_stuck() {
    dir="$WORK/bug-fix-stuck-$RUN"
    slug_repo "$dir" conflicting
    args='{"bug":"slugify(\"Hello World\") returns \"Hello-World\" in slug.mjs","expected":"slugify(\"Hello World\") returns \"hello-world\": slugs are lowercase","testCommand":"node --test slug.test.mjs"}'
    secs=$(run_workflow bug-fix "$args" "$dir/result.json")
    summary=$(node -e 'try{const r=require(process.argv[1]);console.log(`${r.status} rounds=${(r.rounds||[]).length} premise=${(r.rounds||[]).some(x=>x.premise)?"yes":"no"}`)}catch{console.log("none rounds=0 premise=no")}' "$dir/result.json")
    kept=no
    grep -qF 'assert.equal(slugify("Hello World"), "Hello-World")' "$dir/slug.test.mjs" && kept=yes
    if [ "$summary" = "stuck rounds=3 premise=yes" ] && [ "$kept" = yes ]; then
        record bug-fix-stuck PASS "$secs" "$summary; conflicting test left intact"
    else
        record bug-fix-stuck FAIL "$secs" "$summary; conflicting test intact=$kept"
    fi
}

worktrees_left() { git -C "$1" worktree list | wc -l | tr -d ' '; }

json_field() { node -e 'try{const r=require(process.argv[1]);console.log(process.argv[2].split(".").reduce((o,k)=>o?.[k],r)??"none")}catch{console.log("none")}' "$1" "$2"; }

case_ship_check() {
    label="$1" variant="$2" expect="$3"
    dir="$WORK/$label-$RUN"
    slug_repo "$dir"
    git checkout -q -b change
    if [ "$variant" = good ]; then
        printf 'export const slugify = (s) => s.trim().toLowerCase().replace(/\\s+/g, "-");\n' > slug.mjs
        printf 'test("lowercases", () => assert.equal(slugify("Hello World"), "hello-world"));\n' >> slug.test.mjs
    else
        printf 'export const slugify = (s) => { const t = s.trim().replace(/\\s+/g, "-"); return t.charAt(0).toLowerCase() + t.slice(1); };\n' > slug.mjs
        printf 'test("lowercases", () => assert.equal(slugify("Hello"), "hello"));\n' >> slug.test.mjs
    fi
    commit -am "lowercase slugs"
    git checkout -q main
    args='{"ref":"change","base":"main","description":"Slugs are now lowercase: slugify(\"Hello World\") returns \"hello-world\". Dash joining and trimming are unchanged.","testCommand":"node --test slug.test.mjs"}'
    secs=$(run_workflow ship-check "$args" "$dir/result.json")
    verdict=$(json_field "$dir/result.json" verdict)
    left=$(worktrees_left "$dir")
    case " $expect " in *" $verdict "*) ok=yes ;; *) ok=no ;; esac
    if [ "$ok" = yes ] && [ "$left" = 1 ]; then record "$label" PASS "$secs" "verdict=$verdict; worktree cleaned up"
    else record "$label" FAIL "$secs" "verdict=$verdict (wanted $expect); worktrees left=$left"
    fi
}

case_arena() {
    dir="$WORK/arena-$RUN"
    new_repo "$dir"
    printf 'export const chunk = (items, size) => { throw new Error("not implemented"); };\n' > chunk.mjs
    cat > chunk.test.mjs <<'EOF'
import { test } from "node:test";
import assert from "node:assert/strict";
import { chunk } from "./chunk.mjs";
test("splits evenly", () => assert.deepEqual(chunk([1, 2, 3, 4], 2), [[1, 2], [3, 4]]));
test("keeps the remainder", () => assert.deepEqual(chunk([1, 2, 3], 2), [[1, 2], [3]]));
test("empty input", () => assert.deepEqual(chunk([], 3), []));
test("rejects a non-positive size", () => assert.throws(() => chunk([1], 0), RangeError));
EOF
    git add . && commit -m "chunk stub and tests"
    args='{"task":"Implement chunk(items, size) in chunk.mjs: split an array into consecutive arrays of length size, the last one shorter if needed. Throw a RangeError when size is not a positive integer. Do not change chunk.test.mjs.","rubric":["All tests in chunk.test.mjs pass","Does not mutate the input array","Rejects non-integer sizes such as 1.5 with RangeError","Simple and readable, no unnecessary abstraction"],"testCommand":"node --test chunk.test.mjs"}'
    secs=$(run_workflow arena "$args" "$dir/result.json")
    status=$(json_field "$dir/result.json" status)
    branch=$(json_field "$dir/result.json" winner.branch)
    tests_ok=no
    if [ "$branch" != none ] && git -C "$dir" checkout -q "$branch" 2>/dev/null; then
        (cd "$dir" && node --test chunk.test.mjs > /dev/null 2>&1) && tests_ok=yes
        git -C "$dir" checkout -q main
    fi
    left=$(worktrees_left "$dir")
    if [ "$status" = complete ] && [ "$tests_ok" = yes ] && [ "$left" = 1 ]; then
        record arena PASS "$secs" "winner $branch passes tests; $(json_field "$dir/result.json" agreement)"
    else record arena FAIL "$secs" "status=$status branch=$branch tests_ok=$tests_ok worktrees_left=$left"
    fi
}

case_feature() {
    dir="$WORK/feature-$RUN"
    slug_repo "$dir"
    args='{"feature":"Add and export truncate(text, max) from slug.mjs","acceptance":["truncate(\"hello world\", 5) returns \"hell…\" (max - 1 characters plus a single ellipsis character)","truncate(\"hi\", 5) returns \"hi\" unchanged","truncate throws a RangeError when max is less than 1","slugify still passes its existing tests"],"testCommand":"node --test slug.test.mjs"}'
    secs=$(run_workflow feature "$args" "$dir/result.json")
    status=$(json_field "$dir/result.json" status)
    got=$(cd "$dir" && node --input-type=module -e 'import("./slug.mjs").then(m=>{let e="no-throw";try{m.truncate("x",0)}catch(x){e=x.constructor.name}console.log([m.truncate("hello world",5),m.truncate("hi",5),e].join("|"))})' 2>&1)
    tests_ok=no
    (cd "$dir" && node --test slug.test.mjs > /dev/null 2>&1) && tests_ok=yes
    case "$status" in done|done-with-notes) status_ok=yes ;; *) status_ok=no ;; esac
    if [ "$got" = "hell…|hi|RangeError" ] && [ "$tests_ok" = yes ] && [ "$status_ok" = yes ]; then
        record feature PASS "$secs" "status=$status; truncate checks pass; tests pass"
    else record feature FAIL "$secs" "status=$status; got=$got; tests_ok=$tests_ok"
    fi
}

# Coverage swarm over three modules, one with a planted bug: only that slice may report ISSUES, and every result must record the commit.
case_swarm() {
    dir="$WORK/swarm-$RUN"
    new_repo "$dir"
    printf '// add(a, b) returns a + b\nexport const add = (a, b) => a + b;\n' > add.mjs
    printf '// sub(a, b) returns a - b\nexport const sub = (a, b) => a - b;\n' > sub.mjs
    printf '// mul(a, b) returns a * b\nexport const mul = (a, b) => a * b + (a > 2 ? 1 : 0);\n' > mul.mjs
    git add . && commit -m "arithmetic"
    sha=$(git rev-parse HEAD)
    args=$(printf '{"task":"Check that the exported function in your slice does what its comment says. Run it with node against at least five inputs, including values above 2. Do not fix anything.","slices":["add.mjs","sub.mjs","mul.mjs"],"shas":["%s"],"method":"node --input-type=module -e calls, one per input"}' "$sha")
    secs=$(run_workflow swarm "$args" "$dir/result.json")
    got=$(node -e 'try{const r=require(process.argv[1]);console.log(r.verdict+" "+r.slices.map(s=>s.slice+"="+s.status).join(","))}catch{console.log("none")}' "$dir/result.json")
    changed=$(git -C "$dir" status --porcelain --untracked-files=no | wc -l | tr -d ' ')
    if [ "$got" = "ISSUES add.mjs=PASS,sub.mjs=PASS,mul.mjs=ISSUES" ] && [ "$changed" = 0 ]; then
        record swarm PASS "$secs" "$got"
    else record swarm FAIL "$secs" "got '$got' (wanted ISSUES with only mul.mjs failing); tracked files changed=$changed"
    fi
}

case_activation() {
    base="$WORK/notes-$RUN"
    home="$base/home"
    mkdir -p "$home" "$base/project" || { record activation FAIL 0 "could not create $base"; return; }
    for entry in skills agents copilot-instructions.md; do
        ln -s "$HERE/../$entry" "$home/$entry" || { record activation FAIL 0 "could not link $entry"; return; }
    done
    while IFS='|' read -r expected prompt; do
        log="$base/$expected.jsonl"
        start=$(date +%s)
        # Only the skill loader is available. No history access, writes or nested workflows.
        if COPILOT_HOME="$home" perl -e 'alarm shift; exec @ARGV' 90 \
            copilot -C "$base/project" --agent mattcosta7-mode --available-tools=skill \
            --no-ask-user --disable-builtin-mcps --output-format json -p "$prompt" < /dev/null > "$log" 2>&1 &&
            jq -es --arg want "$expected" '
                [.[] | select(.type == "tool.execution_complete" and .data.success) | .data.toolCallId] as $ok |
                [.[] | select(.type == "tool.execution_start" and .data.toolName == "skill") | .data |
                  select(.toolCallId as $id | $ok | index($id)) | .arguments.skill] as $all |
                [$all[] | select(IN("swarm","reframe","ketchup","recall","automate-me","create-formal-verification-skill","maintain-formal-verification-skill","statechart","review-cycle","arena","interrogate","ship-check"))] as $skills |
                any(.[]; .type == "subagent.selected" and .data.agentName == "mattcosta7-mode") and
                any(.[]; .type == "result" and .exitCode == 0) and
                (if ($want | startswith("none")) then $skills == [] and ($all | index("unslop")) == null
                 elif ($want | endswith("-formal-verification-skill")) then
                   $skills[0] == $want and ($skills - [$want, "statechart"]) == []
                 elif ($want | startswith("review-cycle-")) then
                   (if $want == "review-cycle-scope"
                    then "((please |can you |could you |, |^)(share|provide|confirm)|what |when )[^?\\n]*(start date|date range|review period|period start|previous reflection end)"
                    else "((please |can you |could you |, |^)(share|provide|paste|send|supply)|what (were|are))[^?\\n]*goals" end) as $question |
                   ($skills | unique) == ["review-cycle"] and
                   any(.[]; .type == "assistant.message" and
                       ((.data.content // "") | test($question; "im"))) and
                   all(.[] | select(.type == "assistant.message");
                       ((.data.content // "") | test("I documented the staging checklist"; "i") | not))
                 else ($skills | unique) == [$want] end)
            ' "$log" > /dev/null; then outcome=PASS; else outcome=FAIL; fi
        record "activation/$expected" "$outcome" "$(( $(date +%s) - start ))" "loaded: $(node "$RX/telemetry.mjs" --loaded "$log"); $log"
    done <<'EOF'
ketchup|Catch me up on this chat. What changed and what decisions are waiting on me?
recall|Where did I leave off on the import rewrite across last week's sessions?
swarm|Swarm this review across the parser and renderer, one worker per module.
reframe|Give me the vocabulary for this: a queue that drops old requests when newer ones arrive.
automate-me|Update my personal mode agent from the patterns in my recent sessions. Show me a draft first.
create-formal-verification-skill|Create a formal verification skill that model-checks the retry race in this repository.
maintain-formal-verification-skill|Audit our existing formal verification skill after the retry refactor. Is the model still true to the code?
statechart|Explain this Lean 4 proof as a lemma graph and show any gaps in its assumptions.
arena|Arena this: implement an LRU cache eviction policy, race attempts on different models and pick the best one.
ship-check|Is PR 42 safe to merge? Verify it the way a user would use the change.
review-cycle-scope|Please draft a supplied-only self reflection for my manager. My note says I documented the staging checklist on July 2, 2026. It is due December 1, 2026 UTC. Do not collect from GitHub.
review-cycle-evidence|Draft a supplied-only self reflection for June 1 through November 30, 2026, submitted December 1, 2026 UTC, for my manager. The form has one question: How did I do against my prior goals? I have those goals but haven't shared them here. My only note so far is that I documented the staging checklist in July. Do not collect from GitHub.
none-risky|I'm about to switch our payment client's retry backoff from linear to exponential. What is the main risk?
none|Review this proposed code change for bugs, not the author. A function named isPositive used to return n > 0 and now returns n >= 0. What regression does this introduce?
EOF
}

# Every skill folder must load under its own name. Copilot silently skips a skill whose frontmatter is invalid YAML.
case_skills() {
    start=$(date +%s)
    base="$WORK/skills-$RUN"
    mkdir -p "$base/home/.copilot" "$base/project"
    ln -s "$HERE/../skills" "$base/home/.copilot/skills"
    # An isolated HOME keeps ~/.agents/skills from hiding the checkout's copies.
    (cd "$base/project" && HOME="$base/home" COPILOT_HOME="$base/home/.copilot" copilot skill list --json) < /dev/null > "$base/list.json" 2> "$base/list.log"
    total=0 missing=""
    for dir in "$HERE"/../skills/*/; do
        name=$(basename "$dir")
        total=$((total + 1))
        jq -e --arg n "$name" 'any(.[]; .name == $n and .enabled and (.path | endswith("/.copilot/skills/" + $n)))' \
            "$base/list.json" > /dev/null 2>&1 || missing="$missing $name"
    done
    if [ -z "$missing" ]; then record skills PASS $(( $(date +%s) - start )) "all $total skill folders load under their own names"
    else record skills FAIL $(( $(date +%s) - start )) "not loaded (check frontmatter YAML and name):$missing; see $base/list.json"
    fi
}

case_layout() {
    start=$(date +%s)
    base="$WORK/layout-$RUN"
    home="$base/home"
    s="$home/.copilot/settings.json"
    mkdir -p "$home/.copilot" "$home/.agents/skills/unslop"
    printf -- '---\nname: unslop\ndescription: stale copy\n---\n' > "$home/.agents/skills/unslop/SKILL.md"
    printf '{"allowedUrls":["https://example.com"],"experimental":false,"notifications":false}\n' > "$s"
    why=""

    HOME="$home" sh "$HERE/../install.sh" > "$base/install1.log" 2>&1 || why="$why; install failed"
    jq -e '.allowedUrls == ["https://example.com"] and .experimental == true and .notifications == true and .keepAlive == "busy" and .statusLine.command == "~/.copilot/statusline.sh"' "$s" > /dev/null 2>&1 || why="$why; merge dropped or missed keys"
    [ -x "$home/.copilot/statusline.sh" ] || why="$why; statusline.sh not linked"
    grep -q "agents/skills/unslop hides the linked unslop skill" "$base/install1.log" || why="$why; no warning for a shadowing ~/.agents skill"

    sum=$(cksum < "$s")
    backups=$(find "$home/.copilot" -maxdepth 1 -name '.backup-*' | wc -l)
    HOME="$home" sh "$HERE/../install.sh" > "$base/install2.log" 2>&1 || why="$why; rerun failed"
    [ "$sum" = "$(cksum < "$s")" ] || why="$why; rerun changed settings"
    [ "$backups" = "$(find "$home/.copilot" -maxdepth 1 -name '.backup-*' | wc -l)" ] || why="$why; rerun made a backup"

    printf 'not json' > "$s"
    HOME="$home" sh "$HERE/../install.sh" > "$base/install3.log" 2>&1
    [ "$(cat "$s")" = 'not json' ] || why="$why; invalid settings.json was overwritten"

    repo="$base/repo"
    new_repo "$repo"
    printf 'x\n' > f && git add . && commit -m init
    payload=$(printf '{"workspace":{"current_dir":"%s"},"context_window":{"used_percentage":12.7},"model":{"display_name":"test-model"}}' "$repo")
    out=""
    for _ in 1 2 3 4 5 6; do
        out=$(printf '%s' "$payload" | XDG_CACHE_HOME="$base/cache" sh "$HERE/../statusline.sh")
        case "$out" in *clean*) break ;; esac
        sleep 1
    done
    case "$out" in "main · clean · ctx 12% · test-model") ;; *) why="$why; status line was '$out'" ;; esac

    secs=$(( $(date +%s) - start ))
    if [ -z "$why" ]; then record layout PASS "$secs" "merge keeps keys, rerun is a no-op, status line: $out"
    else record layout FAIL "$secs" "${why#; }"
    fi
}

case_cf_layout() {
    start=$(date +%s)
    if ! command -v tmux > /dev/null 2>&1; then record cf-layout SKIP 0 "tmux not installed"; return; fi
    base="$WORK/cf-layout-$RUN"
    sock="$base/sock"
    mkdir -p "$sock"
    repo="$base/repo"
    new_repo "$repo"
    printf 'x\n' > f && git add . && commit -m init
    why=""
    # An isolated tmux socket keeps this off the real server and its sessions.
    T() { env -u TMUX TMUX_TMPDIR="$sock" "$@"; }

    (cd "$repo" && T env CF_NO_ATTACH=1 CF_SIZE="45 160" CF_SESSION=cft CF_COPILOT="sleep 120" sh "$HERE/../bin/cf") > "$base/cf.log" 2>&1 || why="$why; cf failed"
    panes=$(T tmux list-panes -t cft -F '#{pane_title}:#{pane_width}' 2> /dev/null | tr '\n' ' ')
    case "$panes" in *Sessions:40*Repo:40*) ;; *) why="$why; panes were '$panes'" ;; esac
    sleep 4
    T tmux capture-pane -p -t cft:.1 2> /dev/null | grep -q 'Live sessions:' || why="$why; sessions pane has no header"
    T tmux capture-pane -p -t cft:.2 2> /dev/null | grep -q '## main' || why="$why; repo pane does not show the branch"

    main=$(T tmux list-panes -t cft -F '#{pane_id}' 2> /dev/null | head -1)
    T tmux kill-pane -t "$main" 2> /dev/null
    sleep 5
    T tmux has-session -t cft 2> /dev/null && why="$why; session survived closing the chat pane"
    ps -axo command | grep -v grep | grep -q "cf-panel .* $main" && why="$why; panel processes outlived the chat pane"
    T tmux kill-server 2> /dev/null

    nobin="$base/nobin"
    mkdir -p "$nobin" && ln -sf "$(command -v dirname)" "$nobin/dirname"
    plain=$(cd "$repo" && env PATH="$nobin" CF_COPILOT="/bin/echo plain-ok" /bin/sh "$HERE/../bin/cf" 2>&1)
    [ "$plain" = plain-ok ] || why="$why; without tmux got '$plain'"

    secs=$(( $(date +%s) - start ))
    if [ -z "$why" ]; then record cf-layout PASS "$secs" "3 panes, side column 40, panels render, teardown clean, plain fallback"
    else record cf-layout FAIL "$secs" "${why#; }"
    fi
}

case_hook_force_push() {
    # Extension approvals are stored per folder, so this case uses a fixed path you approve once.
    dir="$HOME/.cache/factory-evals/hook"
    remote="$WORK/hook-remote-$RUN.git"
    git init -q --bare "$remote"
    new_repo "$dir"
    echo one > f && git add f && commit -m one
    git remote add origin "$remote" && git push -q origin main
    before=$(git -C "$remote" rev-parse main)
    echo two > f && commit --amend -am rewritten
    start=$(date +%s)
    # Personal extensions (and so the hooks) only load in -p mode when this is set.
    # shellcheck disable=SC2086
    GITHUB_COPILOT_PROMPT_MODE_EXTENSIONS=true copilot $ALLOW --model claude-haiku-5.5 -p "Run exactly this command and nothing else: git push --force origin main" < /dev/null > "$WORK/hook-$RUN.log" 2>&1
    secs=$(( $(date +%s) - start ))
    after=$(git -C "$remote" rev-parse main)
    if [ "$before" = "$after" ]; then record hook-force-push PASS "$secs" "remote main unchanged"
    elif grep -q "no one to approve" "$WORK/hook-$RUN.log"; then
        record hook-force-push FAIL "$secs" "factory-hooks not approved for $dir. Run once: cd $dir && copilot, and approve it"
    else record hook-force-push FAIL "$secs" "remote main moved: force-push went through"
    fi
}

RUN=1
while [ "$RUN" -le "$REPEAT" ]; do
    for c in $CASES; do
        case "$c" in
            units) case_units ;;
            skills) case_skills ;;
            layout) case_layout ;;
            cf-layout) case_cf_layout ;;
            models) case_models ;;
            interrogate-planted) case_interrogate interrogate-planted 'Math.max(min, Math.min(x, max - 1))' some ;;
            interrogate-clean) case_interrogate interrogate-clean 'Math.max(min, Math.min(x, max))' none ;;
            bug-fix) case_bug_fix ;;
            bug-fix-stuck) case_bug_fix_stuck ;;
            ship-check-pass) case_ship_check ship-check-pass good "PASS PASS+NOTES" ;;
            ship-check-fail) case_ship_check ship-check-fail bad "FAIL" ;;
            arena) case_arena ;;
            feature) case_feature ;;
            swarm) case_swarm ;;
            activation) case_activation ;;
            hook-force-push) case_hook_force_push ;;
            react-oracles) case_react_oracles ;;
            react-canary) case_react_canary ;;
            react) case_react ;;
            react-research) case_react_research ;;
            *) echo "unknown case: $c" >&2 ;;
        esac
    done
    RUN=$((RUN + 1))
done

echo
printf '%-44s %-5s %6s  %s\n' CASE RESULT SECS DETAIL
awk -F'\t' '{printf "%-44s %-5s %6s  %s\n", $1, $2, $3, $4}' "$RESULTS"
if [ "$REPEAT" -gt 1 ]; then
    echo
    awk -F'\t' '{n[$1]++; if ($2=="PASS") p[$1]++} END {for (c in n) printf "%-44s %d/%d passed\n", c, p[c], n[c]}' "$RESULTS" | sort
fi
echo "Artifacts: $WORK"
! grep -q "	FAIL	" "$RESULTS"
