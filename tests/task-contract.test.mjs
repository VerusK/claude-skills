import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = new URL("../", import.meta.url).pathname;
const read = (p) => readFileSync(path.join(root, p), "utf8");
const LINK = "references/runtime.md#task-contract-and-scope";

test("runtime holds one task-contract section with every rule", () => {
  const rt = read("references/runtime.md");
  const s = rt.slice(rt.indexOf("## Task contract and scope"), rt.indexOf("## External review rounds"));
  assert.ok(s.length > 200, "section missing or empty");
  for (const re of [
    /Goal, acceptance criteria and exclusions/,
    /only on the owner's direct request/,
    /including when only one exists, check its link/,
    /never block and are not fixed here, at any severity/,
    /shown to the owner at once/,
    /no incidental refactoring, no coverage beyond the changed behavior/,
    /not one per review finding/,
    /remove duplicates and tests bound to the implementation/,
    /`Завести задачу на <subject>\?`/,
    /do not mark the task needs-you, never create the issue without the owner's yes/,
  ]) assert.match(s, re);
});

test("the review budget is per stage, in scope, and not reset by subtasks", () => {
  const rt = read("references/runtime.md");
  assert.match(rt, /a subtask, a fix wave or a worker restart never starts a new budget/);
  assert.match(rt, /Round 1 reviews every change of the task/);
  assert.match(rt, /inside the \[task contract\]\(#task-contract-and-scope\)/);
});

test("kickoff records the contract and the spec carries acceptance criteria", () => {
  const k = read("skills/kickoff/SKILL.md");
  assert.match(k, /## 2a\. Task contract/);
  assert.match(k, /\*\*Acceptance criteria\*\* \(section 2a\), Non-goals \(the contract's exclusions\)/);
  assert.match(k, new RegExp(LINK.replace(/[.#/]/g, "\\$&")));
});

test("each external review passes the contract and checks the link before choosing a fix", () => {
  for (const skill of ["spec-review", "plan-review", "review"]) {
    const s = read(`skills/${skill}/SKILL.md`);
    assert.match(s, /`TASK CONTRACT:`/, skill);
    assert.match(s, /Before choosing any fix, even a single one, check its link to the \[task contract\]/, skill);
    assert.match(s, /Side finding:/, skill);
    assert.match(s, /confirmed in-scope P0\/P1/, skill);
    const r = read(`skills/${skill}/reviewer.md`);
    assert.match(r, /TASK CONTRACT \(goal, acceptance criteria, exclusions\)/, skill);
    assert.match(r, /^## Outside the task$/m, skill);
  }
});

test("the fix worker and implementers get the contract, no refactoring and no per-finding tests", () => {
  assert.match(read("skills/review/SKILL.md"), /no refactoring on the way; add a test only when a fix changes behavior/);
  const impl = read("skills/subagent-driven-development/implementer-prompt.md");
  assert.match(impl, /\[TASK_CONTRACT: goal, acceptance criteria, exclusions, verbatim\]/);
  assert.match(impl, /\*\*Side findings\*\*/);
  assert.doesNotMatch(impl, /Improve code you're touching/);
  for (const f of ["task-reviewer-prompt.md", "re-review-prompt.md"]) {
    assert.match(read(`skills/subagent-driven-development/${f}`), /\[TASK_CONTRACT\]/, f);
  }
  const sdd = read("skills/subagent-driven-development/SKILL.md");
  assert.match(sdd, /Only a finding linked to the contract enters the loop/);
  assert.match(sdd, /side finding \(not fixed\)/);
});

test("plans carry the contract and tests follow changed behavior", () => {
  assert.match(read("skills/writing-plans/SKILL.md"), /## Task Contract/);
  const tdd = read("skills/test-driven-development/SKILL.md");
  assert.match(tdd, /Every changed behavior and important boundary has a test/);
  assert.doesNotMatch(tdd, /Every new function\/method has a test/);
  assert.match(read("skills/plan-review/reviewer.md"), /not coverage of every line/);
});

test("finishing audits the branch's tests and asks about useful side findings only", () => {
  const f = read("skills/finishing-a-development-branch/SKILL.md");
  assert.match(f, /First audit the tests this branch added or changed/);
  assert.match(f, /Add nothing: no new tests, no coverage growth, no refactoring/);
  assert.match(f, /`Завести задачу на <subject>\?`/);
  assert.match(f, /Never wait\nfor an answer, never mark the task needs-you, never create an issue without\nthe owner's yes/);
});

test("the routing text and agent roles repeat the contract rules", () => {
  assert.match(read("USING.md"), /task-contract-and-scope/);
  assert.match(read("README.md"), /task-contract-and-scope/);
  assert.match(read("agents/verus-worker.md"), /task contract/);
  assert.match(read("agents/verus-reviewer.md"), /task contract/);
  assert.match(read("sources.yaml"), /verification-before-completion\n(?:.*\n){4}\s+patch: true/);
});

test("an unmet acceptance criterion stays in scope whatever the defect's age", () => {
  assert.match(read("references/runtime.md"), /a defect of any age that makes an acceptance criterion fail is linked/);
  for (const skill of ["spec-review", "plan-review", "review"]) {
    assert.match(read(`skills/${skill}/reviewer.md`), /and does not make an acceptance criterion fail, goes under `## Outside the task`/, skill);
  }
});

test("side findings from workers, re-reviews and report-only runs reach the owner", () => {
  const sdd = read("skills/subagent-driven-development/SKILL.md");
  assert.match(sdd, /read \*\*Side findings\*\* in every report, including docs-only and fix reports/);
  assert.match(sdd, /Out-of-scope observations go to the ledger as side findings/);
  assert.match(read("skills/subagent-driven-development/implementer-prompt.md"), /`CRITICAL side finding:`/);
  assert.match(read("skills/review/SKILL.md"), /give the section-6 summary \(side-finding questions included, no hand-off\)/);
  assert.match(read("skills/spec-review/SKILL.md"), /Entries under `## Outside the task` stay in the report/);
});

test("no age-based exclusion survives without the acceptance exception, and critical worker findings return at once", () => {
  assert.match(read("references/runtime.md"), /and do not make an acceptance criterion fail, never block/);
  assert.match(read("agents/verus-reviewer.md"), /and do not make an acceptance criterion fail, never block/);
  assert.match(read("skills/review/reviewer.md"), /unless it makes an acceptance criterion fail/);
  assert.match(read("skills/subagent-driven-development/implementer-prompt.md"), /return at once with status NEEDS_CONTEXT/);
  assert.match(read("skills/subagent-driven-development/SKILL.md"), /is not a question: show it to the owner at once/);
  assert.match(read("skills/review/SKILL.md"), /End with the report-only exit of section 4/);
});
