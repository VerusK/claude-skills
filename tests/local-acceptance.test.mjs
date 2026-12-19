import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = new URL("../", import.meta.url).pathname;
const read = (p) => readFileSync(path.join(root, p), "utf8");
const LINK = "references/runtime.md#local-acceptance";
const section = () => {
  const rt = read("references/runtime.md");
  const start = rt.indexOf("## Local acceptance");
  assert.ok(start >= 0, "runtime.md has no Local acceptance section");
  const next = rt.indexOf("\n## ", start + 5);
  return rt.slice(start, next < 0 ? undefined : next);
};

test("the rule grants self-service for isolated local test resources", () => {
  const s = section();
  for (const re of [
    /temporary PostgreSQL, Redis, containers, schemas/,
    /synthetic records, companies, users and roles/,
    /local migrations/,
    /without a separate approval/i,
  ]) assert.match(s, re);
});

test("the rule requires checks first, marking, cleanup even on failure, and verified cleanup", () => {
  const s = section();
  for (const re of [
    /actual target, the isolation and the absence of real external effects/,
    /mark every resource/i,
    /only your own/i,
    /also when a run fails/i,
    /verify the cleanup/i,
    /in doubt, pick an isolated variant yourself/i,
    /ask only about a concrete remaining risk/i,
  ]) assert.match(s, re);
});

test("the rule keeps every other limit and does not replace stand acceptance", () => {
  const s = section();
  for (const re of [
    /shared environments/i,
    /other people's or real data/,
    /payments/,
    /paid resources/,
    /external sends/,
    /merges/,
    /rollouts/,
    /mandatory stand acceptance/i,
    /never replaced/,
    /system confirmations/i,
  ]) assert.match(s, re);
});

test("creating and deleting your own disposable local DB is carved out of the infrastructure-deletion rules", () => {
  const s = section();
  assert.match(s, /own disposable local database/);
  assert.match(s, /not an infrastructure deletion/);
  assert.match(s, /no second request/);
});

test("kickoff does not turn disposable local test resources into owner questions", () => {
  const k = read("skills/kickoff/SKILL.md");
  assert.match(k, new RegExp(LINK.replace(/[.#/]/g, "\\$&")));
  const q = k.slice(k.indexOf("3. Sort each question."), k.indexOf("4. Run every routine question"));
  assert.match(q, /disposable local test resources/);
  assert.match(q, /never an owner question/);
  // the original owner-question triggers stay
  for (const re of [/deleting or migrating data/, /new infrastructure/, /credentials, permissions, secrets/]) assert.match(q, re);
});

test("SDD keeps the four stops but excludes own local test resources from two of them", () => {
  const sdd = read("skills/subagent-driven-development/SKILL.md");
  const s = sdd.slice(sdd.indexOf("Four things stop you"), sdd.indexOf("## When to Use"));
  assert.match(s, new RegExp(LINK.replace(/[.#/]/g, "\\$&")));
  assert.match(s, /own disposable local test resources/);
  for (const re of [/irreversible or destructive/, /security-sensitive action/, /a merge, a push to a shared branch/, /so broken that every path forward is a guess/]) assert.match(s, re);
});

test("implementers get the rule in their prompt and role", () => {
  const p = read("skills/subagent-driven-development/implementer-prompt.md");
  assert.match(p, /Local acceptance/);
  assert.match(p, new RegExp(LINK.replace(/[.#/]/g, "\\$&")));
  assert.match(read("agents/verus-worker.md"), /local-acceptance/);
});

test("TDD and verification point at the rule", () => {
  for (const f of ["skills/test-driven-development/SKILL.md", "skills/verification-before-completion/SKILL.md"]) {
    assert.match(read(f), new RegExp(LINK.replace(/[.#/]/g, "\\$&")), f);
  }
});

test("the rule does not touch the shell safety rails", () => {
  for (const f of ["agents/verus-worker.md", "agents/verus-reviewer.md", "agents/verus-explorer.md"]) {
    assert.match(read(f), /Never put `rm` or `find … -delete` in a command/, f);
  }
});
