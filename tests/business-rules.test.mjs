import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../skills/" + path, import.meta.url), "utf8")
  .replace(/\s+/g, " ");

function checkVariants(text) {
  for (const term of ["role", "ownership", "visibility", "funding source", "status",
    "partial payment", "retry", "indirect", "UI", "API", "balance", "face value", "limits", "fees"]) {
    assert.ok(text.includes(term), "missing " + term);
  }
}

test("kickoff records sourced rules in both design paths, including pre-approved work", () => {
  const kickoff = read("kickoff/SKILL.md");
  assert.match(kickoff, /approved design.*business rules.*without repeating the interview/i);
  const context = kickoff.split("## 2. Explore context")[1].split("## 2b.")[0];
  checkVariants(context);
  assert.match(context, /source.*condition.*observable result/i);
  assert.match(context, /chat design.*spec/i);
  assert.match(context, /never invent/i);
});

test("review carries available rules into the prompt and supports standalone review", () => {
  const build = read("review/SKILL.md").split("## 1. Build the prompt")[1].split("## 2. Launch")[0];
  assert.match(build, /full text of `reviewer.md`.*verbatim/);
  assert.match(build, /business rules.*sources.*when available/i);
  const reviewer = read("review/reviewer.md");
  const checks = reviewer.split("**Business behavior:**")[1].split("**Code quality:**")[0];
  checkVariants(checks);
  assert.match(checks, /without kickoff.*contract/i);
  assert.match(checks, /trace.*final consumer/i);
  assert.match(checks, /BASE.*pre-existing.*no BASE/i);
  assert.match(checks, /disprove.*upstream guards.*downstream corrections.*contrary tests/i);
  assert.match(checks, /drop refuted claims/i);

  const finding = reviewer.split("For the curator,")[1].split("P0 =")[0];
  assert.match(finding, /reachable scenario.*actor.*starting state.*action/i);
  assert.match(finding, /observable expected result with source.*actual outcome traced in code.*same line/i);
  assert.match(finding, /identify static predictions.*base comparison when available/i);
});
