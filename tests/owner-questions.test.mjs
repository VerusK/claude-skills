import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = new URL("../", import.meta.url).pathname;
const read = (p) => readFileSync(path.join(root, p), "utf8");
const LINK_RE = /runtime\.md#owner-questions/;
const between = (text, from, to) => {
  const start = text.indexOf(from);
  assert.ok(start >= 0, `missing: ${from}`);
  const end = to ? text.indexOf(to, start + from.length) : -1;
  // Flattened so that a re-wrapped line does not change what the test sees.
  return text.slice(start, end < 0 ? undefined : end).replace(/\s+/g, " ");
};
const rule = () => between(read("references/runtime.md"), "## Owner questions", "## External review rounds");

test("the rule covers chat and Orca and looks at the assignment, memory and earlier decisions first", () => {
  for (const re of [
    /`orca orchestration ask`/,
    /Needs you/,
    /check the assignment, memory and earlier decisions/i,
    /not asked again/,
    /local security fixes and reversible decisions inside the task: decide them yourself/,
    /Never repeat a question without materially new circumstances/,
    /briefly/,
  ]) assert.match(rule(), re);
});

test("ambiguity goes to Jev without secrets; agreement, disagreement and outage are all settled", () => {
  for (const re of [
    /options and your recommendation/,
    /security and product questions included/,
    /do not work around the restriction/,
    /Never put secrets or private data/,
    /Jev agrees\*\* → act/,
    /analyse the reasons/,
    /concrete missed fact/,
    /only if significant uncertainty remains/,
    /Jev unavailable[^.]*grounded safe option within your authority/,
  ]) assert.match(rule(), re);
});

test("owner permission stays explicit and Jev grants none", () => {
  const s = rule();
  for (const re of [
    /real financial operations/, /granting access/, /irreversible actions/,
    /scope expansion/, /explicitly stipulated/,
    /Jev never grants a permission/,
    /prohibitions and system confirmations stay/i,
    /Pass it, with this link, to every implementer and fixer/,
  ]) assert.match(s, re);
});

test("a sandbox without network is an outage, not a reason to change settings", () => {
  for (const re of [
    /Codex `workspace-write`/,
    /Connection error: fetch failed/,
    /treat Jev as unavailable/,
    /Never change Codex or Claude settings/,
  ]) assert.match(rule(), re);
});

test("after the review limit the curator may decide one targeted fix and check, never skipping P0/P1", () => {
  const s = between(read("references/runtime.md"), "## External review rounds", "\n## ");
  const post = between(s, "**Post-limit fix.**");
  for (const re of [
    /curator/, /With no curator over it, the session leading the task decides/, /justification/, /at most once per stage/, /not a new round/,
    /still open[^.]*BLOCK/, /No confirmed P0\/P1 is skipped/, /remain the owner's/,
  ]) assert.match(post, re);
  for (const f of ["skills/review/SKILL.md", "skills/spec-review/SKILL.md", "skills/plan-review/SKILL.md"]) {
    assert.match(between(read(f), "## 5. Decide the next step", "## 6."), /post-limit fix/, f);
  }
});

test("every skill and brief that can reach the owner points at the rule", () => {
  for (const f of [
    "USING.md",
    "agents/verus-worker.md",
    "skills/kickoff/SKILL.md",
    "skills/kickoff/judge.md",
    "skills/subagent-driven-development/SKILL.md",
    "skills/subagent-driven-development/implementer-prompt.md",
    "skills/review/SKILL.md",
    "skills/spec-review/SKILL.md",
    "skills/plan-review/SKILL.md",
    "skills/finishing-a-development-branch/SKILL.md",
    "skills/systematic-debugging/SKILL.md",
    "skills/test-driven-development/SKILL.md",
  ]) assert.match(read(f), LINK_RE, f);
});

test("judge.md never asks just because Jev is out, and keeps secrets out of the call", () => {
  const j = read("skills/kickoff/judge.md");
  assert.doesNotMatch(j, /ask the user as you normally would/);
  assert.doesNotMatch(j, /anything outside the repo are never auto-accepted/);
  assert.match(j, /Never put secrets or private data/);
});

test("kickoff does not stop on reversible designs of an ordered task", () => {
  const k = read("skills/kickoff/SKILL.md");
  const bounded = between(k, "**Bounded:**", "**Architectural:**");
  assert.match(bounded, /only reversible technical choices/);
  assert.match(bounded, /wait for an explicit yes/);
  assert.match(between(k, "3. Sort each question.", "4. Run every routine question"), /expands the scope.*security or product topic alone does not make one/);
});

