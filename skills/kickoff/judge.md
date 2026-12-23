# Judging a multiple-choice question with TypeSafe

Use this for an ambiguous question with 2–6 concrete options, under the [owner questions rule](../../references/runtime.md#owner-questions): look first at the assignment, memory and earlier decisions, decide reversible technical steps yourself, and consult the judge before any escalation, security and product questions included. An accepted answer is taken as is; an unaccepted one or an unavailable judge is settled by you, and the user is asked only about significant remaining uncertainty or for a permission the judge cannot give.

Every fenced block below is one shell call; the locator must be at the top of any
block that uses `$SKILLS_REPO`. Fill `SKILL_DIR` with the absolute base
directory of the loaded skill (from its catalog path or Skill tool result).
It resolves that version's physical root through symlinks and validates it.
It never consults the global legacy pointer or another installation.

## Locate the repo (informational)

This block is for reference only — it shows what the locator does. Do not rely on
it to export `SKILLS_REPO` for a later block; variables do not survive between
shell calls.

```bash
SKILL_DIR="<absolute directory of the loaded kickoff skill>"
SKILLS_REPO="$(cd -P "$SKILL_DIR/../.." 2>/dev/null && pwd -P)"
[ -f "$SKILL_DIR/SKILL.md" ] && [ -f "$SKILLS_REPO/scripts/typesafe-judge.mjs" ] || { echo "distro root not found for loaded skill: $SKILL_DIR" >&2; exit 2; }
echo "SKILLS_REPO=$SKILLS_REPO"
```

## Call the judge

This is the block you actually run: locator first, then the question, then the
script — all in one call.

```bash
SKILL_DIR="<absolute directory of the loaded kickoff skill>"
SKILLS_REPO="$(cd -P "$SKILL_DIR/../.." 2>/dev/null && pwd -P)"
[ -f "$SKILL_DIR/SKILL.md" ] && [ -f "$SKILLS_REPO/scripts/typesafe-judge.mjs" ] || { echo "distro root not found for loaded skill: $SKILL_DIR" >&2; exit 2; }
echo "SKILLS_REPO=$SKILLS_REPO"

Q=$(mktemp)
cat > "$Q" <<'JSON'
{
  "question": "<the question, one sentence>",
  "options": [
    {"id": "A", "label": "<short label>", "description": "<one line, trade-off>"},
    {"id": "B", "label": "<short label>", "description": "<one line, trade-off>"}
  ],
  "context": {
    "goal": "<one sentence: what the task delivers>",
    "decisions": ["<already settled decision 1>", "..."],
    "facts": ["<repo fact with file path, e.g. 'package.json: type module, node>=20'>", "<short excerpt if it matters>"],
    "constraints": ["<user rule or hard constraint>"],
    "consequences": {"A": "<what concretely happens or breaks if A is chosen: file, behaviour, test>", "B": "<same shape, same specificity, same length>"}
  },
  "recommended": "A"
}
JSON
node "$SKILLS_REPO/scripts/typesafe-judge.mjs" < "$Q"; echo "judge_exit=$?"
```

## Audit

A session that is an Orca bot (or a worker briefed with the bot's name) records every consultation: prefix the `node` line above with the variables below, one new id per decision, as [Jev audit](../../references/runtime.md#jev-audit) says (examples for Claude and Codex, the withheld-question mode and the `Jev-ID` link are there).

```bash
JEV_AUDIT_BOT="<bot name>" JEV_AUDIT_ITEM="<card number, or leave empty>" JEV_DECISION_ID="<new UUIDv4>" \
  node "$SKILLS_REPO/scripts/typesafe-judge.mjs" < "$Q"; echo "judge_exit=$?"
```

## Act on the result

**A question that needs the owner's permission** (`owner_permission: true`) comes first, whatever the outcome (the script never accepts it, the judge may be out, or only one option may be viable): print the block and ask the owner; a dispatched worker returns it to its controller. Do not act until the permission is given. The bullets below are for decisions within your own authority.

An answer is accepted only when Jev, without seeing `recommended`, picks the same option with confidence at or above the threshold. Sufficiency (`Данных достаточно`) is printed for the reader and does not gate.

- `judge_exit=0` and `"accepted": true` → the decision is made. Print the `block` field to the user verbatim, record the decision (see the calling skill), continue without waiting.
- `judge_exit=0` and `"accepted": false` → take your `recommended` option without asking (the user's rule: they pick the recommendation anyway). Print the `block` verbatim — its verdict reads `Jev не подтвердил рекомендацию <id> (Jev ≠ рекомендация)` or `(ниже порога)` — then one line `➡️ Recommended: <id>, because <reason>`, record the decision marked `recommended` (see the calling skill), continue without waiting. First analyse why the two differ. Do not re-judge, and do not switch to Jev's pick because it is confident: take another option only when the analysis names a concrete missed fact that shows your recommendation is wrong, and record that fact beside the block. Ask the user only if significant uncertainty remains after the analysis.
- `judge_exit` is anything other than 0 (no key, network error, bad input, or the script could not be run at all — e.g. exit 1/127 when the repo was not located or node is missing) → do not ask the user because of the outage. Take the grounded safe option within your authority (reversible, inside the task, backed by a fact): print the question with its options, the line `TypeSafe judge unavailable: <stderr line>` and `➡️ Recommended: <id>, because <reason>`, and record it marked `recommended`. Ask only when the question needs the owner's permission or no option is safe (significant uncertainty). Fix bad input once and rerun; a sandbox without network is covered in the [owner questions rule](../../references/runtime.md#owner-questions).

## Rules

- Options must be mutually exclusive, and every option's `description` states the concrete consequence of taking it — not a restatement of the label.
- `consequences` is mechanical, not evaluative: one entry per option id; each names what concretely happens or breaks (file, behaviour, test) if that option is chosen — equal specificity and length for every id; no comparative or preference language ("better", "simpler", "recommended"). A `consequences` map that is detailed only for some options is a defect and the question must be rewritten before judging.
- `facts` carries the evidence: file paths, exact settings, short excerpts. A question is judge-able only if `facts` alone would let a stranger pick. If you cannot write such a `facts` list, the question is not judge-able: handle it as an unavailable judge.
- Never put secrets or private data (credentials, tokens, personal or customer data, private correspondence) into `question`, `options` or `context`: the judge is an outside service, so describe the question without them. A question that cannot be put that way, or that you are forbidden to send, is not sent: record the reason (and `--audit-skipped-private` in an audited session); never work around the restriction.
- `decisions` accumulates across rounds of the same interview: every answer already settled goes in, so later questions are judged against the design as it stands.
- `constraints` holds the user's rules, the hard limits and, when there is a task contract, its acceptance criteria and exclusions; `goal` is one sentence. An option that goes beyond the contract is not a reasonable option: leave it out.
- `context` must carry facts, never your opinion. Your opinion lives in `recommended`, which is shown to the user and is **never** sent to the judge — that is what keeps the judge an independent second read rather than an echo of your pick.
- `recommended` is required and must be one of the option ids; without it the script exits 2. Commit to it before the call and never change it after seeing the judge's answer — acceptance means two independent reads agreed.
- Total `context` must stay under 8 KB serialised; the script rejects more. Trim excerpts, not facts.
- Escape `"` and `\` inside the JSON strings; write multi-line strings as `\n` — a parse error makes the judge look unavailable when the input was yours.
- Questions that need the owner's permission (real financial operations, granting access, irreversible actions, scope expansion, separately stipulated approvals) are judged before you ask, with `"owner_permission": true` in the input: the script then never accepts the answer. In kickoff these are the owner questions (kickoff § 3): judge them, then ask whatever the judge says. Jev grants no permission. Security and product questions that need none of these are settled like any other. Taste in details — naming, defaults, minor options — is a routine question: judge it.
- Every option must be one a reasonable engineer could pick. Never pad a question with an unargued "reject" or "do nothing": a "leave it as is" option carries its strongest argument in `description`, or it is left out. A question left with only one real option is not judge-able — decide it yourself and state the evidence (one that needs the owner's permission is still asked).
