# dotfiles

My shell, editor and Copilot CLI configuration.

## What's here

- `.zshrc`: zsh with Oh My Zsh (autosuggestions and syntax highlighting plugins)
- `.gitconfig`, `gitignore_global`: git aliases, colors and global ignores
- `tmux.conf`, `vimrc`, `vim/`, `emacs`, `screenrc`: terminal and editor config
- `copilot/`: Copilot CLI agents, skills, extensions and settings, linked into `~/.copilot`

## Install

### Codespaces

In GitHub settings under Codespaces, set this repo as your dotfiles repository. `install.sh` runs automatically when a codespace is created.

### Local

```sh
git clone https://github.com/mattcosta7/dotfiles
cd dotfiles
./install.sh
```

The script is safe to rerun. Files are symlinked into `$HOME`, so edits in the checkout apply immediately. Existing files that would be replaced are moved to `~/.dotfiles-backup-<timestamp>`.

## Machine-only settings

Put tokens and per-machine settings in `~/.zshrc.local`. `.zshrc` sources it if present, and it is not tracked.

## Copilot working modes

Select `/agent mattcosta7-mode` for hands-on work with sparse delegation and real-artifact verification. It inherits the selected model. Architect remains the delegation-heavy coordinator.

The local pstack adaptations add `tdd`, `statechart`, `typescript-best-practices`, `technical-writing`, `benchmark-checklist`, `recall` and `setup-mattcosta7`. Existing `unslop` and `reflect` cover prose cleanup and session lessons. Use `/skills` to inspect installed skills. Setup and recall run only when explicitly invoked.

Routine TypeScript guidance complements `typescript-magician` for advanced type problems. `technical-writing` complements `documentation` for document structure. The existing `best-practices` skill covers web audits.

`blast-radius` checks indirect change impacts, and `why` investigates design history. Explicitly invoke `create-verification-skill` to generate a project-local verification procedure, `show-me-your-work` for a local decision trail, or `correct` to enforce a recurring lesson.

`maintain-verification-skill` audits those procedures as the app changes. `sharpen` improves a task brief without expanding its scope. `teach` explains a subsystem through real code and supported rationale.

A second round of pstack adaptations adds:

- `swarm` runs up to six workers at once. The race winner and overall verdict are separate. Findings from any valid worker count. Missing evidence or a mismatched method triggers one retry. Unresolved gaps prevent a pass. Write mode preserves unsaved work and reports where to recover it.
- `reframe` teaches the expert vocabulary for what you're building, with every citation confirmed.
- `ketchup` gives a text-only summary of this chat and pending decisions. Use `recall` for prior sessions.
- `automate-me` uses recent session history to propose updates to `mattcosta7-mode` and `copilot-instructions.md`. Approved edits stay in the active dotfiles worktree.
- `create-formal-verification-skill` and `maintain-formal-verification-skill` generate and audit a project-local model-checking or proof skill.
- The `playbooks` skill gains `figure-it-out`, which designs a playbook when none fits, and `eval`, which runs blinded skill and prompt evals.
- `statechart` explains a Lean 4 proof with manually drawn charts. It reports the build and `#print axioms` results separately. Neither certifies the diagrams or the product.

Request-only skills remain loadable in Copilot prompt mode. Their descriptions name only explicit requests as triggers, and the mode's routing policy requires a request before running them. Short factual questions get a direct answer without a skill, and `unslop` is not loaded for routine chat replies.

Run `sh copilot/evals/run.sh units skills layout` for local checks. `skills` fails when a skill folder doesn't load under its own name, for example after a frontmatter YAML error such as an unquoted `: ` in a description. Copilot skips such a skill silently. `install.sh` warns when `~/.agents/skills` holds a same-named skill, because Copilot loads that copy instead of the linked one.

The opt-in `activation` case runs Copilot prompts with only the skill loader available. It checks successful loads, and that near-miss prompts load no request-only skill or `unslop`. It also checks whether review-cycle requests missing input when the question form is unavailable. It uses the skills and mode in this checkout. The `swarm` case exercises the installed workflow against a repository with a planted bug and requires extension approval.

These are maintained local adaptations, not entries in `copilot/skills.lock`. `copilot/sync-skills.sh` refreshes the separately vendored skills. Attribution is in `copilot/NOTICE-pstack-LICENSE.txt`.

[`/review-cycle`](copilot/skills/review-cycle/SKILL.md) drafts private self, peer and manager feedback only on request. It asks about consequential scope gaps and missing evidence for required answers instead of guessing. `./copilot/install.sh` links the whole skills directory along with the other Copilot settings. If already linked, start a fresh session and check `/skills`. GitHub collection uses authenticated `gh` and `jq`.

Example: `/review-cycle both. Use my attached previous reflection through the end of last year and today's submission date for self. Cover the last six months for Kit (@kit-example) and my manager Sol (@sol-example). Use example/widgets and my attached notes.`

`react-expert` is adapted from the React team's skill in [reactjs/react.dev](https://github.com/reactjs/react.dev/blob/c3c956bef083142ea94dd04068b389195db98dad/.claude/skills/react-expert/SKILL.md) (CC BY 4.0; license in `copilot/NOTICE-react-dev-LICENSE.txt`, changes listed in the skill). It researches React's tests, source, feature flags and PRs at the tag for the project's installed React, keeps its clone in `~/.cache/react-expert`, and measures runtime behavior before answering. Invoke it explicitly. Like the pstack skills, it is a local adaptation outside `copilot/skills.lock`.

`copilot/evals/react/` holds the evals that decided which React skills to keep: synthetic fixtures with hidden oracle tests, a with/without readout following `skill-optimizer`, and a canary against react.dev and the published packages. A `react-current-apis` draft stays there as an eval arm only; the evals did not justify installing it. See [its README](copilot/evals/react/README.md).

The frontend collection also includes Anthony Fu's `vite` and `vitest`, plus Microsoft's `playwright-cli`, `playwright-component-testing` and `playwright-trace`. Use the installed project's versions and capabilities, not the reference snapshot's version, to choose APIs. Existing React, Rstack, accessibility and browser-performance skills remain in place.

Chrome's [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) adds `modern-web-guidance` and `chrome-extensions`. `modern-web-guidance` looks up current HTML, CSS and client-side JS patterns with `npx modern-web-guidance@latest search` and `retrieve`, so it needs Node and network access to npm on first use.

`copilot/skill-sources.txt` supports explicit include lists so these sources do not import unrelated skills. Refresh only those sources without updating the rest:

```sh
sh copilot/sync-skills.sh antfu/skills microsoft/playwright GoogleChrome/modern-web-guidance
```

Omit the repository arguments to refresh all sources. Each refresh records the fetched commits in `copilot/skills.lock`; review the diff before committing.

## Requirements

`git`, `curl` and `zsh`. `jq` is needed to merge the Copilot settings.
