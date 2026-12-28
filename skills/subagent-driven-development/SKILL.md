---
name: subagent-driven-development
description: Use when executing implementation plans with independent tasks in the current session
---

# Subagent-Driven Development

Execute plan by dispatching a fresh implementer subagent per task, a task review (spec compliance + code quality) after each, and a broad whole-branch review at the end.

**Why subagents:** You delegate tasks to specialized agents with isolated context. By precisely crafting their instructions and context, you ensure they stay focused and succeed at their task. They should never inherit your session's context or history — you construct exactly what they need. This also preserves your own context for coordination work.

**Core principle:** Fresh subagent per task + task review (spec + quality) + broad final review = high quality, fast iteration

**Narration:** between tool calls, narrate at most one short line — the
ledger and the tool results carry the record.

**Continuous execution:** Do not pause to check in with your human partner between tasks. Execute all tasks from the plan without stopping. The only reasons to stop are those named below, or all tasks complete. "Should I continue?" prompts and progress summaries waste their time — they asked you to execute the plan, so execute it.

**Rulings, not stalls.** A running plan does not wait on a human. Conflicts,
ambiguities, plan defects, an iteration cap you would have asked to exceed (spending limits are the owner's) — decide
them under the [owner questions rule](../../references/runtime.md#owner-questions). The spec is the binding authority, the plan is its argument, and your
judgment settles what neither answers. Record every decision in the ledger as
`Ruling: <what you decided> — <why> — <what it costs if wrong>`, and keep
going. A wrong ruling costs rework your human partner can see and undo; a
session parked on a question costs their whole day and buys nothing.

Only these stop you: an irreversible or destructive
operation; a security-sensitive action that grants or changes access (a local
security fix inside the task is not one); money or spending in a real financial
operation; scope expansion; an approval separately
stipulated; a side effect outside this worktree
that norms say you ask about first (a merge, a push to a shared branch, a
publish); and a plan so broken that every path forward is a guess. For those,
stop and ask, unless the assignment or an earlier decision already permits it
within the same bounds.

Creating, using and deleting your own disposable local test resources (a temporary database, container, schema or synthetic records) is neither an irreversible or destructive operation nor an outside side effect: do it without asking, under [local acceptance](../../references/runtime.md#local-acceptance). Shared environments, other people's or real data, payments, paid resources, external sends, merges and rollouts stay behind the stops above, and mandatory stand acceptance is never replaced by a local run.

When the plan or the owner assigns acceptance on a test stand, booking a free stand the project's regular way, rolling out the branch under test, creating marked synthetic data and running and repeating the API/UI checks are not stops either: do them without asking, under [stand acceptance](../../references/runtime.md#stand-acceptance), and put that rule's text in the prompt of every implementer and fixer whose task includes it. Project rules and independent acceptance stay. Someone else's booking or data, real payments, external sends, shared infrastructure, production and merging a PR stay behind the stops above. If an implementer reports a lost booking, it has stopped writing: take over the safe cleanup yourself, only of what it created, and verify it.

## When to Use

<<<<<<< ours
Use for a reviewed plan with independent tasks. This is the distro's delegated execution path. For illustrative flow diagrams and a worked
example, see [workflow-examples.md](workflow-examples.md); the rules below
are the execution contract.
=======
```dot
digraph when_to_use {
    "Have implementation plan?" [shape=diamond];
    "Tasks mostly independent?" [shape=diamond];
    "Partner chose inline, or no subagent tool?" [shape=diamond];
    "subagent-driven-development" [shape=box];
    "executing-plans" [shape=box];
    "Manual execution or brainstorm first" [shape=box];

    "Have implementation plan?" -> "Tasks mostly independent?" [label="yes"];
    "Have implementation plan?" -> "Manual execution or brainstorm first" [label="no"];
    "Tasks mostly independent?" -> "Partner chose inline, or no subagent tool?" [label="yes"];
    "Tasks mostly independent?" -> "Manual execution or brainstorm first" [label="no - tightly coupled"];
    "Partner chose inline, or no subagent tool?" -> "executing-plans" [label="yes"];
    "Partner chose inline, or no subagent tool?" -> "subagent-driven-development" [label="no"];
}
```

**vs. Executing Plans (inline):**
- Fresh subagent per task (no context pollution) instead of one context doing every task
- Review after each task (spec compliance + code quality) instead of only at the end
- Costs a fresh context per task and per review; inline costs one context plus one final reviewer
- Both run in this session, share the same plan workspace and ledger, and never pause between tasks

## The Process

```dot
digraph process {
    rankdir=TB;

    subgraph cluster_per_task {
        label="Per Task";
        "Dispatch implementer subagent (./implementer-prompt.md)" [shape=box];
        "Implementer asks questions?" [shape=diamond];
        "Answer questions, provide context" [shape=box];
        "Implementer implements, tests, commits, self-reviews" [shape=box];
        "Generate review package, dispatch task reviewer (./task-reviewer-prompt.md)" [shape=box];
        "Spec ✅ and quality approved?" [shape=diamond];
        "Fix loop: read references/fix-loop.md before every round" [shape=box];
        "Append completion to ledger, mark todo complete" [shape=box];
    }

    "Setup: worktree, ledger check, read plan, pre-flight review" [shape=box];
    "More tasks remain?" [shape=diamond];
    "Final review and finish: read references/final-review.md" [shape=box];
    "Final review clean: delete this plan's workspace" [shape=box];
    "Use superpowers:finishing-a-development-branch" [shape=box style=filled fillcolor=lightgreen];

    "Setup: worktree, ledger check, read plan, pre-flight review" -> "Dispatch implementer subagent (./implementer-prompt.md)";
    "Dispatch implementer subagent (./implementer-prompt.md)" -> "Implementer asks questions?";
    "Implementer asks questions?" -> "Answer questions, provide context" [label="yes"];
    "Answer questions, provide context" -> "Implementer implements, tests, commits, self-reviews";
    "Implementer asks questions?" -> "Implementer implements, tests, commits, self-reviews" [label="no"];
    "Implementer implements, tests, commits, self-reviews" -> "Generate review package, dispatch task reviewer (./task-reviewer-prompt.md)";
    "Generate review package, dispatch task reviewer (./task-reviewer-prompt.md)" -> "Spec ✅ and quality approved?";
    "Spec ✅ and quality approved?" -> "Append completion to ledger, mark todo complete" [label="yes"];
    "Spec ✅ and quality approved?" -> "Fix loop: read references/fix-loop.md before every round" [label="no"];
    "Fix loop: read references/fix-loop.md before every round" -> "Append completion to ledger, mark todo complete" [label="addressed, or parked at the cap"];
    "Append completion to ledger, mark todo complete" -> "More tasks remain?";
    "More tasks remain?" -> "Dispatch implementer subagent (./implementer-prompt.md)" [label="yes"];
    "More tasks remain?" -> "Final review and finish: read references/final-review.md" [label="no"];
    "Final review and finish: read references/final-review.md" -> "Final review clean: delete this plan's workspace";
    "Final review clean: delete this plan's workspace" -> "Use superpowers:finishing-a-development-branch";
}
```
>>>>>>> upstream

## Setup

Resolve this loaded skill's physical directory as `SDD_DIR`. Run its
helpers as `bash "$SDD_DIR/scripts/<helper>" …` from the target worktree;
`bash scripts/…` below is shorthand for that absolute resource path.
Read [the runtime adapter](../../references/runtime.md) before delegation.

Work in an Orca worktree: the current checkout, or one made with
`orca worktree create --no-parent` when the session runs in the main
checkout. An extra branch spawned from an Orca worktree is made with
`orca worktree create --parent-worktree current`, so Orca nests it under
the task's workspace instead of beside it. Never `git worktree add` by hand. Set `WORKTREE` to the absolute path of the
branch's worktree and `BRANCH` to its branch. If `WORKTREE` is not the
session's directory, run every command of this skill with
`cd "$WORKTREE" && …`, and fill `[WORKTREE]`/`[BRANCH]` in every implementer
prompt — subagents start in the session's directory, not in the worktree.
Never start implementation on a main/master branch without your human
partner's explicit consent.

Before you dispatch Task 1, read
[references/branch-guard.md](references/branch-guard.md) and follow it.

Conversation memory does not survive compaction. In real sessions,
controllers that lost their place have re-dispatched entire completed task
sequences — the single most expensive failure observed. Track progress in
a ledger file, not only in todos.

- Each plan owns a workspace: at skill start, run this skill's
  `bash scripts/sdd-workspace PLAN_FILE` by its absolute path, from the
  working tree you're executing in — it prints the plan's git-ignored
  directory (under `<repo-root>/.superpowers/sdd/`), home to
  every artifact for THIS plan: ledger, briefs, reports, review packages.
  Another plan's directory is never yours to read or write.
<<<<<<< ours
- Check for this plan's ledger at `<workspace>/progress.md`. If its first
  line names your plan file, tasks with a `Task <N>: complete` line are DONE
  — do not re-dispatch them; resume at the first task without one. A task
  whose last line is a fix round is mid-loop: resume it at the re-review or,
  if the fix round already has its re-review, at the breaker. A ledger whose first line names a different plan file — or a stray
  ledger at the old flat path `.superpowers/sdd/progress.md` — is another
  plan's progress: leave it in place and start your own, fresh.
=======
- Check for this plan's ledger at `<workspace>/progress.md`. If one exists,
  read [references/resuming.md](references/resuming.md) before anything
  else: it says whose ledger it is and where to resume.
>>>>>>> upstream
- Create the ledger with its identity as the first line:
  `# SDD ledger — plan: <plan file path>`.
- The ledger is your recovery map: the commits it names exist in git even
  when your context no longer remembers creating them. After compaction,
  trust the ledger and `git log` over your own recollection.
- `git clean -fdx` will destroy the workspace (it's git-ignored scratch); if
  that happens, recover the completed tasks from `git log`. Rulings and
  deferred minors are not in git: they are lost.

Read the plan once, note its context, its task contract (goal, acceptance
criteria, exclusions; see [task contract and scope](../../references/runtime.md#task-contract-and-scope))
and Global Constraints, and create a todo per task. Scope grows only on the
owner's direct request, never by a ruling of yours. If the plan names a Spec, read that too: the spec is the
authority the plan argues from, and conflicts inside the plan resolve
against it. A plan with no reachable spec gets a ledger note saying so —
rulings made without one are provisional.
A plan or spec longer than ~100 lines: when the `doc-section` skill is
installed, take its outline first (`md_section.py FILE --outline`) and read
what you need by heading (`md_section.py FILE "Task N" --with-header`).

Before dispatching Task 1, read [references/preflight.md](references/preflight.md)
and run the conflict scan it describes. Its table and rulings go in the
ledger.

## Model Selection

Before dispatching, read [the runtime adapter](../../references/runtime.md).
Role bodies in `agents/verus-*.md` are shared by both hosts:

- Claude Code: implementers use `verus-worker` (`verus-skills:verus-worker` when installed as a plugin); task reviewers and re-reviewers use `verus-reviewer` (`verus-skills:verus-reviewer` when installed as a plugin), each as `subagent_type`. Defaults come from `config/models.json`: workers run on Sonnet at high effort, reviewers on Opus. Apply [worker routing](../../references/runtime.md#worker-routing) before dispatch. Haiku and Fable never implement code.
- Codex: prepend the role file body to the prompt and use `spawn_agent`
  with fresh context where supported (`fork_turns="none"`). Do not pass
  model/effort overrides unless requested; Codex host defaults apply.
  `config/models.json` subagent tiers configure Claude, not Codex.

In Claude Code use background subagents without the teammate `name`.
In Codex supply a required task label when the tool needs one. Collect
reports by agent ID; for fixes resume the implementer by that ID using
the host's follow-up/resume tool. Release finished agents when supported
after their review/fix cycle is settled.

## The Task Loop

**Small same-shape work:** when the plan lists several small edits of the
same kind across files, read [references/batching.md](references/batching.md)
before dispatching them.

Everything you paste into a dispatch prompt — and everything a subagent
prints back — stays resident in your context for the rest of the session
and is re-read on every later turn. Hand artifacts over as files.

**Waiting on dispatched subagents:** never poll a wait interface with
short timeouts, and never sit in one silent, open-ended wait either.
While you have local work — ledger updates, packaging the next review,
reading reports — keep working; child results arrive on their own.
When you are genuinely idle, wait in bounded stretches (up to 60 seconds, or less when your host requires), and between stretches post one
line of status and reconcile your live children: list them, and chase
any that finished without reporting. A bounded stretch keeps nearly
all of a long wait's efficiency while guaranteeing a stuck or lost
child is noticed within minutes, not at the end of the session.

### 1. Dispatch the implementer

Record BASE (`git rev-parse HEAD`) before dispatching — the review package
and fix-round diffs need it.

- **Task brief:** before dispatching an implementer, run this skill's
<<<<<<< ours
  `bash scripts/task-brief PLAN_FILE N` — it extracts the task's text to a
=======
  `bash scripts/task-brief PLAN_FILE N` by its absolute path, from the
  working tree you're executing in — it writes the plan header (whose
  Global Constraints bind every task) and the task's full text to a
>>>>>>> upstream
  uniquely named file and prints the path. Compose the dispatch so the
  brief stays the single source of
  requirements. **A brief is capped at ~10 KB:** every subagent of the task
  reads it, and a 52 KB brief read by seven of them is 360 KB of tokens.
  Over the cap the script writes a pointer brief — the task's intro and one
  line per step with its line range in the plan — and readers open only the
  sections they need. Never write a brief by hand, and never paste plan
  text into a brief or a dispatch — except the task contract, a few lines that
  every implementer and reviewer gets verbatim — point at the plan file and line range.
  Your dispatch should contain: (1) one line on where this
  task fits in the project; (2) the brief path, introduced as "read this
  first — it is your requirements, with the exact values to use verbatim";
  (3) interfaces and decisions from earlier tasks that the brief cannot
  know; (4) your resolution of any ambiguity you noticed in the brief;
  (5) the report-file path and report contract; (6) the task contract. Exact values (numbers,
  magic strings, signatures, test cases) appear only in the brief. Never
  make a subagent read the whole plan file.
- **Report file:** name the implementer's report file after the brief
  (brief `…/task-N-brief.md` → report `…/task-N-report.md`) and put it in
  the dispatch prompt. The implementer writes the full report there and
  returns only status, commits, a one-line test summary, and concerns.
- A dispatch prompt describes one task, not the session's history. Do not
  paste accumulated prior-task summaries ("state after Tasks 1-3") into
  later dispatches — a real session's dispatch hit 42k chars of which 99%
  was pasted history. A fresh subagent needs its task, the interfaces it
  touches, and the global constraints. Nothing else.
- The dispatch carries the no-subagents contract (it is in the
  implementer template): the implementer never dispatches subagents —
  not helpers, and never a reviewer. Review arrives from you, after the
  report. In real sessions, every reviewer a worker spawned duplicated
  the task review the controller dispatched anyway — a full extra
  review seat per task.
- If an earlier task parked a finding in the area this task touches, carry
  a pointer to that ledger entry in the dispatch.
- Record the implementer's agent identity from the dispatch result —
  the fix round resumes this agent.
- Run implementers one at a time by default. Dispatch tasks in parallel only when they are independent (no shared files, no interface one needs from the other) and never more than 3 implementers at once. Give each its own file list and tell it to commit only those paths (`git commit -- <paths>`; no `git add -A`, stash or reset) and to run only its own tests; the full suite runs once per batch, from the controller. Their commits interleave in the history, so review each task with `review-package --commits` on that task's own commits. A task that depends on a running one waits for it.

Template: [implementer-prompt.md](implementer-prompt.md)

### 2. Handle the report

Before handling the status, read **Side findings** in every report, including docs-only and fix reports: ledger each as `Task <N>: side finding (not fixed): <one-liner> — <consequence>`, and show any `CRITICAL side finding:` line to the owner in chat at once, without waiting.

Implementer subagents report one of four statuses. Handle each appropriately:

<<<<<<< ours
Every report has a **Not verified and why** part. A report without it is incomplete: send it back and wait for the part before going on. Read the part first: an item that decides whether the task is correct (a test not run, a path nothing covers) is closed — by you, with the check — before review; the rest goes into the ledger as `Not verified:` lines for the final summary.

**DONE:** Generate the review package (`bash scripts/review-package PLAN_FILE BASE HEAD`, from this skill's directory — it prints the unique file path it wrote; BASE is the commit you recorded before dispatching the implementer — never `HEAD~1`, which silently drops all but the last commit of a multi-commit task), then dispatch the task reviewer with the printed path — unless the printed line ends in `docs-only` (see step 3).

**DONE_WITH_CONCERNS:** The implementer completed the work but flagged doubts. Read the concerns before proceeding. If the concerns are about correctness or scope, address them before review. If they're observations (e.g., "this file is getting large"), note them and proceed to review.

**NEEDS_CONTEXT:** The implementer needs information that wasn't provided. Provide the missing context and re-dispatch. A `CRITICAL side finding:` line is not a question: show it to the owner at once, then resume the implementer.

**BLOCKED:** The implementer cannot complete the task. Assess the blocker:
1. If it's a context problem, provide more context and re-dispatch with the same model
2. If the task requires more reasoning, re-dispatch a fresh implementer with a sharper brief, following the same routing policy; if that one is BLOCKED too, stop and hand the task to your coordinator or the owner (ledger `Task <N>: escalated — <why>`)
3. If the task is too large, break it into smaller pieces
4. If the plan itself is wrong, rule on the correction, ledger it, and re-dispatch with the ruling carried in the dispatch

**Never** ignore an escalation or force the same implementer to retry without changes. If the implementer said it's stuck, something needs to change.
=======
**DONE:** Generate the review package (`bash scripts/review-package PLAN_FILE BASE HEAD` by its absolute path, from the working tree you're executing in — it prints the unique file path it wrote; BASE is the commit you recorded before dispatching the implementer — never `HEAD~1`, which silently drops all but the last commit of a multi-commit task), then dispatch the task reviewer with the printed path.

**Any other status** (DONE_WITH_CONCERNS, NEEDS_CONTEXT, BLOCKED): read
[references/handling-reports.md](references/handling-reports.md) and follow
it, every time you get one.
>>>>>>> upstream

If the implementer asks questions — before starting or mid-task — answer
clearly and completely, provide additional context if needed, and don't
rush it into implementation.

### 3. Review the task

Per-task reviews are task-scoped gates. The broad review happens once, at the
final whole-branch review. Never skip the task review of a task that changes
code, scripts or config, and never accept a
report missing either verdict — spec compliance AND task quality are both
required. Implementer self-review never replaces the task review; both are
needed.

- **Docs-only tasks skip the task review.** When the review package's
  printed line ends in `docs-only` (every changed path is `.md`, `.mdx`,
  `.markdown`, `.rst` or `.adoc` — no code, no scripts, no config), do not
  dispatch a reviewer: the branch-level `review` covers it. Ledger it as
  `Task <N>: complete (commits <base7>..<head7>, docs-only, no task review)`.
- Hand the reviewer its diff as a file: run this skill's
<<<<<<< ours
  `bash scripts/review-package PLAN_FILE BASE HEAD` and pass the reviewer the file path
  it prints (or, without bash: `git log --oneline`, `git diff --stat`,
  and `git diff` for the range, redirected to one uniquely named
=======
  `bash scripts/review-package PLAN_FILE BASE HEAD` by its absolute path, from
  the working tree you're executing in, and pass the reviewer the file path
  it prints (or, without bash: `git log`, `git diff --stat`,
  and `git diff -U10` for the range, redirected to one uniquely named
>>>>>>> upstream
  file). The output never enters your own context, and the reviewer sees
  the commit list, stat summary, and the changed hunks in one Read
  call — hunks, not whole files and not the whole branch. Use the BASE you
  recorded before dispatching the implementer —
  never `HEAD~1`, which silently truncates multi-commit tasks. When other
  tasks' commits are interleaved in BASE..HEAD, add
  `--commits <sha>,<sha>` with the commits the implementer reported, so
  the package holds this task's commits only. Never
  dispatch a task reviewer without a diff file.
- **Reviewer inputs:** the task reviewer gets three paths — the same brief
  file, the report file, and the review package — plus the task contract
  and the global constraints that bind the task.
- The global-constraints block you hand the reviewer is its attention
  lens. Copy the binding requirements verbatim from the plan's Global
  Constraints section or the spec: exact values, exact formats, and the
  stated relationships between components ("same layout as X", "matches
  Y"). The reviewer's template already carries the process rules (YAGNI,
  test hygiene, review method) — the constraints block is for what THIS
  project's spec demands.
- Do not add open-ended directives like "check all uses" or "run race tests
  if useful" without a concrete, task-specific reason
- Do not ask a reviewer to re-run tests the implementer already ran on the
  same code — the implementer's report carries the test evidence
- Do not pre-judge findings for the reviewer — never instruct a reviewer to
  ignore or not flag a specific issue. If you believe a finding would be a
  false positive, let the reviewer raise it and adjudicate it in the review
  loop. If the prompt you are writing contains "do not flag," "don't treat X
  as a defect," "at most Minor," or "the plan chose" — stop: you are
  pre-judging, usually to spare yourself a review loop.
If the reviewer reports "⚠️ Cannot verify from diff" items, read
[references/cannot-verify.md](references/cannot-verify.md) before you mark
the task complete.

Template: [task-reviewer-prompt.md](task-reviewer-prompt.md)

### 4. The fix loop

The loop triggers when the review reports spec ❌, any Critical or Important
finding, or a ⚠️ item you confirmed as a real gap.

<<<<<<< ours
Before the loop starts, three routes leave it immediately:

- Only a finding linked to the contract enters the loop: a regression this task
  introduced, or the minimum an acceptance criterion needs, with a concrete
  scenario and consequence. Check the link before choosing the fix, even when
  only one fix exists. Anything else is a side finding: ledger it as
  `Task <N>: side finding (not fixed): <one-liner> — <consequence>`, fix
  nothing on the way, and show a critical one (loss of data or money, a
  security hole, an outage) to the owner in chat at once without waiting.
- Record Minor findings in the progress ledger as you go
  (`Task <N>: minor (deferred): <one-liner>`), and point the final
  whole-branch review at that list so it can triage which must be fixed
  before merge. A roll-up nobody reads is a silent discard. Minor findings
  never enter the loop.
- A finding labeled plan-mandated — or any finding that conflicts with
  what the plan's text requires — is yours to rule on: weigh the finding
  against the plan text, decide with the spec as the binding authority, and
  ledger the ruling before you act on it. Do not dismiss the finding because
  the plan mandates it, and do not dispatch a fix that contradicts the plan
  without a recorded ruling.
Everything else linked to the contract enters the loop. A fix round is one fix dispatch plus one
scoped re-review. **One round per task** (owner decision 2026-12-03: at most
one review and one re-review per task):

**The fix round — resume the original implementer.** Send it the open findings
verbatim. Its context is intact: it knows the task, the code, and its own
choices. If your harness cannot send another message to a live subagent,
dispatch a fresh implementer carrying the brief path, the report-file path,
and the findings — the report file is the persistent memory either way. Apply [worker routing](../../references/runtime.md#worker-routing) for fresh starts.

**The implementer:** fixes only the named findings (no refactoring on the way, a test only where the fix changes behavior or an important boundary, never one per finding), re-runs the tests covering the amended code,
appends its fix report to the same report file under a `## Fix round 1`
heading, and returns the short contract.
Before dispatching the re-reviewer, confirm
the fix report contains the covering tests, the command run, and the
output; dispatch the re-review once all three are present. Name the
covering test files in the fix message — a one-line fix does not need the
whole suite.

**The re-review is scoped and runs on Sonnet.** Run `bash scripts/review-package PLAN_FILE FIX_BASE HEAD`
where FIX_BASE is the head the previous review saw (with `--commits` and
the fix commits when other tasks' commits are interleaved), and dispatch
[re-review-prompt.md](re-review-prompt.md) with the findings list, the
printed diff path, and the report file, of which it reads only the latest
`## Fix round` section. Pass `model` = `sonnet` on this dispatch: the fixes
are findings-driven edits, not a change of architecture, and a verdict on
them does not need Opus. Keep the default Opus (no `model` parameter) only
when the fix round changed the architecture or an interface other tasks
build on. It does not re-read the brief or the first review
package: the findings carry what it verifies. The re-reviewer verdicts
each finding ADDRESSED or NOT ADDRESSED and flags new breakage in the fix
diff only. New Critical/Important breakage in the fix diff joins the open
findings list. Out-of-scope observations go to the ledger as side findings
(critical ones to the owner at once) — they never extend the loop.

**After the round,** append to the ledger:
`Task <N>: fix round 1/1 (<X> addressed, <Y> open — <finding one-liners>; commits <a7>..<b7>)`

Never fix findings yourself in the controller session — your context stays
clean for coordination, and controller fixes skip review.

**The breaker.** There is no second review round. The one exception, by the
curator's decision: a confirmed blocker (Critical, or Important that fails an
acceptance criterion) still open here may get one additional targeted fix and
its scoped check, once per task, with the justification in the ledger, as in the
[owner questions rule](../../references/runtime.md#owner-questions). Such a
blocker is never dropped: fixed and checked, or listed for the final review
and the report. When the re-review leaves
findings open, stop dispatching: no third review, no second fix, no «until the
reviewer is satisfied». Adjudicate each open finding yourself — you hold the plan and
the cross-task context the reviewer lacks:

- **The reviewer is wrong, or the point is contestable:** park it —
  `Task <N>: parked — <finding> — Ruling: <why the code stands>`. The final
  review sees both sides.
- **Real, but nothing downstream builds on it:** park it the same way, with
  a ruling that says it's real and deferred.
- **Real and load-bearing** — a later task builds on it, or it reveals a
  plan defect: rule on the smallest change that unblocks the dependent work,
  ledger it as `Task <N>: Ruling: <finding> — <what you decided and why>`,
  and carry it into the next task's dispatch. Parking a structural failure
  silently lets every dependent task build on it. Stop only when the defect
  leaves every path forward a guess.

Adjudicate only after the re-review. Adjudicating earlier to end a loop is
pre-judging with a different name. Every adjudication is a ledger entry —
a silent discard is forbidden. Whatever stays open after the re-review —
parked, ruled or deferred — is listed in your final report to the coordinator
or owner (see "Rulings I made"), who decides what happens to it.
=======
When it triggers, read [references/fix-loop.md](references/fix-loop.md) and
follow it. Read it again before every round, even if you read it earlier in
this session: it holds the round cap, the breaker, and the ledger line each
round writes, and your memory of it does not survive compaction.
>>>>>>> upstream

### 5. Complete the task

When the review comes back clean — or every open finding is parked with a
ruling after the re-review — append the completion line to the ledger in the same
message as your other bookkeeping:

- `Task <N>: complete (commits <base7>..<head7>, review clean)`
- `Task <N>: complete (commits <base7>..<head7>, <K> parked)` after a
  tripped breaker

Then mark the todo complete and move on. Never move to the next task while
the review has open Critical/Important issues that are neither fixed nor
parked-with-ruling after the re-review.

## Final Review

<<<<<<< ours
The final whole-branch review is done by an external reviewer through the
`review` skill. After the last task:

1. Run `scripts/review-package PLAN_FILE MERGE_BASE HEAD` (MERGE_BASE = `git merge-base main HEAD`) so the package exists for reference.
2. Invoke the `review` (`verus-skills:review` when installed as a plugin) skill with the merge base: `review <MERGE_BASE>`. Also pass `PLAN_FILE` as `PLAN` in the invocation context. The external review skill owns its round limit, fix waves and escalation. It reads this plan's ledger itself, from `.superpowers/sdd/<plan basename without .md>/progress.md`, and sends the reviewer every `Minor (deferred)`, `Ruling` and `parked` line — so leave those lines in the ledger rather than summarising them into the invocation.
3. `review` hands off to `finishing-a-development-branch` (`verus-skills:finishing-a-development-branch` when installed as a plugin) itself in branch scope and full mode. On BLOCK, report-only mode, a red suite or any other exit without hand-off, stop. Preserve the ledger and report the reason. Never start finishing yourself.

## Finish

Before you delete anything, collect every ledger line containing `Ruling:` —
preflight rulings, parked findings, breaker adjudications, all of them — into
your final message under "Rulings I made", in the order you made them, each
with what it costs if wrong. The list is exhaustive: if the ledger holds a
ruling, the list holds it. That list is the only place the decisions you
took on your human partner's behalf reach them — they read it and rework
whatever you got wrong. A ruling that dies with the workspace was a decision
made in secret.

Your final message also carries **Not verified and why**: the `Not verified:`
ledger lines, plus what the final review's report lists under its own
"Not verified and why", merged and deduplicated, each with the reason. Do
not claim a check that no run in this session backs.

The last part of that message, only when the ledger holds useful `side finding` lines, is the short
`Завести задачу на <subject>?` questions of the [task contract rules](../../references/runtime.md#task-contract-and-scope): skip trivia, never wait for an answer, no needs-you, no issue created without the owner's yes. When this run goes on to `finishing-a-development-branch`, print them once, in its final report.

When the final whole-branch review is clean and its fixes are merged,
delete this plan's workspace with this skill's
`bash scripts/sdd-workspace --remove PLAN_FILE` — the git history is
the record now. Never put `rm` in a command for it: permission settings
often deny `rm`, and a denial drops the whole compound command. The script
removes this plan's directory only; sibling directories belong to other
plans.

`review` invokes `finishing-a-development-branch` (`verus-skills:finishing-a-development-branch` when installed as a plugin) itself. Never bypass its stop.
=======
When every task is complete, read
[references/final-review.md](references/final-review.md) and follow it. It
covers the whole-branch review, its single fix wave, and how you finish.
>>>>>>> upstream

## Common Rationalizations

| Excuse | Reality |
|--------|---------|
| "Close enough on spec compliance" | Reviewer found spec gaps = not done. Fix, or adjudicate after the one re-review — those are the only exits. |
| "I'll fix it myself, dispatching is overhead" | Controller fixes pollute your context and skip review. Resume the implementer. |
| "One more round will converge" | There is one fix round and one re-review per task (plus the curator's single post-limit fix for a confirmed blocker). Past it, rounds don't converge — the failure is structural. Adjudicate and route to the coordinator/owner. |
| "The reviewer will just find something new anyway" | Scoped re-reviews verify fixes; they cannot wander. New findings on untouched code go to the ledger, not the loop. |
| "This finding is obviously wrong, I'll drop it" | You adjudicate only after the re-review, and every ruling is a ledger entry. Silent discards are forbidden. |
| "The fix was small, skip the re-review" | Unreviewed fixes are how regressions land. Every fix round ends with a scoped re-review (on Sonnet). |
| "Reviews slow the loop down" | The loop without reviews is just unverified churn. Reviews are the loop's brakes and steering. |
| "Ledger bookkeeping is overhead" | The ledger is what survives compaction. Controllers without one have re-dispatched entire completed task sequences. |
| "While I am here, I will fix that neighbouring bug or tidy this module" | Not in the contract. Ledger it as a side finding; a critical one goes to the owner at once. |
| "The implementer spawned its own reviewer — free extra assurance" | It's a duplicate seat reviewing the same diff; the task review is the gate. A worker-spawned reviewer is a defect to flag, not rigor. |
