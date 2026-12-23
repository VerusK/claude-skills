# Skills routing (claude-skills distro)

You have a personal skills distro installed. Load and follow the skill that matches the requested work. In Claude Code use the Skill tool; in Codex read its SKILL.md from the catalog path. Ordinary questions and read-only inspections do not start an implementation workflow.

Skills are named below without a prefix. Under the plugin install each one is addressed as `verus-skills:<name>` — `verus-skills:kickoff`, `verus-skills:review` and so on; under the symlink development install, by the bare name.

## The flow for any non-trivial change

1. `kickoff` — first for new implementation work or an explicit design/feasibility session: classifies (spike / bounded / architectural), interviews via a decision tree, auto-answers multiple-choice questions through the TypeSafe judge, writes architectural specs to `docs/specs/`. If the user already approved the proposed bounded design, proceed with that design instead of asking again.
2. `spec-review` — external review of the spec by Codex; findings judged (findings against the user's own decisions go to the user); up to three rounds; a clear spec goes straight on to the plan, otherwise the user approves it.
3. `writing-plans` — turns the reviewed spec into `docs/plans/<date>-<name>.md`.
4. `plan-review` — external review of the plan by Codex; findings judged; up to three rounds; then the key architecture decisions are shown without stopping.
5. `subagent-driven-development` — executes the plan task by task with fresh subagents (the `verus-worker` and `verus-reviewer` agent types) and per-task reviews.
6. `review` — external review of the whole branch by Codex; up to two fix waves in three rounds. It also runs standalone: on given paths or globs, or over the whole codebase.
7. `finishing-a-development-branch` — merge / PR / keep.

Each skill names the next one; follow the chain. Never skip `plan-review` or `review`, and never skip `spec-review` after an architectural kickoff — bounded and spike tasks write no spec and go straight to their own next step.

Every skill after `kickoff` works to one [task contract](references/runtime.md#task-contract-and-scope): goal, acceptance criteria and exclusions, passed to every implementer and reviewer. Scope grows only on the owner's direct request. Before choosing any fix, even a single one, check its link to the contract: a regression this task introduced, or the minimum an acceptance criterion needs. Defects outside the task never block and are not fixed (a critical one is shown to the owner at once); no incidental refactoring or coverage growth. Tests cover changed behavior and important boundaries, and are audited for duplicates at the end. The final report adds short `Завести задачу на …?` questions only for useful side findings, without waiting or creating issues unasked.

The [external review rules](references/runtime.md#external-review-rounds) allow one fix wave after each of rounds 1 and 2. Start with a full review of every change of the task. Repeat only after fixing a confirmed in-scope P0/P1 at confidence 7+ to verify fixes and check only regressions they caused. A subtask never resets the three rounds and two waves. Each P1 needs a concrete scenario and consequence. The curator documents disputed findings and resolves them from evidence. The owner decides on real risks, spending and limit increases. P2/P3 alone end the loop. Unresolved blockers at the limit or impossible fixes stop automatic hand-off and go to the coordinator or owner with evidence; at the limit the curator may first allow one post-limit targeted fix and check, and never skips a confirmed P0/P1. Existing approval and test gates still apply.

## Outside the flow


- `systematic-debugging` — any bug, failing test or unexpected behavior, before proposing a fix.
- `test-driven-development` — any implementation or bugfix, before writing code.
- `verification-before-completion` — before claiming anything is done, fixed or passing.
- `typesafe-ai` — when the project itself builds features on TypeSafe.

## Decisions

Whenever a skill auto-accepts an answer via the TypeSafe judge — or, when Jev does not confirm it, takes the coordinating agent's recommendation without asking — the decision block (question, options with probabilities, choice, confidence, sufficiency) is printed in chat immediately and recorded in the spec, plan or review report. The user always sees what was decided and from what. In `kickoff`, routine questions (naming, defaults, minor options, reversible choices) are never asked, even when the judge is down; only owner questions — irreversible, real financial operations, granting access, scope expansion, stipulated approvals — and significant remaining uncertainty reach the user.

## Rules

- Before asking the owner anything (chat or Orca Needs you), check the assignment, memory, earlier decisions and open questions; never repeat a question without new circumstances, merge related ones. Decide the executor, tests, local security fixes and reversible steps yourself. Before escalating, security and product questions included, consult Jev with a description free of secrets and private data; if it may not be sent or Jev is unavailable, record why and take the grounded safe option. Real financial operations, granting access, irreversible actions, scope expansion and stipulated approvals need the owner's explicit permission; Jev grants none; missing data is never a check. Pass this to every executor. See `references/runtime.md#owner-questions`; an Orca bot records each consultation, `references/runtime.md#jev-audit`.
- Before delegating or launching long commands, read `references/runtime.md` relative to this file. It maps Claude `subagent_type` roles (`verus-worker`, `verus-reviewer`, `verus-explorer`) to Codex `spawn_agent` prompts, using the same role bodies, and explains context isolation, waits and cleanup.
- Work in the current checkout when it is an Orca worktree. If the session runs in the repo's main checkout and the work needs a branch, create one with `orca worktree create --no-parent` and work there; when the session already runs in an Orca worktree and the task needs another branch, create it with `orca worktree create --parent-worktree current` so Orca nests it under the task's workspace instead of beside it; never `git checkout` a branch in the main checkout and never `git worktree add` by hand (Orca picks such paths up as stray workspaces, and the Codex reviewer opens in them).
- When the branch lives in a worktree other than the session's directory (the session started in the main checkout), run every shell command there (`cd <worktree> && …` or `git -C <worktree>`), and give every subagent that touches the repo its absolute path and branch: "Work only in `<worktree>` on branch `<branch>`; before each commit check that `git -C <worktree> branch --show-current` prints `<branch>`, otherwise stop and report BLOCKED." Subagents start in the session's directory, so without this they commit to `main`.
- Isolated local tests and acceptance of the assigned task (temporary PostgreSQL, Redis, containers, schemas, synthetic data) need no approval and no second request for deleting your own disposable local database; mark and clean up only your own, even after a failure. Shared environments, real or other people's data, payments, paid resources, external sends, merges and rollouts keep their gates, and stand acceptance is never replaced. See `references/runtime.md#local-acceptance`.
- When the assigned task includes acceptance on a test stand, check and book a free stand the project's regular way, re-check the booking before each rollout, roll out the branch by the project's rules, create marked synthetic data and run and repeat the API/UI checks without asking again; delete only your own data and release your own booking, also after a failure. A busy stand means wait or pick a free one; a lost booking means stop writes and hand the cleanup to the curator. Project rules and independent acceptance stay; someone else's booking or data, real payments, external sends, shared infrastructure, production and merging a PR need a separate permission. Browser checks go through `orca tab` in a temporary profile, never the personal Chrome. See `references/runtime.md#stand-acceptance`.
- User instructions (CLAUDE.md, AGENTS.md, direct requests) override skills.