test("SDD stops include money, product and scope decisions", () => {
  const s = between(read("skills/subagent-driven-development/SKILL.md"), "Only these stop you", "## When to Use");
  for (const re of [/money or spending/, /grants or changes access/, /scope expansion/, /separately stipulated/]) assert.match(s, re);
});

test("finishing does not re-ask an integration the assignment already named, and merge needs a grant", () => {
  const s = between(read("skills/finishing-a-development-branch/SKILL.md"), "## Step 4", "## Step 5");
  assert.match(s, /already names the integration/);
  assert.match(s, /merge only when[^.]*explicitly/);
});

test("a pending or stipulated approval is checked before kickoff's shortcut", () => {
  const k = read("skills/kickoff/SKILL.md");
  const bounded = between(k, "**Bounded:**", "**Architectural:**");
  assert.match(bounded, /asked for or separately stipulated[^.]*STOP and wait for an explicit yes, even when the task orders/);
  assert.ok(bounded.indexOf("separately stipulated") < bounded.indexOf("go straight on"));
  assert.match(between(k, "<HARD-GATE>", "</HARD-GATE>"), /no approval is asked for, stipulated or pending/);
  assert.match(between(k, "**Spike:**", "**Bounded:**"), /asked for or stipulated[^.]*even when the task orders the probe/);
});

test("routine open-ended details stay out of the owner queue", () => {
  const k = read("skills/kickoff/SKILL.md").replace(/\s+/g, " ");
  assert.doesNotMatch(k, /Owner questions and open-ended ones are asked/);
  assert.doesNotMatch(k, /Open-ended questions \(no sensible options\) are asked directly, one per message/);
  assert.match(k, /a routine one you decide yourself/);
});

test("the post-limit check never overwrites an earlier report", () => {
  for (const n of ["spec-review", "plan-review"]) {
    const s5 = between(read(`skills/${n}/SKILL.md`), "## 5. Decide the next step", "## 6.");
    assert.match(s5, /post-limit[^#]*<REPORT>\.postlimit\.md[^#]*leave REPORT untouched[^#]*ARCHIVES/, n);
  }
  assert.match(between(read("skills/review/SKILL.md"), "## 5. Decide the next step", "## 6."), /post-limit check also takes a fresh `REPORT`/);
  assert.match(between(read("references/runtime.md"), "**Post-limit fix.**", "\n## "), /never overwrites an earlier report/);
});

test("triage feeds the choice reached after analysis into the fix list", () => {
  for (const n of ["review", "spec-review", "plan-review"]) {
    const s3 = between(read(`skills/${n}/SKILL.md`), "## 3.", "## 4.");
    assert.match(s3, /or the option a named missed fact shows to be right/, n);
    assert.match(s3, /significant uncertainty remains/, n);
  }
});

test("judge.md quotes the verdict the script prints", () => {
  const j = read("skills/kickoff/judge.md");
  assert.doesNotMatch(j, /принята рекомендация/);
  assert.match(j, /Jev не подтвердил рекомендацию <id>/);
});

test("the audit section documents the contract, both hosts, the withheld mode and the Item link", () => {
  const s = between(read("references/runtime.md"), "## Jev audit", "## External review rounds");
  for (const re of [
    /`~\/\.local\/state\/agent-metrics\/jev-audit\.jsonl`, directory `0700`, file `0600`/,
    /JEV_AUDIT_BOT/, /JEV_AUDIT_ITEM/, /JEV_DECISION_ID/,
    /Claude Code \(Bash tool/, /Codex \(shell tool\)/,
    /--audit-skipped-private/,
    /`Jev-ID=<uuid>` in the request's `--comment`/,
    /Failures never block/,
  ]) assert.match(s, re);
  for (const f of ["USING.md", "agents/verus-worker.md", "skills/kickoff/judge.md", "skills/subagent-driven-development/implementer-prompt.md"]) {
    assert.match(read(f), /runtime\.md#jev-audit/, f);
  }
});

test("a permission question never falls into judge.md's take-the-recommendation branches", () => {
  const act = between(read("skills/kickoff/judge.md"), "## Act on the result", "## Rules");
  assert.match(act, /`owner_permission: true`[^.]*whatever the outcome/);
  assert.match(act, /do not act until the permission is given/i);
  assert.ok(act.indexOf("owner_permission: true") < act.indexOf("without asking"));
  const rules = between(read("skills/kickoff/judge.md"), "## Rules");
  assert.match(rules, /one real option is not judge-able[^.]*needs the owner's permission is still asked/);
});

test("a worker briefed with a bot name records consultations with or without a card", () => {
  for (const f of ["agents/verus-worker.md", "skills/subagent-driven-development/implementer-prompt.md"]) {
    const s = read(f).replace(/\s+/g, " ");
    assert.match(s, /names a bot, record each consultation .{0,80}card number only when there is a card/, f);
  }
});
