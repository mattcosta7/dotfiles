---
name: maintain-formal-verification-skill
description: Bring a project's formal verification back in line with the code after the code changes. Find the commits that touched verified code, update the model, harness or properties to describe the code as it is now, rerun, and say whether each failure is drift in the verification or a bug in the code. Use only when requested, such as /maintain-formal-verification-skill, "is the model still true to the code", or asking to recheck verification after merges or refactors.
---

# Maintain a formal verification skill

Adapted from [pstack maintain-formal-verification-skill](https://github.com/cursor/plugins/blob/main/pstack/skills/maintain-formal-verification-skill/SKILL.md) by Lauren Tan (MIT). See [the license](../../NOTICE-pstack-LICENSE.txt).

Run only when requested. A formal check proves a property of what it describes. When the code changes and the verification does not, the check can keep passing while it describes code that no longer exists. That pass is the dangerous case, because it looks like a proof. This skill is the upkeep loop for a verify skill that **create-formal-verification-skill** generated, or for any project-local skill that runs a model checker, prover or code-level verifier against named code. The project-local skill handles a change an agent makes while using that skill. This skill handles the changes that skipped it: merges, edits made without the skill, and drift that builds up across many commits.

## Outcomes

Report the verification's scope (model, proof or code), then its outcome:

- **in sync**: no change since the last sync alters what the check describes, and the check passes.
- **updated**: the verification now describes the changed code. Also report the rerun result.
- **bug**: the verification describes the current code, and the code breaks the property. This is a finding about the code. It is not drift.
- **blocked**: the check could not be brought back in line or could not run. Say exactly why.

A check can be both updated and bug: the update makes the verification describe the code again, and then the property fails on it.

## Edit scope

Edit only the verification: models, harnesses, property files and the verify skill itself. Never edit product code during a run unless the user asks. When a property fails on the current code, do not weaken the property or the model to make it pass. Report the failure.

## Pass

1. **Find the checks.** A verify skill has no fixed name, so find it by what it does: a project skill, usually under `.github/skills/`, that runs a model checker, a prover or another verifier against named code. Read each one you find, or the one the user named. For each check, collect the property, the code it covers, the bounds and assumptions, the command that runs it, and the commit where it was last confirmed to describe the code. If no verify skill exists, stop and point at the **create-formal-verification-skill** skill. If the skill does not record a sync commit, use the last commit that changed the verification files, and say that you did.

2. **Run it as it is.** Run each check once before you change anything, and record the result. A pass here does not tell you the code is correct. It tells you the old description still holds. A failure here can be drift or a bug. Do not decide which until step 5.

3. **Read every change to covered code.** Diff the covered files from the sync commit to the current commit, and read each commit message. Also look for code that moved: a covered function that is renamed, split or moved to another file is still covered code. Also look for new code that touches the state a check guards, such as a new function that writes the same fields. For each change, decide which of these it is:
   - **No effect.** The change does not alter anything the verification describes, such as formatting, comments or code paths the verification does not cover. Check this against the model or harness, not against the commit message.
   - **The verification no longer describes the code.** A step that was one indivisible action is now two, a branch was added or removed, a check moved, a new path reaches the guarded state, or a value now has a different range. The model or harness must change.
   - **The promise changed on purpose.** The change alters what the code promises, and evidence in the change says this is intended: the doc comment, the tests, the changelog or the commit message. The property must change, and you must cite that evidence.
   - **The promise may be broken.** The code changed, and no evidence says the promise changed. Treat a failure that follows as a bug candidate.

4. **Update from the code, not from the result.** Change the model or harness so each changed part again points to code a reviewer can open, and keep one indivisible step in the code as one step in the verification. Write the update from the code before you rerun, and do not shape it by what makes the check pass. Change a property only for a promise that changed on purpose. Write down the old wording, the new wording and the evidence. Keep the bounds unless the change makes them wrong. If you must reduce a bound, say so in the report.

5. **Rerun and judge each result.**
   - **Pass:** in an isolated scratch copy, break a step in the artifact the verifier reads. For code-level checks, mutate the source. For a standalone model or proof, mutate the modeled step or proof obligation and separately check its correspondence to the code. Confirm the verifier catches the break and rerun without it. Never claim a model pass verifies the implementation.
   - **Fail:** replay the entire counterexample against the code from one reachable starting state. Individually possible steps may not compose. If the trace is impossible, fix the model and explain the mismatch. Report a product bug only with evidence the code violates the property. A missing proof or an unreplayable trace is not enough. Mark unresolved checks blocked and state what is missing.

6. **Update the verify skill.** Update the code each check covers, the commands, the bounds, the assumptions and the sync commit. Set the sync commit to the commit you checked. Do not move the sync commit for a blocked check, and say so in the report. Then follow the verify skill once as the next agent would, so you know its steps still run.

## Report

Tell the user, for each check:

- the outcome, and the commits you read;
- what changed in the verification and why, with a short reason for each change: the code changed shape, or the promise changed on purpose (with the evidence);
- the rerun result, and the break you used to show the updated check can still fail;
- each bug, in plain words: the counterexample as steps in the code's words, the harm, and the commit that introduced it;
- what the verification still does not cover, including new code it should cover and does not.

Say outright which failures were drift in the verification and which were bugs in the code. For a check that passed before you updated it and fails after, say the old pass was on a stale description.

Put the verification updates in a change of their own, separate from any product fix. Do not commit or push unless asked.
