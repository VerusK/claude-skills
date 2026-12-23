---
name: plan-review
description: External engineering review of an implementation plan before any code is written. Launches Codex in an Orca terminal beside the session (codex exec only as the launcher's last resort, then a fallback reviewer agent), routes confidence-7+ findings through the TypeSafe judge, revises the plan, allows up to three rounds and blocks automatic hand-off on unresolved confirmed in-scope P0/P1, then shows the user the plan's key architecture decisions and goes on to execution without stopping. Use after writing-plans, when asked to "review the plan", or before subagent-driven-development.
argument-hint: "<path to plan .md>"
---

# Plan Review

**Announce at start:** "Using plan-review on `<plan path>`."

## 0. Inputs

- `PLAN`: the argument, or the newest plan in `docs/plans/` (exclude reports and archives containing `.review.md`). Stop with a message if none.
- `REPORT`: `<directory of PLAN>/<plan basename without .md>.review.md` — beside the plan, always repo-relative; `reviewer.sh` rejects an absolute path. It is relative to the repo `reviewer.sh` works in, so run from the repo containing `PLAN`, or pass `--repo <that repo>` to `reviewer.sh`.
- Save the canonical unsuffixed path as ROUND1_REPORT for the session key. Before the first launch, protect existing reports. If REPORT exists, use a fresh path by appending `-2`, `-3`, … to the complete filename until unused. Keep this path stable through the review. Track only this run’s archive paths in `ARCHIVES`, initially empty.
- `ROUND`: 1.
- Locate the repo and the judge protocol: read `judge.md` from the `kickoff` skill directory (same repo, `skills/kickoff/judge.md`; locate the repo with the snippet in that file, replacing `kickoff` with `plan-review`). Every fenced block below is one shell call: fill `SKILL_DIR` from this loaded skill's absolute base directory and run the locator in each call that uses `$SKILLS_REPO`. Read [the runtime adapter](../../references/runtime.md) for Codex command sessions and delegation.

## 1. Build the prompt

Save the reviewed artifact before edits each round (document copy or exact Git revision). On repeats skip the full artifact embedding step below. Retain paths and revision references for context. If the delta is unavailable, BLOCK and close the session via section 6.

Create a temp file outside the repo (under `$TMPDIR`) containing, in order:

1. The full text of `reviewer.md` from this skill's directory, then `TASK CONTRACT:` the goal, acceptance criteria and exclusions from kickoff, verbatim, in every round (the plan header's copy of the task contract, plus the spec's Goal, Acceptance criteria and Non-goals). The contract is fixed: a later round never rewrites it.
2. Round 1 only: `THE PLAN:` followed by the plan file verbatim inside a fence longer than any backtick run in the plan — use seven backticks unless the plan contains a run of seven or more, then go longer still.
3. `Referenced source files:` followed by the repo-relative paths mentioned in the plan that are real files: grep the plan for path-like tokens containing `/`, keep those that pass `test -f`, drop anything under `node_modules/` (repo-local `agents/`, `.claude/` and `.codex/` files stay as data), deduplicate and sort, and keep at most 40 entries.
4. On rounds 2 and 3: `Previous report:` followed by the immediately preceding report verbatim, curator rulings and deferred items. Include `FIX DELTA:` with the actual before/after diff from the preceding reviewed snapshot and a mapping to findings. Append `Verify fixes only and report only regressions caused by the fixes. Mark resolved, still active and unverified items separately.`
5. `Write the report to <REPORT>` on its own line — the last line of the file, in every round. Self-check before launching: `[ "$(tail -1 "$PROMPT")" = "Write the report to $REPORT" ] || echo "prompt malformed"`. If it prints `prompt malformed`, rebuild the prompt in this order and re-check; do not launch the reviewer.

Say nothing about models or reasoning effort in the prompt — the launcher pins those.

## 2. Launch the external reviewer

The reviewer is Codex in an Orca terminal opened beside this session — a visible tab the user can watch. `codex exec` is only the launcher's last resort: `reviewer.sh` itself falls back to it when Orca cannot start a Codex terminal, and says why on stderr. So launch only by running the block below as written: never run `codex`, `codex exec` or `orca terminal …` yourself, never write your own launcher, never skip the block because Orca "looks unavailable". In Claude Code run the block with `dangerouslyDisableSandbox: true` (the sandbox can cut Orca's local socket and Codex's network, which silently turns the review into `codex exec`) and `run_in_background: true` (the review outlives the Bash timeout; you are notified when it exits).

Substitute the real paths and round values for the placeholders before running:

```bash
SKILL_DIR="<absolute directory of the loaded plan-review skill>"
SKILLS_REPO="$(cd -P "$SKILL_DIR/../.." 2>/dev/null && pwd -P)"
[ -f "$SKILL_DIR/SKILL.md" ] && [ -f "$SKILLS_REPO/scripts/typesafe-judge.mjs" ] || { echo "distro root not found for loaded skill: $SKILL_DIR" >&2; exit 2; }
[ -f "$SKILLS_REPO/scripts/reviewer.sh" ] || { echo "reviewer not found: SKILLS_REPO=$SKILLS_REPO" >&2; exit 2; }

PROMPT="<the temp prompt file from section 1>"
REPORT="<REPORT, repo-relative>"
ROUND="<1, 2 or 3>"
ROUND1_REPORT="<canonical unsuffixed report path; unchanged across all rounds>"
SESSION="$(git rev-parse --show-toplevel)/.context/plan-review-$(basename "$ROUND1_REPORT" .md)-session"
echo "SESSION=$SESSION"
# Round 1 starts fresh: close an orphan left by an interrupted earlier review of this plan.
[ "$ROUND" = 1 ] && bash "$SKILLS_REPO/scripts/reviewer.sh" --close-session "$SESSION"
bash "$SKILLS_REPO/scripts/reviewer.sh" --prompt-file "$PROMPT" --output "$REPORT" --title plan-review --timeout-min 15 --session-file "$SESSION"
echo "reviewer_exit=$?"
```

- `0`: report is at `REPORT`; note which path ran (`reviewer: orca` / `reviewer: codex-exec`). On `reviewer: codex-exec`, copy the `orca: …` stderr line into the section-6 summary as the reason the Orca terminal was not used; do not relaunch by hand.
- `3`: dispatch the fallback reviewer with the same prompt file content as its prompt and the instruction to write `REPORT`, and wait for it. Claude Code: `subagent_type` = `verus-reviewer` (`verus-skills:verus-reviewer` when installed as a plugin), unnamed, in the background, no `model` parameter. For Codex, follow [the runtime adapter](../../references/runtime.md): prepend the matching role body to the task prompt and dispatch in fresh context with the native subagent tool. On a host with no subagent tool at all, do not stop: perform the review yourself in this session following `reviewer.md` exactly, write `REPORT`, and state in the report header that it was produced by the fallback reviewer, not an independent second voice.
- `1`: fix the invocation; do not proceed. An Orca terminal that could not be closed is left recorded in the session file, and the section-6 close retries it.
- any other exit code (e.g. `127`): the launcher was not found or could not run — treat as `1`: fix the invocation, do not proceed.

## 3. Triage findings

The curator resolves disputes before choosing fixes. Check the scenario and consequence of every P1 against the artifact, including contrary evidence. Record the finding, evidence, ruling and rationale in the decisions and summary. Supply missing evidence if available. Dismiss unsupported claims with reasons, keeping confirmed unresolved blockers open across rounds. Only confirmed items proceed below. Only the owner can change explicit decisions, accept real risk, authorize spending or approve limit increases (the post-limit fix of section 5 is the curator's call). For what needs the owner's permission under the [owner questions rule](../../references/runtime.md#owner-questions): Wait for owner approval even for a single option before applying the automatic rules below; a permission already given within the same bounds is not asked again. Record the answer and include only authorized actions in the wave. Before asking, consult the judge with `owner_permission: true`; its answer is advice, never a permission, and approval is not verification.

Before choosing any fix, even a single one, check its link to the [task contract](../../references/runtime.md#task-contract-and-scope): a regression this task introduced, or the minimum an acceptance criterion needs, with a concrete scenario and consequence. A finding without that link (a defect of any age that makes an acceptance criterion fail is linked), and everything under `## Outside the task`, is a side finding: record it as `Side finding: <one-liner> — <consequence>` with the decisions, fix nothing and block nothing. Show a CRITICAL one to the owner in chat at once and carry on.

Parse `## Findings (confidence 7+)`. For each finding, in order of severity:

For confirmed findings decide whether the finding is a real choice.

**One reasonable fix**, once its link to the contract is checked — for example a reproduced bug with an obvious remedy, or a factual error in a document: do not call the judge. Accept it and print, in place of a decision block:

`accepted without the judge: <finding one-liner> — <the evidence: reproduction, file:line, command output>`

Record that line with the decisions (section 4).

**Otherwise build a judge question about how to fix it:**
- `question`: "How should <the finding, in a few words> be fixed?"
- options: 2–4 concrete ways to fix it, each one a reasonable engineer could pick, each with its concrete consequence in `description`. The reviewer's proposal may be one of them. A "leave it as is" option is allowed only when its `description` states the strongest argument for leaving it; never add a bare "reject". Map each option to the judge's JSON fields: `label` is a short name, `description` the consequence.
- `context`: a structured object — `goal` (what the plan delivers, one sentence), `decisions` (findings already triaged in this round), `facts` (the plan's Goal and Architecture lines, the spec's relevant constraint, the finding verbatim, and the relevant plan excerpt), `constraints` (the user's rules and the plan's hard limits), `consequences` (one entry per option id, each naming what concretely happens or breaks — file, behaviour, test — if that option is chosen; equal specificity and length for every id, no comparative or preference language). Facts only — a stranger reading `facts` alone must be able to pick.
- `recommended`: your pick. It is shown to the user and never sent to the judge.

Run the judge exactly as `judge.md` says. Accepted → record the decision for section 4; unaccepted → analyse the difference as `judge.md` says, then take your `recommended` option without asking, or the option a named missed fact shows to be right (that option goes to the fix list; record the recommendation, the fact and the choice), and ask only if significant uncertainty remains; record it for section 4; any non-zero judge exit → document the outage and take the grounded safe recommendation as `judge.md` says. Print every decision block in chat as it happens.

Findings in the Appendix are not acted on; leave them in the report.

## 4. Revise the plan

Round 3 is triage only. Skip the fixes below, record decisions and deferred actions in the summary, then go to section 5. In rounds 1 and 2 apply at most one wave per round.

Apply to `PLAN` directly (edit tasks, add tests, add steps) the chosen action of every judged finding, whatever its option letter and whether the judge accepted it, it fell back to your recommendation, or the user chose it, and every finding accepted without the judge. A "leave it as is" choice is recorded with the decisions but changes nothing in the plan. Change only what the findings name; add a test only for changed behavior or an important boundary, not one per finding. Append to the plan a section:

```
## Plan review decisions (round N)
<one decision block per judged finding, one "accepted without the judge: …" line per finding decided without it, a "Left as is: <finding> — <argument>" line for each finding the judge or the user chose to leave, and a "Side finding: …" line for each finding outside the task>
```

Commit only the plan: `git add -- "$PLAN" && git commit -m "docs(plan): apply plan-review round N" -- "$PLAN"`.

## 5. Decide the next step

Apply the [external review table](../../references/runtime.md#external-review-rounds) after every round. FINISH and BLOCK go to section 6 with that status. Before a BLOCK that comes from the limit is escalated, the curator decides on the one [post-limit fix](../../references/runtime.md#external-review-rounds) and its check; justification goes with the decisions.

Before each relaunch, copy the current report to `<REPORT>.round1.md` after round 1 or `<REPORT>.round2.md` after round 2. Verify the copy before the launcher deletes REPORT. Preserve any pre-existing archives with unique suffixes and track their actual paths. If the copy or verification fails before round 2 or 3, preserve REPORT and go directly to section 6 with BLOCK. Include the failed operation and any pending blocker in the escalation.

The post-limit check is not such a relaunch: give it its own output path `<REPORT>.postlimit.md` (a unique suffix when it exists), leave REPORT untouched, end its prompt with that path, launch with `ROUND` = 3 and the same SESSION, and add the new report to `ARCHIVES` so the hand-off commits both. Its verdict is then the last run's.

On REPEAT, archive as above, increment `ROUND` and repeat sections 1–5 with the same SESSION and updated inputs.

## 6. Hand off

First close this review's reviewer session:

```bash
SKILL_DIR="<absolute directory of the loaded plan-review skill>"
SKILLS_REPO="$(cd -P "$SKILL_DIR/../.." 2>/dev/null && pwd -P)"
[ -f "$SKILL_DIR/SKILL.md" ] && [ -f "$SKILLS_REPO/scripts/typesafe-judge.mjs" ] || { echo "distro root not found for loaded skill: $SKILL_DIR" >&2; exit 2; }
SESSION="<the SESSION printed by section 2>"
bash "$SKILLS_REPO/scripts/reviewer.sh" --close-session "$SESSION"
```

Report to the user: rounds run, reviewer path used, findings accepted/rejected/asked, paths of all reports including archives. Include any round-3 decisions.

Before any hand-off, check all rounds. A confirmed P0/P1 at confidence 7+ deferred or left in place means BLOCK. A blocker fix made after the last review or never verified by a subsequent reviewer also means BLOCK. Neither a green suite nor approval alone counts as verification; the post-limit check does.

On BLOCK, escalate with the evidence required by section 5 and stop before any hand-off. Only FINISH continues below.

On FINISH, keep generated reports out of the next skill’s dirty-tree check. Commit only this run’s reports separately from document edits. In one Bash call set REPORT to the final path and ARCHIVES to a Bash array of actual copies (empty `ARCHIVES=()` for round 1). Stop on failure or unexpected changes to these files. Never stage unrelated files.

```bash
git add -- "$REPORT" "${ARCHIVES[@]}" && git commit -m "docs(review): save $(basename "$REPORT")" -- "$REPORT" "${ARCHIVES[@]}"
```

Then show the plan's key architecture decisions — the user does not read the whole plan, so this block is what they see of it:

```
Key architecture decisions (<PLAN>):
- <decision> — <why, or what it rules out>
```

3–7 bullets, one line each, taken from the final plan: its Architecture line, new modules or files and the boundaries between them, new dependencies, data formats, schemas, public interfaces, CLI flags or config keys, migrations and anything hard to undo, places the plan departs from the spec, and plan-review decisions that changed any of these. Leave out routine choices (test layout, naming, task order). If the plan makes no such decision, print one bullet saying so.

Do not wait for a reply: this is information, not a gate. Say: "Plan review done. Next: `subagent-driven-development` on `<PLAN>` — write here at any time to stop or change a decision." and invoke `subagent-driven-development` (`verus-skills:subagent-driven-development` when installed as a plugin) right away.

## Rules

- Never start implementation from this skill.
- Never edit `REPORT`; it is the reviewer's artifact. Decisions go into the plan.
- Three rounds and two fix waves maximum for this stage, plus at most one post-limit fix and check; a subtask or restart never resets them. Only confirmed in-scope P0/P1 block; P2/P3 and side findings never start a round. In rounds 1 and 2, residual P2/P3 go to the plan's `Plan review decisions (round N)` section as "deferred" — a separate heading from the `Review decisions (round N)` section the `review` skill appends after the code exists, so the two never collide in one plan.
- Whenever this skill stops — hand-off, a stop after any round, report-only mode, a red suite — first run `reviewer.sh --close-session "$SESSION"` (section 6), so review terminals never pile up.
