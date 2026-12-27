import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = new URL("../", import.meta.url).pathname;
const read = (p) => readFileSync(path.join(root, p), "utf8");
const LINK = "references/runtime.md#stand-acceptance";
const LINK_RE = new RegExp(LINK.replace(/[.#/]/g, "\\$&"));
const section = () => {
  const rt = read("references/runtime.md");
  const start = rt.indexOf("## Stand acceptance");
  assert.ok(start >= 0, "runtime.md has no Stand acceptance section");
  const next = rt.indexOf("\n## ", start + 5);
  return rt.slice(start, next < 0 ? undefined : next);
};

test("the rule grants booking, rollout, synthetic data and repeated checks for assigned stand acceptance", () => {
  const s = section();
  for (const re of [
    /only when the assigned task itself includes acceptance on a stand/i,
    /book one the project's regular way/,
    /check the booking again before each rollout/i,
    /roll out the branch under test by the project's rollout rules/,
    /marked synthetic companies, users, roles and records/,
    /API and UI checks/,
    /without asking again/,
  ]) assert.match(s, re);
});

test("a busy stand means wait or pick a free one, never take over someone else's booking", () => {
  const s = section();
  assert.match(s, /wait or pick a free one/);
  assert.match(s, /Never take over, extend or release someone else's booking/);
});

test("project rules and independent acceptance stay; no bypass, no real data", () => {
  const s = section();
  for (const re of [
    /independent acceptance stay in force/,
    /keeps that acceptor/,
    /never bypass a check, a guard or a gate/i,
    /never touch real data/i,
  ]) assert.match(s, re);
});

test("cleanup of own data and own booking even after a failure, verified", () => {
  const s = section();
  for (const re of [/also after a failure/, /delete only your own data/, /verify the cleanup/, /release your own booking/]) assert.match(s, re);
});

test("a lost booking stops writes and hands the safe cleanup to the curator", () => {
  const s = section();
  assert.match(s, /stop all writes to the stand at once/);
  assert.match(s, /do not try to clean up over a booking that is no longer yours/);
  assert.match(s, /the curator\) takes over the safe cleanup/);
});

test("browser checks only through orca tab in the default profile, never the personal Chrome", () => {
  const s = section();
  for (const re of [
    /Orca embedded browser \(`orca tab`\) in the `default` profile/,
    /create no new profile/,
    /never log out, clear cookies, change settings or extensions, or delete the profile/,
    /close only your own tabs, also after a failure/,
    /grants no permission to act in their name/,
    /personal Chrome/,
    /remote debugging port/,
    /report the blocker/,
  ]) assert.match(s, re);
});

test("a separate profile only for a check that logs in as a test user, deleted even after a failure", () => {
  assert.match(section(), /only exception is a check that must log in as a test user: make a separate isolated profile for the attempt and delete it, also after a failure/);
});

test("every file that carries the browser rule names the default profile, the exception and no temporary profile", () => {
  for (const f of ["references/runtime.md", "USING.md", "agents/verus-worker.md", "skills/subagent-driven-development/implementer-prompt.md", "patches/subagent-driven-development.patch"]) {
    // the patch record keeps the added lines behind "+"; the prompt wraps them
    const t = read(f).replace(/^\+/gm, "").replace(/\s+/g, " ");
    for (const re of [/`orca tab`\)? in the `default` profile/, /never log out/i, /close only your own tabs/i, /log in as a test user/]) assert.match(t, re, `${f} ${re}`);
    assert.doesNotMatch(t, /temporary (isolated |browser )?profile/i, f);
  }
});

test("the grant keeps every limit outside the exception and excludes merging", () => {
  const s = section();
  for (const re of [
    /someone else's booking or data/i,
    /real payments/,
    /external sends/,
    /shared infrastructure/,
    /production/,
    /separate permission from the owner/,
    /does not include merging a PR/,
    /Every other limit stays as it is/,
    /not replaced by a local run/,
  ]) assert.match(s, re);
});

test("the grant is scoped: a task without stand acceptance does not carry it", () => {
  assert.match(section(), /a task without stand acceptance does not carry it/);
  assert.match(read("skills/subagent-driven-development/implementer-prompt.md"), /only when your task assigns\s+acceptance on a test stand/);
  assert.match(read("agents/verus-worker.md"), /only when your task prompt says the task includes acceptance on a test stand/);
});

test("local acceptance points at the stand exception and keeps its other limits", () => {
  const rt = read("references/runtime.md");
  const l = rt.slice(rt.indexOf("## Local acceptance"), rt.indexOf("## Stand acceptance"));
  assert.match(l, /only exception is the stand-acceptance grant/);
  for (const re of [/Shared environments/, /payments/, /paid resources/, /external sends/, /merges/, /rollouts/, /never replaced by a local one/]) assert.match(l, re);
});

test("kickoff does not make assigned stand acceptance an owner question, but keeps the other triggers", () => {
  const k = read("skills/kickoff/SKILL.md");
  const q = k.slice(k.indexOf("3. Sort each question."), k.indexOf("4. Run every routine question"));
  assert.match(q, /stand acceptance/);
  assert.match(q, /not an owner question either/);
  assert.match(q, /interfering with someone else's booking or data, real payments, external sends, shared infrastructure and production still are/);
  for (const re of [/deleting or migrating data/, /new infrastructure/, /credentials, permissions, secrets/]) assert.match(q, re);
});

test("SDD keeps its stops, lets assigned stand acceptance through and takes over cleanup on a lost booking", () => {
  const sdd = read("skills/subagent-driven-development/SKILL.md");
  const s = sdd.slice(sdd.indexOf("Only these stop you"), sdd.indexOf("## When to Use"));
  assert.match(s, LINK_RE);
  assert.match(s, /not stops either/);
  assert.match(s, /lost booking/);
  assert.match(s, /take over the safe cleanup/);
  for (const re of [/irreversible or destructive/, /security-sensitive action/, /a merge, a push to a shared branch/, /so broken that every path forward is a guess/, /merging a PR stay behind the stops/]) assert.match(s, re);
});

test("implementers, the worker role and verification carry the rule", () => {
  for (const f of ["skills/subagent-driven-development/implementer-prompt.md", "agents/verus-worker.md", "skills/verification-before-completion/SKILL.md", "USING.md"]) {
    assert.match(read(f), LINK_RE, f);
  }
  assert.match(read("skills/subagent-driven-development/implementer-prompt.md"), /## Stand acceptance/);
});

test("USING.md and the worker role keep the exclusions and the browser rule", () => {
  for (const f of ["USING.md", "agents/verus-worker.md"]) {
    const t = read(f);
    for (const re of [/real payments/, /external sends/, /shared infrastructure/, /production/, /orca tab/, /Chrome/]) assert.match(t, re, `${f} ${re}`);
  }
});

test("the rule does not touch the shell safety rails or the local acceptance rule", () => {
  for (const f of ["agents/verus-worker.md", "agents/verus-reviewer.md", "agents/verus-explorer.md"]) {
    assert.match(read(f), /Never put `rm` or `find … -delete` in a command/, f);
  }
  assert.match(read("agents/verus-worker.md"), /local-acceptance/);
  assert.match(read("USING.md"), /references\/runtime\.md#local-acceptance/);
});

const OVERGRANT = /stand acceptance[^.]*\b(includes|allows|covers|permits|lets you) (you to )?(a )?(merg\w*|production|real payments|external sends|taking over|take over|modify\w*|touch\w*|extend\w*|releas\w*)\b[^.]*/i;

test("negative: the over-grant detector flags grants over merges, production, payments and someone else's booking or data", () => {
  for (const bad of [
    "Stand acceptance allows taking over someone else's booking.",
    "Stand acceptance covers production.",
    "Stand acceptance includes a merge of the PR.",
    "Stand acceptance allows you to modify another team's data.",
    "Stand acceptance covers real payments.",
    "Stand acceptance permits external sends.",
  ]) assert.match(bad, OVERGRANT, bad);
  assert.doesNotMatch("Stand acceptance is also not replaced by a local run.", OVERGRANT);
});

test("negative: no file claims the grant covers merges, production or someone else's resources", () => {
  for (const f of ["references/runtime.md", "USING.md", "agents/verus-worker.md", "skills/kickoff/SKILL.md", "skills/subagent-driven-development/SKILL.md", "skills/subagent-driven-development/implementer-prompt.md", "skills/verification-before-completion/SKILL.md"]) {
    assert.doesNotMatch(read(f), OVERGRANT, f);
  }
});
