---
name: kickoff
description: Scope new implementation work or an explicit design or feasibility session. Classifies spike, bounded, or architectural work, settles open decisions, and writes architectural specs. Use for kickoff, brainstorming, or before a new implementation plan; ordinary questions and read-only audits use their own workflow.
---

# Kickoff

Turn an idea into a spec through a decision-tree interview. Routine questions
with concrete options are judged by TypeSafe first; where the judge is not
confident, confidently picks a different option than your recommendation, or
is unavailable, your recommendation is taken without asking. Only owner
questions (irreversible, real money, granting access, scope, stipulated
approval) and significant remaining uncertainty reach the user, as the
[owner questions rule](../../references/runtime.md#owner-questions) says.

**Announce at start:** "Using kickoff to scope this task."

An approved design from earlier in this conversation is already approval.
For bounded work, use it, record its contract as in section 2a, capture applicable business rules as in section 2,
and proceed to `test-driven-development`
(`verus-skills:test-driven-development` when installed as a plugin) without
repeating the interview. Honor the user's authorized scope throughout.

<HARD-GATE>
Do not write code, scaffold, or invoke implementation skills until the design
is approved (bounded, spike), or until the written spec has passed
`spec-review` (architectural). For bounded and spike work, a task that already
orders the implementation or the probe is that approval only when no approval
is asked for, stipulated or pending and the design holds only reversible
technical choices (section 4).
</HARD-GATE>

## 1. Classify

Say the classification out loud before the first question:

- **Spike** — a feasibility question; output is an answer, code is throwaway.
- **Bounded** — a well-scoped change to a flow that already exists in this repo.
- **Architectural** — new project, new subsystem, or changed interfaces. Full process.

When in doubt, take the heavier path. Hidden complexity found later upgrades the path; say so.

## 2. Explore context (facts are your job)

Before asking anything, read: repo layout, docs, recent commits, existing specs in
`docs/specs/`. Any question that a file or command can answer is never asked;
dispatch an explorer subagent for broad lookups — Claude Code: `subagent_type` = `verus-explorer` (`verus-skills:verus-explorer` when installed as a plugin), unnamed, in the background, no `model` parameter. For Codex, follow [the runtime adapter](../../references/runtime.md): prepend the matching role body to the task prompt and dispatch in fresh context with the native subagent tool. Keep asking
the rest of the frontier meanwhile.

When work affects business behavior, briefly record each relevant rule in the
bounded chat design or the architectural spec's Design section. Cite the source
(owner decision, ticket, contract or test), then give the condition, action
and observable result. Separate current behavior from intent. Flag gaps or
conflicts and never invent requirements.

Vary only what matters to the outcome. How does it change with role, ownership
or visibility, funding source, status, partial payment or a retry? Include
indirect UI and API consumers. Where amounts matter, pick values that expose
differences between available balance, face value, limits and fees.

## 2a. Task contract

Fix the contract before the tree and keep it to the owner's words: **Goal** (one sentence), **Acceptance criteria** (observable checks that say the work is done) and **Exclusions** (what must not change). Take them from the request, the ticket and the repo; ask the owner only for a criterion or exclusion that no source gives (memory and earlier decisions are sources). Scope grows only on the owner's direct request: an idea or a finding of yours is not one, so record it as a side finding instead of designing it in. The contract travels verbatim to every implementer and reviewer (see [task contract and scope](../../references/runtime.md#task-contract-and-scope)); the judge gets it in `constraints`.

## 2b. Is it worth doing? (architectural, and bounded work bigger than about a day)

Before the decision tree, answer three questions yourself, from facts you found in section 2 (tickets, user reports, logs, code, docs, the user's own words in this conversation). Cite the fact behind every answer; "probably" is not an answer.

1. **Real pain or risk.** Does the task remove a pain a real user or client has now, or a concrete risk (security, data loss, money, an outage)? Name who and what.
2. **Holds other work.** Is other work blocked, or built on top of it? Name the work.
3. **No cheap 80%.** Is there no cheap way to get about 80% of the result — a config change, an existing feature, a manual step, a smaller change? Name the cheapest alternative you looked at; answer "yes" only if none of them gets close, and "no" if one does.

The task passes with at least one "yes". If every answer is "no", do not start the tree: propose the cheapest option you found, or not doing it, and let the user decide (this is an owner question: its answer changes what gets built). The facts are your job; ask the user only about a fact no file, command or tool can give you.

Record the three answers and their facts: for architectural work in the spec's **Worth doing** section (right after Goal), for bounded work in the chat design (section 4). A spike skips this section. When the user already approved the design earlier in this conversation, the approval stands: record the answers in one line and go on.

## 2c. Prior art (architectural work)

Before the decision tree, find 3–6 existing solutions by others — libraries, open-source projects, articles, vendor docs — and compare them before choosing your own. Search the web and the package registries yourself (a dispatched explorer cannot browse); read the real README or article, not the title. Per solution write: name, link, what we take from it, why not as-is (fit, licence, maintenance, size, missing piece). Fewer than three is fine only when you searched and say so, naming the queries. The comparison feeds the approaches in section 4: "build our own" is an option next to the ones you found, not the default.

Record it in the spec's mandatory **Prior art** section (right after Worth doing). Bounded and spike work: optional one line in the chat design ("looked at X, Y: took Z") or none when nothing relevant exists. When the user already approved the design earlier in this conversation, the approval stands: record what you find in one line and go on.

## 3. The decision tree

Model the design as a tree: every decision branches into the decisions that hang
off it. The **frontier** is every decision whose prerequisites are settled.

Work in **rounds**. Each round:

1. List the frontier. A question that depends on another open question waits for the next round.
2. For each frontier question write 2–6 options with one-line trade-offs and your recommendation.
3. Sort each question. An **owner question** is judged first and then asked whatever the judge says: its answer is irreversible or expensive to undo once shipped (deleting or migrating data, a public API, schema, file format or published name others will depend on), it costs money in a real financial operation (a paid service, new infrastructure, licences), it grants or changes access (credentials, permissions, secrets, who can reach what), it expands the scope, or an approval of it was separately stipulated. A security or product topic alone does not make one: a local security fix or a reversible product choice inside the task is a routine question. First check the assignment, memory and earlier decisions: what they already settle or permit is not asked again. Your own disposable local test resources (a temporary database, container, schema or synthetic records for tests and acceptance; [local acceptance](../../references/runtime.md#local-acceptance)) are none of these and never an owner question; shared environments, other people's or real data, payments and paid resources stay owner questions. The one exception: booking a free test stand, rolling out the branch and running synthetic-data checks on it for acceptance the task itself assigns ([stand acceptance](../../references/runtime.md#stand-acceptance)) is not an owner question either; interfering with someone else's booking or data, real payments, external sends, shared infrastructure and production still are. Everything else is a **routine question** and is never asked: naming, defaults, minor options, taste in internal details, and design choices that a later commit can reverse, a low-confidence one included. The user's rule: they pick the recommended option anyway.
4. Run every routine question through the judge (and every owner question, with `owner_permission: true`, before asking it; an open-ended question with no sensible options is asked directly only when it is an owner question or the facts leave significant uncertainty; otherwise decide it and state why) — read `judge.md` in this skill's directory and follow it exactly. Build `context` as a structured object, not prose: `goal` (one sentence), `decisions` (everything settled in earlier rounds), `facts` (repo evidence with file paths and short excerpts), `constraints` (the user's rules and the task contract's acceptance criteria and exclusions), `consequences` (one entry per option id, each naming what concretely happens or breaks — file, behaviour, test — if that option is chosen; equal specificity and length for every id, no comparative or preference language; a map detailed only for some options is a defect, rewrite the question before judging). Your recommendation goes in `recommended` and is never part of `context` — the judge must not see your pick.
5. Accepted questions: print their decision blocks, add them to the running **Decisions** list (question, options with percentages, choice, confidence, sufficiency).
6. Unaccepted routine questions, and routine questions the judge could not answer: take your recommendation without asking (after the analysis of `judge.md`, or the option a named missed fact shows to be right; ask only about significant remaining uncertainty). Print each decision block — when the judge was unavailable, the question in the format below with the line `TypeSafe judge unavailable: <stderr line>` in place of the judge's block — followed by `➡️ Recommended: <id>, because <reason>`, and add it to the **Decisions** list marked `recommended`. Never re-run a question to get it accepted. Owner questions, and open-ended ones that need the owner (an owner question, or significant uncertainty the facts cannot settle), are asked all in one message, numbered, each with its options, your recommendation and the reason it is the user's call (`irreversible`, `money`, `access`, `scope`, `stipulated approval`, `significant uncertainty`); wait for the answers.
7. Recompute the frontier and repeat. The interview ends when the frontier is empty.

Format for questions shown to the user:

```
❓ **Q1 — <title>**: <question body>
<decision block from the judge, if any>
  A. <option> — <trade-off>
  B. <option> — <trade-off>
➡️ Recommended: A, because <reason>
```

Open-ended questions (no sensible options) are never judged. Ask one directly, one per message, only when it is an owner question or significant uncertainty remains; a routine one you decide yourself, stating why.

## 4. Paths

**Spike:** frame the question and the probe in 2–3 sentences. When an owner question is open or a nod was asked for or stipulated, get it first, even when the task orders the probe; get one too when the task did not order the probe. Otherwise investigate as cheaply as correctness allows, report a recommendation. Anything built is labeled throwaway. Stop.

**Bounded:** after the tree is settled, present a short design in chat (the task contract, worth-doing answers when the task is bigger than about a day, approach, files touched, how to test: tests for the changed behavior and its important boundaries, not for every line) plus the Decisions list. Check for approvals first: when an owner question is open, an approval of the design was asked for or separately stipulated (by the owner, the task or the project rules), or the task did not order implementation (a design or feasibility session) — STOP and wait for an explicit yes, even when the task orders the implementation. Only otherwise, with the implementation ordered and only reversible technical choices in the design, go straight on. Then hand off to `test-driven-development` (`verus-skills:test-driven-development` when installed as a plugin) for the change itself, carrying the contract; no plan document.

**Architectural:** after the tree is settled:

1. Propose 2–3 approaches with trade-offs and a recommendation, counting the prior-art finds and "build our own" (this is itself a judge-able question).
2. Draft the design in sections (architecture, components, data flow, error handling, testing) straight through, without stopping between them: do not ask whether a section is right, do not wait for a nod, do not print the sections for approval one by one. Checking the design is the job of the external Codex review in `spec-review`; the user is asked to approve the reviewed spec only when that review does not come back clear. A gap you find while drafting is a new frontier question — run it through the tree (section 3), not through a "does this look right?" check-in.
3. Write the spec to `docs/specs/YYYY-MM-DD-<topic>-design.md` with these sections: Goal, **Worth doing** (the three answers from section 2b, each with its fact), **Prior art** (section 2c: a table of name, link, what we take, why not as-is; 3–6 rows), **Acceptance criteria** (section 2a), Non-goals (the contract's exclusions), Design (the drafted sections), Testing (the changed behavior and its important boundaries), **Decisions** (every decision block, auto-accepted ones marked `auto`, ones that fell back to your recommendation marked `recommended`, user-answered ones marked `user`).
4. Self-review the spec: no placeholders, no contradictions, one interpretation per requirement, scoped for a single plan. Fix inline.
5. Commit the spec. Tell the user: "Spec written and committed to `<path>`. Sending it to an external review; if it comes back clear I go straight on to the plan."
6. Invoke `spec-review` (`verus-skills:spec-review` when installed as a plugin) with the spec path. It revises the spec and hands off to the plan — on its own when the review is clear, after the user's approval when it is not. Invoke nothing else.

## 5. Reporting decisions

Every time the judge accepts an answer, or an unaccepted one falls back to your
recommendation, the user must see it in chat immediately, as the `block` from the judge. Never summarize several accepted decisions into
one line. The Decisions section of the spec is the durable copy.

## Red flags

| Thought | Reality |
|---|---|
| "This question is obvious, skip the judge" | Obvious questions are exactly what the judge is for. Run it. |
| "The judge said just below the threshold, close enough" | Below threshold is not `auto`: record it as `recommended`, print the block. No rounding. |
| "The judge is down, I'd better ask the user" | Routine question: take the recommendation, print it with `TypeSafe judge unavailable`, record it `recommended`. Only owner questions are asked. |
| "Naming and defaults are the user's taste, I'll ask" | They are routine. The user picks the recommendation anyway: take it, print the block. |
| "The judge agreed, so I may grant the access" | Jev grants no permission. Judge the owner question, then ask. |
| "Routine, so no need to print it" | Every decision is printed and recorded, routine ones included. |
| "Jev is 0.99 sure of another option, I'll switch my recommendation" | Confidence alone changes nothing. Switch only on a concrete missed fact; otherwise keep your pick, record it as `recommended`; both picks are in the block. |
| "Jev disagreed, I'd better ask the user" | Analyse why. Unless significant uncertainty remains, take the recommendation, print the block, keep going. |
| "It is reversible, but I am not sure, I'll ask" | Write the options, consult Jev; ask only about significant remaining uncertainty. |
| "It's obviously worth it, skip the three questions" | Architectural and day-plus work answers them every time, with facts. A "yes" you cannot back with a fact is a "no". |
| "Every answer is no, but the user asked for it" | Say so and propose the cheapest option before the tree; the user decides. Do not silently build it. |
| "Nothing like this exists, skip the search" | Architectural work searches every time. Nothing found is an answer only with the queries written in Prior art. |
| "Too simple to design" | Simple means a short design, not no design. |
| "I'll show this design section and ask before the next one" | Architectural designs are drafted straight through; the Codex spec review checks them and the user approves once, after it. |
| "I'll batch the accepted decisions later" | Print each block as it happens. |
