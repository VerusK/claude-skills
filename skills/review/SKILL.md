---
name: review
description: External code review by Codex in an Orca terminal beside the session (codex exec only as the launcher's last resort, then a fallback reviewer agent) of a branch diff, a set of paths, or the whole codebase, against the plan and spec when they exist. Routes confidence-7+ findings through the TypeSafe judge, applies accepted fixes with one fix subagent per wave, allows up to three rounds and blocks automatic hand-off on unresolved confirmed in-scope P0/P1, then hands off to finishing-a-development-branch. Use at the end of subagent-driven-development, before merge, or when asked to "review the branch", "review these files" or "review the codebase".
argument-hint: "[all | <path|glob>... | <base>] — default: branch diff vs main"
---

# Review

**Announce at start:** "Using review on `<scope description>`." — `<branch> vs <base>` in branch scope, the paths in path scope, `the whole codebase` in codebase scope.

## 0. Inputs

- `SCOPE`: the argument.
  - Empty → **branch scope**: review the diff against `BASE`.
  - `all` → **codebase scope**: review every tracked text file (`git ls-files`), no diff.
  - Anything else: if it matches tracked files (`git ls-files -- <arg>` is non-empty) → **path scope**: one or more repo-relative paths or globs, reviewed as whole files, no diff. Otherwise, if it resolves as a commit (`git rev-parse --verify "<arg>^{commit}"`) → **branch scope** with that commit as `BASE` — this is how `subagent-driven-development` invokes the skill (`review <MERGE_BASE>`). If it is neither, stop and say so.
- `BASE`: branch scope only — the commit argument if one was given, else `$(git merge-base main HEAD)`. Always validated with `git rev-parse --verify "$BASE^{commit}"`; if the block below prints `BASE invalid`, stop and ask the user for a base. Unused in path and codebase scope.
- `BRANCH`: `git branch --show-current`.
- `REPORT`: `docs/reviews/<BRANCH with / replaced by ->-<YYYY-MM-DD>.md`; path scope appends a slug of the first path (`...-<slug>.md`), codebase scope appends `-all`. If that file already exists, append `-2`, `-3`, … before `.md` — same-day reruns and all rounds get their own file, and `reviewer.sh` deletes its `--output` at startup, so an existing report must never be reused as the output path. Always repo-relative; `reviewer.sh` exits 1 on an absolute path. It is relative to the repo `reviewer.sh` works in, so run from the repo under review, or pass `--repo <that repo>` to `reviewer.sh`. Create `docs/reviews/` if it does not exist.
- `PLAN`, `SPEC`: the plan and the spec path from its header. Branch scope: the plan the user named or SDD’s `PLAN_FILE`, else the newest plan in `docs/plans/` (exclude reports and archives containing `.review.md`). Path and codebase scope: only a plan the user named, otherwise `none` — a set of files or a whole codebase is not the output of the newest plan, so never guess one. Either may be absent — send `none` rather than inventing a path.
- `LEDGER`: `.superpowers/sdd/<PLAN basename without .md>/progress.md`, when `PLAN` is a path and that file exists; otherwise `none`. This is the ledger `subagent-driven-development` keeps while it works through the plan.
- `Ledger lines:` the lines of `LEDGER` containing `minor (deferred)` (as subagent-driven-development writes it), `Ruling` or `parked`, matched case-insensitively — the findings the implementation loop deferred or ruled on, which this review is the last chance to catch. `none` when `LEDGER` is `none` or no line matches. Collect them with:

  ```bash
  PLAN="<PLAN, or empty>"
  LEDGER=""
  [ -n "$PLAN" ] && LEDGER=".superpowers/sdd/$(basename "$PLAN" .md)/progress.md"
  if [ -n "$LEDGER" ] && [ -f "$LEDGER" ]; then
    grep -iE 'minor \(deferred\)|ruling|parked' "$LEDGER" || echo none
  else
    echo none
  fi
  ```
- `ROUND`: 1.
- Locate the repo and the judge protocol: read `judge.md` from the `kickoff` skill directory (same repo, `skills/kickoff/judge.md`; locate the repo with the snippet in that file, replacing `kickoff` with `review`). Every fenced block below is one shell call: fill `SKILL_DIR` from this loaded skill's absolute base directory and run the locator in each call that uses `$SKILLS_REPO`. Read [the runtime adapter](../../references/runtime.md) for Codex command sessions and delegation.

Collect the inputs and the mode in one call. Substitute the real argument for the placeholder on the first line before running — a Bash tool call gets no positional arguments, so `$1` would always be empty:

```bash
SCOPE="<the skill argument, or empty string>"

BRANCH="$(git branch --show-current)"
DIRT="$(git status --porcelain -- . ':(exclude)docs/reviews' ':(exclude).context')"
if [ -n "$DIRT" ]; then MODE="report-only"; else MODE="full"; fi

BASE=""; KIND=""; SUFFIX=""
if [ -z "$SCOPE" ]; then
  KIND="branch"
elif [ "$SCOPE" = "all" ]; then
  KIND="codebase"; SUFFIX="-all"
elif [ -n "$(git ls-files -- $SCOPE)" ]; then
  KIND="paths"
  SUFFIX="-$(printf '%s' "${SCOPE%% *}" | tr -cs 'A-Za-z0-9' '-' | sed 's/^-//; s/-$//')"
elif git rev-parse --verify --quiet "$SCOPE^{commit}" >/dev/null; then
  KIND="branch"; BASE="$SCOPE"
else
  echo "SCOPE is neither tracked paths nor a commit: $SCOPE"; exit 1
fi

if [ "$KIND" = "branch" ]; then
  BASE="${BASE:-$(git merge-base main HEAD)}"
  git rev-parse --verify --quiet "$BASE^{commit}" >/dev/null || { echo "BASE invalid: $BASE"; exit 1; }
fi

mkdir -p docs/reviews
STEM="docs/reviews/$(printf '%s' "$BRANCH" | tr '/' '-')-$(date +%Y-%m-%d)$SUFFIX"
REPORT="$STEM.md"; N=2
while [ -e "$REPORT" ]; do REPORT="$STEM-$N.md"; N=$((N + 1)); done

echo "KIND=$KIND"
echo "BRANCH=$BRANCH"
echo "BASE=$BASE"
echo "REPORT=$REPORT"
echo "SUFFIX=$SUFFIX"
echo "MODE=$MODE"
if [ "$MODE" = "report-only" ]; then printf 'report-only because the working tree is dirty:\n%s\n' "$DIRT"; fi

if [ "$KIND" = "branch" ]; then
  git log --oneline "$BASE"..HEAD | head -50
  if [ "$MODE" = "full" ]; then
    echo "diff_lines=$(git diff "$BASE"..HEAD | grep -c '')"
  else
    echo "diff_lines=$(git diff "$BASE" | grep -c '')"
  fi
else
  FILELIST="$(mktemp "${TMPDIR:-/tmp}/review-files.XXXXXX")"
  if [ "$KIND" = "codebase" ]; then
    git grep -Il '' -- . \
      ':(exclude)vendor' ':(exclude)vendor-node' ':(exclude)node_modules' ':(exclude)docs/reviews' \
      ':(exclude).superpowers' ':(exclude).context' \
      ':(exclude)*package-lock.json' ':(exclude)*yarn.lock' ':(exclude)*pnpm-lock.yaml' \
      ':(exclude)*Cargo.lock' ':(exclude)*poetry.lock' ':(exclude)*composer.lock' \
      ':(exclude)*Gemfile.lock' ':(exclude)*go.sum' > "$FILELIST"
  else
    git grep -Il '' -- $SCOPE > "$FILELIST"
  fi
  echo "FILELIST=$FILELIST"
  echo "files=$(grep -c '' "$FILELIST")"
  echo "file_lines=$(while IFS= read -r f; do wc -l < "$f"; done < "$FILELIST" | awk '{s+=$1} END {print s+0}')"
fi
```

`git grep -Il ''` lists tracked text files only, so binaries never reach the prompt. Codebase scope additionally excludes vendored and generated material — `vendor/`, `vendor-node/`, `node_modules/`, `docs/reviews/`, `.superpowers/`, `.context/` and lockfiles — none of which is this repo's own code; path scope reviews exactly the paths the user named, with no exclusions.

Mode depends on the working tree, ignoring this skill's and the launcher's own artifacts (`docs/reviews/`, `.context/`) — a report left behind by an earlier run must not flip the next run into report-only:

- clean (`MODE=full`) → **full mode**: review, fix wave, re-review, hand-off.
- dirty (`MODE=report-only`) → **report-only mode**: in branch scope review `git diff BASE` (working tree including uncommitted changes), in path and codebase scope review the working-tree contents of the files, so the skill is usable mid-task; the report title says `(includes uncommitted changes)`; findings are still judged and printed as decision blocks, but no fix subagent is dispatched and nothing is committed. End with the report-only exit of section 4 (the fix list for the user to apply, the session close, the section-6 summary), then stop — no hand-off to `finishing-a-development-branch`.

The block prints the `git status --porcelain` lines that caused `MODE=report-only`; show them to the user so the mode is never a surprise.

## 1. Build the prompt

Save the reviewed artifact before edits each round (document copy or exact Git revision). On repeats skip the full artifact embedding step below. Retain paths and revision references for context. If the delta is unavailable, BLOCK and close the session via section 6.

Create a temp file outside the repo (under `$TMPDIR`) containing, in order:

1. The full text of `reviewer.md` from this skill's directory, verbatim. Then `TASK CONTRACT:` the goal, acceptance criteria and exclusions from kickoff, verbatim, in every round (from the plan header or spec, else the owner's request as worded, complete with its exclusions; for path and codebase scope the named scope goes in the `SCOPE:` line and the owner's request, its criteria and exclusions stay separate in the contract). The contract is fixed: a later round never rewrites it.
2. A 3–6 line summary, under a scope-appropriate header. Branch scope: `WHAT WAS IMPLEMENTED:`, written from the plan and `git log --oneline BASE..HEAD`. Path and codebase scope: `WHAT IS UNDER REVIEW:`, describing what the files under review are and what they are for — nothing was necessarily "implemented", so do not claim it was.
   Include relevant business rules and their sources from the task or kickoff chat when available, especially for bounded work without a spec. Preserve uncertainties. Use only a short summary, without private examples or a QA corpus. Omit this context when absent.
3. The scope block, one value per line, so the reviewer knows what it is looking at:

   ```
   BRANCH: <BRANCH>
   BASE: <BASE>
   SCOPE: <branch | paths <the paths as given> | all>
   MODE: <full | report-only …>
   ```

   - `BASE:` only in branch scope; omit the line entirely otherwise.
   - `MODE: full` in full mode.
   - In report-only mode, branch scope: `MODE: report-only — the diff is the working tree vs <BASE> and includes uncommitted changes; title the report "... (includes uncommitted changes)"`.
   - In report-only mode, path or codebase scope: `MODE: report-only — the files below are the working-tree versions and include uncommitted changes; title the report "... (includes uncommitted changes)"`.
4. `PLAN: <path>` and `SPEC: <path>` — `none` for either one that does not exist.
5. `Ledger lines:` the lines collected from `LEDGER` in section 0; `none` when `PLAN` is `none` or the plan has no ledger.
6. Round 1 only: The material under review, by scope. Every fence is longer than any backtick run in the content it wraps — use seven backticks unless the content contains a run of seven or more, then go longer still.
   - **Branch scope**: `DIFF:` followed by `git diff BASE..HEAD` (full mode) or `git diff BASE` (report-only mode) in a fence. If `diff_lines` from section 0 exceeds 6000, embed the `--stat` form instead plus the sentence `Run git diff <BASE>..HEAD yourself (full mode) or git diff <BASE> (report-only); it is too large to embed.` — name the command that produced the diff you would have embedded, so the reviewer reproduces the reviewed material and not a different one.
   - **Path and codebase scope**: `FILES:` followed by every path in `FILELIST`, each as a `### <path>` header and then that file's contents in a fence. If `file_lines` from section 0 exceeds 6000, embed the paths only (one per line, no contents) plus the sentence `Read these files yourself; they are too large to embed.`
7. On rounds 2 and 3: `Previous report:` followed by the immediately preceding report verbatim, curator rulings and deferred items. Include `FIX DELTA:` with the actual before/after diff from the preceding reviewed snapshot and a mapping to findings. Append `Verify fixes only and report only regressions caused by the fixes. Mark resolved, still active and unverified items separately.`
8. `Write the report to <REPORT>` on its own line — the last line of the file, in every round. Self-check before launching: `[ "$(tail -1 "$PROMPT")" = "Write the report to $REPORT" ] || echo "prompt malformed"`. If it prints `prompt malformed`, rebuild the prompt in this order and re-check; do not launch the reviewer.

Say nothing about models or reasoning effort in the prompt — the launcher pins those.

## 2. Launch the external reviewer

The reviewer is Codex in an Orca terminal opened beside this session — a visible tab the user can watch. `codex exec` is only the launcher's last resort: `reviewer.sh` itself falls back to it when Orca cannot start a Codex terminal, and says why on stderr. So launch only by running the block below as written: never run `codex`, `codex exec` or `orca terminal …` yourself, never write your own launcher, never skip the block because Orca "looks unavailable". In Claude Code run the block with `dangerouslyDisableSandbox: true` (the sandbox can cut Orca's local socket and Codex's network, which silently turns the review into `codex exec`) and `run_in_background: true` (the review outlives the Bash timeout; you are notified when it exits).

Substitute the real paths and round values for the placeholders before running:

```bash
SKILL_DIR="<absolute directory of the loaded review skill>"
SKILLS_REPO="$(cd -P "$SKILL_DIR/../.." 2>/dev/null && pwd -P)"
[ -f "$SKILL_DIR/SKILL.md" ] && [ -f "$SKILLS_REPO/scripts/typesafe-judge.mjs" ] || { echo "distro root not found for loaded skill: $SKILL_DIR" >&2; exit 2; }
[ -f "$SKILLS_REPO/scripts/reviewer.sh" ] || { echo "reviewer not found: SKILLS_REPO=$SKILLS_REPO" >&2; exit 2; }

PROMPT="<the temp prompt file from section 1>"
REPORT="<REPORT, repo-relative>"
ROUND="<1, 2 or 3>"
SUFFIX="<SUFFIX printed by section 0: empty in branch scope, -all in codebase scope, -<path slug> in path scope>"
BRANCH="$(git branch --show-current)"
# Keyed by branch and scope, never by the report: every run writes a new -N report,
# and the next review of the same scope must still find an interrupted one's terminal.
SESSION="$(git rev-parse --show-toplevel)/.context/review-$(printf '%s' "$BRANCH" | tr '/' '-')$SUFFIX-session"
echo "SESSION=$SESSION"
# Round 1 starts fresh: close an orphan left by an interrupted earlier review of this scope.
[ "$ROUND" = 1 ] && bash "$SKILLS_REPO/scripts/reviewer.sh" --close-session "$SESSION"
bash "$SKILLS_REPO/scripts/reviewer.sh" --prompt-file "$PROMPT" --output "$REPORT" --title review --timeout-min 20 --session-file "$SESSION"
echo "reviewer_exit=$?"
```

- `0`: report is at `REPORT`; note which path ran (`reviewer: orca` / `reviewer: codex-exec`). On `reviewer: codex-exec`, copy the `orca: …` stderr line into the section-6 summary as the reason the Orca terminal was not used; do not relaunch by hand.
- `3`: dispatch the fallback reviewer with the same prompt file content as its prompt and the instruction to write `REPORT`, and wait for it. Claude Code: `subagent_type` = `verus-reviewer` (`verus-skills:verus-reviewer` when installed as a plugin), unnamed, in the background, no `model` parameter. For Codex, follow [the runtime adapter](../../references/runtime.md): prepend the matching role body to the task prompt and dispatch in fresh context with the native subagent tool. On a host with no subagent tool at all, do not stop: perform the review yourself in this session following `reviewer.md` exactly, write `REPORT`, and state in the report header that it was produced by the fallback reviewer, not an independent second voice.
- `1`: fix the invocation; do not proceed. An Orca terminal that could not be closed is left recorded in the session file, and the section-6 close retries it.
- any other exit code (e.g. `127`): the launcher was not found or could not run — treat as `1`: fix the invocation, do not proceed.

### Commit the report

In full mode, commit the report as soon as it exists — every round, whether or not a fix wave follows, and before anything else reads the working tree:

```bash
REPORT="<REPORT, repo-relative>"
git add "$REPORT" && git commit -m "docs(review): $(basename "$REPORT" .md)"
```

That keeps the tree clean for the fix wave and stops an untracked report from pushing the next run into report-only. Never edit `REPORT` — it is only ever committed. In report-only mode nothing is committed; skip this step.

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
- `context`: a structured object — `goal` (what the branch delivers, one sentence), `decisions` (findings already triaged in this round), `facts` (the summary from step 1.2, the finding verbatim, the relevant spec or plan constraint, and the code excerpt the finding points at), `constraints` (the user's rules and the spec's hard limits), `consequences` (one entry per option id, each naming what concretely happens or breaks — file, behaviour, test — if that option is chosen; equal specificity and length for every id, no comparative or preference language). Facts only — a stranger reading `facts` alone must be able to pick.
- `recommended`: your pick. It is shown to the user and never sent to the judge.

Run the judge exactly as `judge.md` says. Accepted → record the decision; unaccepted → analyse the difference as `judge.md` says, then take your `recommended` option without asking, or the option a named missed fact shows to be right (that option goes to the fix list; record the recommendation, the fact and the choice), and ask only if significant uncertainty remains; record it the same way; any non-zero judge exit → document the outage and take the grounded safe recommendation as `judge.md` says. Print every decision block in chat as it happens.

`## Ledger triage` lines marked BLOCKS MERGE are treated as P1 findings and go through the same triage.

Findings in the Appendix are not acted on; leave them in the report.

## 4. Fix wave (full mode only)

Round 3 is triage only. Skip the fixes below, record decisions and deferred actions in the summary, then go to section 5. In rounds 1 and 2 apply at most one wave per round.

In report-only mode skip this section and section 5: print the fix list below as a checklist for the user to apply, close the reviewer session (the block at the start of section 6), escalate confirmed blockers with section 5’s evidence, give the section-6 summary (side-finding questions included, no hand-off), then stop. Nothing is committed in report-only mode.

The report is already committed by the step at the end of section 2, so the tree is clean here. Find the repo's test command, in this order: the plan's header, `CLAUDE.md` or `AGENTS.md`, then `package.json` scripts / `Makefile` targets / `pyproject.toml`. If none of them names one, say so in the hand-off and skip the suite rather than guessing.

Collect into one fix list the chosen action of every judged finding, whatever its option letter and whether the judge accepted it, it fell back to your recommendation, or the user chose it, plus every finding accepted without the judge. A "leave it as is" choice is recorded with the decisions but changes nothing in the code and stays off the list. If the list is empty, skip the fix wave and go on to recording the decisions. Otherwise dispatch ONE fix subagent — Claude Code: `subagent_type` = `verus-worker` (`verus-skills:verus-worker` when installed as a plugin), unnamed, in the background, no `model` parameter. For Codex, follow [the runtime adapter](../../references/runtime.md): prepend the matching role body to the task prompt and dispatch in fresh context with the native subagent tool. Give it the list, the spec path, the test command you found, the absolute path of the worktree under review and its branch, and the [owner questions rule](../../references/runtime.md#owner-questions) with its link (questions go to you, not to the owner), and the rules "work only in that worktree (`cd <worktree> && …`; before committing check `git -C <worktree> branch --show-current` prints the branch, otherwise commit nothing and report BLOCKED); fix all of them, run the full suite, commit as `fix(review): <summary>`; do not touch anything outside the findings, so no refactoring on the way; add a test only when a fix changes behavior or an important boundary, never one per finding, and never duplicating an existing test; do not amend or rebase existing commits". Include the task contract in its prompt. Apply [worker routing](../../references/runtime.md#worker-routing) before dispatching the fix worker. Wait for it. Verify the suite yourself with `verification-before-completion` before continuing.

If the suite is red after the fix wave, report the failing tests to the user, escalate any unresolved blockers per section 5, close the reviewer session (the block at the start of section 6) and stop — do not start another round and do not hand off to `finishing-a-development-branch`.

Then record the decisions. If `PLAN` is `none` — always the case in path and codebase scope unless the user named a plan — **skip the append and its commit entirely**: print the decision blocks in chat instead and go on to section 5. There is no file to write them to, and inventing one is out of scope.

Otherwise append to `PLAN`:

```
## Review decisions (round N)
<one decision block per judged finding, one "accepted without the judge: …" line per finding decided without it, a "Left as is: <finding> — <argument>" line for each finding the judge or the user chose to leave, and a "Side finding: …" line for each finding outside the task>
```

Then commit the plan change: `git add "<PLAN>" && git commit -m "docs(plan): apply review round N"`.

## 5. Decide the next step

Apply the [external review table](../../references/runtime.md#external-review-rounds) after every round. FINISH and BLOCK go to section 6 with that status. Before a BLOCK that comes from the limit is escalated, the curator decides on the one [post-limit fix](../../references/runtime.md#external-review-rounds) and its check; justification goes with the decisions.

The post-limit check also takes a fresh `REPORT` from that suffix loop, with `ROUND` = 3 and the same SESSION; it is committed like any round's report.

On REPEAT, save the previous path and compute a fresh `REPORT` with the suffix loop in section 0. Collect the fix diff since the previous reviewed revision, excluding generated reports and decision logs. Increment `ROUND` and repeat sections 1–5 with the same SESSION. Commit each report per section 2. On either findings-driven re-review, the Claude fallback reviewer in section 2 uses `model` = `sonnet` (the exception to its initial dispatch).

## 6. Hand off

First close this review's reviewer session:

```bash
SKILL_DIR="<absolute directory of the loaded review skill>"
SKILLS_REPO="$(cd -P "$SKILL_DIR/../.." 2>/dev/null && pwd -P)"
[ -f "$SKILL_DIR/SKILL.md" ] && [ -f "$SKILLS_REPO/scripts/typesafe-judge.mjs" ] || { echo "distro root not found for loaded skill: $SKILL_DIR" >&2; exit 2; }
SESSION="<the SESSION printed by section 2>"
bash "$SKILLS_REPO/scripts/reviewer.sh" --close-session "$SESSION"
```

Report to the user: scope reviewed, rounds run, reviewer path used, findings fixed/rejected/asked, path of every report written, suite status, and **Not verified and why** — the last report's section of that name, plus anything this session did not check (a suite not run, a reviewer path that fell back, a fix wave not re-reviewed). Include any round-3 decisions. Branch scope in full mode hands the side findings on to `finishing-a-development-branch`, whose final report asks the questions. Every other ending (path scope, codebase scope, report-only mode, BLOCK) ends this report with them: if the review turned up useful side findings, the short `Завести задачу на <subject>?` questions from [task contract and scope](../../references/runtime.md#task-contract-and-scope), with no waiting, no needs-you and no issue created without the owner's yes.

Before any hand-off, check all rounds. A confirmed P0/P1 at confidence 7+ deferred or left in place means BLOCK. A blocker fix made after the last review or never verified by a subsequent reviewer also means BLOCK. Neither a green suite nor approval alone counts as verification; the post-limit check does.

On BLOCK, escalate with the evidence required by section 5 and stop before any hand-off. Only FINISH continues below.

In branch scope and full mode, then say: "Review done. Using `finishing-a-development-branch`." and invoke `finishing-a-development-branch` (`verus-skills:finishing-a-development-branch` when installed as a plugin). Path scope, codebase scope and report-only mode end with the summary — there is no branch to finish.

## Rules

- Never edit `REPORT`; it is the reviewer's artifact. Decisions go into the plan, fixes go into code.
- Each round writes its own report file; an existing report is never reused as `--output`.
- In full mode every round commits its report as soon as the launcher returns, fix wave or not.
- `PLAN`/`SPEC` and the ledger are branch-scope inputs; in path and codebase scope they are `none` unless the user named a plan, and the plan append is then skipped.
- Exactly one fix subagent per nonempty wave; never one per finding.
- Report-only mode never commits, never dispatches a fix subagent, never hands off.
- Path and codebase scope never hand off to `finishing-a-development-branch`.
- At most two fix waves and three rounds for this stage, plus at most one post-limit fix and check; a subtask or restart never resets them. Only confirmed in-scope P0/P1 block; P2/P3 and side findings never start a round. In rounds 1 and 2, residual P2/P3 are listed as deferred in the plan section above, so `finishing-a-development-branch` can show them.
- Whenever this skill stops — hand-off, a stop after any round, report-only mode, a red suite — first run `reviewer.sh --close-session "$SESSION"` (section 6), so review terminals never pile up.
