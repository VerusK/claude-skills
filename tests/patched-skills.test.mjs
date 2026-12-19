import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = new URL("../skills/", import.meta.url).pathname;

function walk(dir) {
  return readdirSync(dir).flatMap((e) => {
    const p = path.join(dir, e);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test("no superpowers: namespace references remain in skills/", () => {
  const hits = walk(root).filter((f) => /\.md$/.test(f) && /superpowers:/.test(readFileSync(f, "utf8")));
  assert.deepEqual(hits.map((f) => path.relative(root, f)), []);
});

test("no docs/superpowers paths remain in skills/", () => {
  const hits = walk(root).filter((f) => /\.md$/.test(f) && /docs\/superpowers\//.test(readFileSync(f, "utf8")));
  assert.deepEqual(hits.map((f) => path.relative(root, f)), []);
});

test("SDD final review routes to review and keeps the SDD rules", () => {
  const sdd = readFileSync(path.join(root, "subagent-driven-development/SKILL.md"), "utf8");
  assert.match(sdd, /review <MERGE_BASE>/);
  assert.doesNotMatch(sdd, /using-git-worktrees/);
  assert.doesNotMatch(sdd, /executing-plans/);
  assert.doesNotMatch(sdd, /requesting-code-review/);
  assert.doesNotMatch(sdd, /more capable model/);
  assert.match(sdd, /without the teammate `name`/);
});

test("no model-tier escalation advice remains in SDD prompts", () => {
  for (const f of ["implementer-prompt.md", "task-reviewer-prompt.md", "re-review-prompt.md"]) {
    const body = readFileSync(path.join(root, "subagent-driven-development", f), "utf8");
    assert.doesNotMatch(body, /more capable model/);
  }
});

test("writing-plans routes to docs/plans/ and plan-review", () => {
  const wp = readFileSync(path.join(root, "writing-plans/SKILL.md"), "utf8");
  assert.match(wp, /docs\/plans\//);
  assert.match(wp, /plan-review/);
});

const HANDOFFS = [
  ["kickoff/SKILL.md", "spec-review"],
  ["kickoff/SKILL.md", "test-driven-development"],
  ["writing-plans/SKILL.md", "plan-review"],
  ["writing-plans/SKILL.md", "subagent-driven-development"],
  ["plan-review/SKILL.md", "subagent-driven-development"],
  ["spec-review/SKILL.md", "writing-plans"],
  ["subagent-driven-development/SKILL.md", "review"],
  ["subagent-driven-development/SKILL.md", "finishing-a-development-branch"],
  ["review/SKILL.md", "finishing-a-development-branch"],
];

test("every hand-off names the plugin form of the target skill", () => {
  for (const [file, target] of HANDOFFS) {
    const body = readFileSync(path.join(root, file), "utf8");
    assert.match(
      body,
      new RegExp("`" + target + "` \\(`verus-skills:" + target + "` when installed as a plugin\\)"),
      `${file} does not name verus-skills:${target}`,
    );
  }
});

test("USING.md states how skills are addressed before it lists any of them", () => {
  const using = readFileSync(new URL("../USING.md", import.meta.url), "utf8");
  assert.match(using, /verus-skills:<name>/);
  assert.ok(
    using.indexOf("verus-skills:<name>") < using.indexOf("## The flow"),
    "the addressing rule must come before the skill lists",
  );
});

test("SDD names the plugin form in both finishing-a-development-branch hand-offs", () => {
  const sdd = readFileSync(path.join(root, "subagent-driven-development/SKILL.md"), "utf8");
  const hits = sdd.match(/`finishing-a-development-branch` \(`verus-skills:finishing-a-development-branch` when installed as a plugin\)/g) ?? [];
  assert.ok(hits.length >= 2, `expected the plugin form at both hand-offs, found ${hits.length}`);
});

const RUNTIME_LINK = "../../references/runtime.md";
const claudeLine = (tier, file) =>
  `Claude Code: \`subagent_type\` = \`verus-${tier}\` (\`verus-skills:verus-${tier}\` when installed as a plugin), unnamed, in the background, ` +
  // the scoped re-review is the one dispatch that passes a model: Sonnet (owner decision 2026-12-03)
  (file === "subagent-driven-development/re-review-prompt.md" ? "`model` = `sonnet`" : "no `model` parameter.");
// file (relative to skills/) → the tiers of its dispatch sites, one entry per site
const DISPATCH_SITES = {
  "subagent-driven-development/implementer-prompt.md": ["worker"],
  "subagent-driven-development/task-reviewer-prompt.md": ["reviewer"],
  "subagent-driven-development/re-review-prompt.md": ["reviewer"],
  "writing-plans/plan-document-reviewer-prompt.md": ["reviewer"],
  "plan-review/SKILL.md": ["reviewer"],
  "spec-review/SKILL.md": ["reviewer"],
  "review/SKILL.md": ["reviewer", "worker"],
  "kickoff/SKILL.md": ["explorer"],
};

test("every dispatch site retains Claude roles and resolves the shared Codex runtime adapter", () => {
  let sites = 0;
  for (const [file, tiers] of Object.entries(DISPATCH_SITES)) {
    const body = readFileSync(path.join(root, file), "utf8");
    for (const tier of new Set(tiers)) {
      const n = body.split(claudeLine(tier, file)).length - 1;
      assert.equal(n, tiers.filter((t) => t === tier).length, `${file}: Claude Code line for verus-${tier}`);
    }
    assert.ok(body.includes(RUNTIME_LINK), `${file}: no runtime adapter`);
    const adapter = path.resolve(root, path.dirname(file), RUNTIME_LINK);
    assert.ok(statSync(adapter).isFile(), `${file}: broken runtime reference`);
    for (const tier of new Set(tiers)) {
      const role = readFileSync(path.resolve(root, "..", "agents", `verus-${tier}.md`), "utf8");
      assert.ok(role.replace(/^---\n[\s\S]*?\n---\n/, "").trim(), `${file}: empty role contract`);
    }
    assert.doesNotMatch(body, /general-purpose/, file);
    assert.doesNotMatch(body, /model: opus/, file);
    // a `name:` parameter in a dispatch opens a window; the file's own frontmatter `name:` is not a dispatch
    assert.doesNotMatch(body.replace(/^---\n[\s\S]*?\n---\n/, ""), /^\s*name:/m, file);
    assert.doesNotMatch(body, /e\.g\. a Codex session/, file);
    sites += tiers.length;
  }
  assert.equal(sites, 9);
});

test("verus-worker defaults to Sonnet and guarded routing preserves reviewer limits", () => {
  const read = (f) => readFileSync(path.join(root, f), "utf8");
  const agent = readFileSync(path.resolve(root, "..", "agents", "verus-worker.md"), "utf8");
  assert.match(agent, /^model: sonnet$/m);
  assert.match(agent, /^effort: high$/m);
  for (const f of ["subagent-driven-development/SKILL.md", "subagent-driven-development/implementer-prompt.md", "review/SKILL.md"]) {
    const body = read(f);
    assert.match(body, /#worker-routing/, f);
    assert.doesNotMatch(body, /always Sonnet|still on Sonnet/, f);
    assert.doesNotMatch(body, /pass `model` = `opus`/, f);
    assert.doesNotMatch(body, /add `model` = `opus`/, f);
    assert.doesNotMatch(body, /dispatch the same `verus-worker` with `model` = `opus`/, f);
  }
  const runtime = readFileSync(path.resolve(root, "..", "references/runtime.md"), "utf8");
  assert.doesNotMatch(runtime, /adding `model` = `opus`/);
  assert.match(runtime, /Sonnet high.*complex design.*financial operations.*concurrent state changes.*Opus medium/);
  assert.match(runtime, /guard worker-account --model .*--effort .*--project/);
  assert.match(runtime, /Honor the returned account and launch mode/);
  assert.match(runtime, /If that cannot run, report BLOCKED/);
  assert.match(runtime, /Native subagents within an admitted session do not reserve subscriptions/);
  assert.match(runtime, /Claude is unavailable.*Codex.*gpt-6.3-astra.*medium/);
  const sdd = read("subagent-driven-development/SKILL.md");
  assert.match(sdd, /One round per task/);
  assert.doesNotMatch(sdd, /Five rounds maximum|Rounds 4-5|fix round <R>\/5/);
  assert.match(sdd, /re-review is scoped and runs on Sonnet/);
  assert.match(read("subagent-driven-development/re-review-prompt.md"), /`model` = `sonnet`/);
  assert.match(read("review/SKILL.md"), /At most two fix waves/);
});

test("the SDD model rule and the routing docs describe both hosts", () => {
  const sdd = readFileSync(path.join(root, "subagent-driven-development/SKILL.md"), "utf8");
  assert.match(sdd, /config\/models\.json/);
  assert.doesNotMatch(sdd, /Always pass the model explicitly/);
  for (const doc of ["../USING.md", "../CLAUDE.md"]) {
    const body = readFileSync(new URL(doc, import.meta.url), "utf8");
    assert.doesNotMatch(body, /model: opus/, doc);
    assert.match(body, /verus-worker/, doc);
  }
  const using = readFileSync(new URL("../USING.md", import.meta.url), "utf8");
  assert.match(using, /spawn_agent/);
  assert.match(using, /subagent_type/);
});

const launchBlock = (file) => {
  const body = readFileSync(path.join(root, file), "utf8");
  return body.slice(body.indexOf("## 2. Launch the external reviewer"), body.indexOf("## 3."));
};

test("every external review keeps one reviewer session per review", () => {
  const SESSION_RE = {
    "plan-review/SKILL.md": /SESSION="\$\(git rev-parse --show-toplevel\)\/\.context\/plan-review-\$\(basename "\$ROUND1_REPORT" \.md\)-session"/,
    "spec-review/SKILL.md": /SESSION="\$\(git rev-parse --show-toplevel\)\/\.context\/spec-review-\$\(basename "\$ROUND1_REPORT" \.md\)-session"/,
    "review/SKILL.md": /SESSION="\$\(git rev-parse --show-toplevel\)\/\.context\/review-\$\(printf '%s' "\$BRANCH" \| tr '\/' '-'\)\$SUFFIX-session"/,
  };
  for (const [file, re] of Object.entries(SESSION_RE)) {
    const body = readFileSync(path.join(root, file), "utf8");
    const launch = launchBlock(file);
    assert.match(launch, re, file);
    assert.match(launch, /\[ "\$ROUND" = 1 \] && bash "\$SKILLS_REPO\/scripts\/reviewer\.sh" --close-session "\$SESSION"/, file);
    assert.match(launch, /--session-file "\$SESSION"/, file);
    assert.match(launch, /^echo "SESSION=\$SESSION"$/m, `${file}: section 2 prints SESSION for section 6`);
    assert.match(body, /SESSION="<the SESSION printed by section 2>"/, `${file}: section 6 takes the printed value`);
    assert.doesNotMatch(body, /the SESSION value from section 2/, `${file}: no placeholder the agent must rebuild by hand`);
    const handOff = body.slice(body.indexOf("## 6. Hand off"));
    assert.match(handOff, /--close-session "\$SESSION"/, `${file}: closes the session at the end`);
    assert.match(body, /Whenever this skill stops[^\n]*--close-session/, `${file}: rule for every exit`);
  }
  assert.doesNotMatch(launchBlock("review/SKILL.md"), /ROUND1_REPORT/, "review's session must not depend on a report");
  assert.match(readFileSync(path.join(root, "review/SKILL.md"), "utf8"), /^echo "SUFFIX=\$SUFFIX"$/m, "section 0 prints SUFFIX for section 2");
});

test("review keys its session by branch and scope, so the next review of the same scope finds an interrupted one", () => {
  const line = launchBlock("review/SKILL.md").split("\n").find((l) => l.startsWith("SESSION="));
  assert.ok(line, "no SESSION= line in review's launch block");
  assert.doesNotMatch(line, /REPORT|date/, "the session must not depend on the report name or the date");
  const repo = realpathSync(mkdtempSync(path.join(tmpdir(), "review-session-")));
  try {
    execFileSync("git", ["init", "-q"], { cwd: repo });
    execFileSync("git", ["checkout", "-q", "-b", "feat/x"], { cwd: repo });
    const session = (suffix) =>
      execFileSync("bash", ["-c", `BRANCH="$(git branch --show-current)"\nSUFFIX="${suffix}"\n${line}\nprintf '%s' "$SESSION"`], { cwd: repo, encoding: "utf8" });
    assert.equal(session(""), path.join(repo, ".context", "review-feat-x-session"));
    assert.equal(session("-all"), path.join(repo, ".context", "review-feat-x-all-session"));
    assert.equal(session("-scripts-reviewer-sh"), path.join(repo, ".context", "review-feat-x-scripts-reviewer-sh-session"));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

// C1: every report form the distro hands to executors and reviewers asks for "Not verified and why".
const NOT_VERIFIED = /Not verified and why/;
const AGENTS = new URL("../agents/", import.meta.url).pathname;

test("verus-worker role requires a Not verified and why section and forbids a duplicate", () => {
  const body = readFileSync(path.join(AGENTS, "verus-worker.md"), "utf8");
  assert.match(body, NOT_VERIFIED);
  assert.match(body, /do not add a second/);
});

test("SDD implementer report format, fix report and status contract carry Not verified", () => {
  const body = readFileSync(path.join(root, "subagent-driven-development/implementer-prompt.md"), "utf8");
  const format = body.slice(body.indexOf("## Report Format"));
  assert.match(format, /\*\*Not verified and why\*\* \(mandatory\)/);
  assert.match(format, /- Not verified: one line, or "nothing"/);
  const fix = body.slice(body.indexOf("## After Review Findings"), body.indexOf("## Report Format"));
  assert.match(fix, NOT_VERIFIED);
});

test("SDD controller rejects a report without the part and lists it in the final message", () => {
  const sdd = readFileSync(path.join(root, "subagent-driven-development/SKILL.md"), "utf8");
  assert.match(sdd, /A report without it is incomplete/);
  assert.match(sdd, /final message also carries \*\*Not verified and why\*\*/);
});

test("finishing-a-development-branch closes with a Not verified and why report", () => {
  const fin = readFileSync(path.join(root, "finishing-a-development-branch/SKILL.md"), "utf8");
  assert.match(fin, /## Final report/);
  assert.match(fin, NOT_VERIFIED);
});

test("review report template has exactly one Not verified and why heading, before the end marker", () => {
  const rev = readFileSync(path.join(root, "review/reviewer.md"), "utf8");
  const headings = rev.match(/^## Not verified and why$/gm) ?? [];
  assert.equal(headings.length, 1);
  assert.ok(rev.indexOf("## Not verified and why") < rev.indexOf("<!-- end of review -->"));
  assert.match(readFileSync(path.join(root, "review/SKILL.md"), "utf8"), NOT_VERIFIED);
});

test("SDD preserves review stops and supplies the actual plan", () => {
  const sdd = readFileSync(path.join(root, "subagent-driven-development/SKILL.md"), "utf8").split("## Final Review")[1];
  assert.match(sdd, /pass `PLAN_FILE` as `PLAN`/);
  assert.match(sdd, /BLOCK, report-only mode, a red suite.*stop/);
  assert.doesNotMatch(sdd, /invoke it (yourself|here) only|no second fix wave|exactly one re-review/i);
  assert.match(readFileSync(path.join(root, "review/SKILL.md"), "utf8"), /PLAN_FILE.*exclude.*\.review\.md/);
  assert.match(readFileSync(path.join(root, "../README.md"), "utf8"), /An SDD task gets at most one review and one re-review/);
});

test("three rounds of spec and plan reports leave only unrelated dirt", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "review-handoff-"));
  const run = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  try {
    run("init", "-q");
    run("config", "user.name", "Reviewer");
    run("config", "user.email", "test@example.com");
    for (const kind of ["spec", "plan"]) {
      const skill = readFileSync(path.join(root, kind + "-review/SKILL.md"), "utf8");
      const command = skill.match(/^git add -- "\$REPORT".*/m)?.[0];
      assert.ok(command);
      const report = "docs/" + kind + "s/example.review.md";
      execFileSync("bash", ["-ec", `
        REPORT="$1"
        mkdir -p "$(dirname "$REPORT")"
        ARCHIVES=("$REPORT.round1.md" "$REPORT.round2.md")
        touch "$REPORT" "\${ARCHIVES[@]}"
        ${command}
      `, "bash", report], { cwd: dir });
      assert.equal(run("status", "--porcelain"), "");
    }
    assert.equal(run("ls-files").trim().split("\n").length, 6);
    execFileSync("touch", ["other"], { cwd: dir });
    assert.equal(run("status", "--porcelain"), "?? other\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
