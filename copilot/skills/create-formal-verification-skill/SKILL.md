---
name: create-formal-verification-skill
description: Generate a project-local skill that formally verifies the code where a bug costs the most and tests reach the least, in any language, with whichever verification tool fits. Use only when requested, such as /create-formal-verification-skill, "model-check this race", "prove this invariant", or asking for formal verification of concurrency, retries, state machines, parsers or unsafe code.
---

# Create a formal verification skill

Adapted from [pstack create-formal-verification-skill](https://github.com/cursor/plugins/blob/main/pstack/skills/create-formal-verification-skill/SKILL.md) by Lauren Tan (MIT). See [the license](../../NOTICE-pstack-LICENSE.txt).

Run only when requested. A test checks the cases someone thought to write. Formal verification checks every case in a stated scope: every order of steps in a model, every input up to a bound, or every input. Find the part of the repo where that matters most, verify one property of it, and leave a project-local skill that lets the next agent check a change against that property. Write that skill for an agent who reads it cold, mid-change, and has never seen your work. The user must be able to trust the result and act on it without learning the verification language.

## Choose the target from the code

Answer from the codebase, and ask the user (with `ask_user`) only what you cannot observe. If the user named an area or a bug, start there.

A good target is a promise the code makes, where a break harms users and tests rarely reach the case that breaks it. Choose the strongest such target in the repo, not the one that is easiest to verify.

## Let the question choose the tool

Pick the tool that answers the question at the lowest cost: a model checker, a proof assistant, an SMT-backed verifier, or another tool. Whether events can happen in a bad order usually suits a model checker over a small model of the design, and TLA+ is the default for that in any language. Whether the code itself behaves for every input, as with memory safety, overflow, or a data-structure invariant, usually suits a verifier that runs on the code. If no verifier runs on this language, say so, and test the real code with generated inputs, not a hand model of the function. A property that must hold at every size, where a bound is not enough, can need a proof. Prefer a tool the repo's developers can install and run, and tell the user why you chose it.

## What makes it good

- **True to the code.** Every part of the model or proof points to code a reviewer can open. What the verification treats as one indivisible step is one indivisible step in the code. Names come from this repo.
- **Able to fail.** Use an isolated scratch copy. Break a guarded step in the artifact the verifier actually reads. A standalone model cannot detect a source edit by itself.
- **Findings stay findings.** When the current code breaks the property, report it with the counterexample in the code's terms. Do not weaken the property or the model until it passes, and do not change product code unless the user asks.
- **Honest about scope.** Say what is verified, under which bounds and assumptions, and what is left out. A pass covers the model or the bound, not the whole system.
- **Readable without the tool.** State the property and the harm in one plain sentence each. Tell a counterexample as a short sequence of steps in the code's words.
- **Cheap to rerun.** One command, a reproducible tool version, and a run short enough that the next agent will use it on every relevant change.
- **Kept in step with the code.** Record which files and functions each check covers, and the commit at which you last confirmed the verification describes them. When the covered code changes after that commit, the next agent can see the verification needs another look.

## Generate the verify skill

Write `.github/skills/<area>-formal-verification/SKILL.md` in the target project, the same project-skill location the **create-verification-skill** skill uses. Check for an existing one first and update it rather than duplicating it. The frontmatter must have a `name` matching the folder and a `description` that names the area and says when to use it. Without frontmatter, the skill never registers.

From the skill alone, the next agent must be able to tell whether a change touches the verified code, run the check, tell a real bug from a modeling error, and update the verification when a change is intended. Put the coverage record and the sync commit in the skill, and tell the next agent to move the sync commit forward only after it confirms the verification describes the code at the new commit. Use this repo's real commands, paths and nouns, and leave no placeholders.

If the check is a TLA+ model, tell the next agent to restate each counterexample the checker prints as a numbered path of steps in the code's words, and to replay that path against the real code as described in the **statechart** skill. If the check is a Lean proof, tell the next agent to audit and explain it with the Lean section of the **statechart** skill. Refer to that skill by name rather than copying its text.

## Prove it before you hand off

Follow the generated skill once, as the next agent would. For a code-level verifier, change the source in the scratch copy and require the verifier to catch the break. For a standalone model or proof, change the modeled transition or proof obligation, show the failure, and separately replay the corresponding scenario against the implementation. Record any mismatch or unavailable replay. A failed proof attempt alone is not a product bug.

Restore the scratch baseline and rerun. Confirm it passes or reproduces only the original findings. A procedure that hasn't run or missed the deliberate break is a draft. Label generated-input tests as tests, not formal verification.

## Hand off

Tell the user what you verified, which tool you used and why, the bounds, what the check found in plain words, how to run it, and what it does not cover. Suggest a second target only if you found a close one. Do not commit or push unless asked. Point the user at the **maintain-formal-verification-skill** skill for bringing the verification back in line after changes that did not recheck it.
