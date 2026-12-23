// The audit record the judge client writes (shared v1 contract). Every run gets a
// throwaway HOME and talks only to a local fake server: the user's journal, key
// and the TypeSafe API are never touched.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../scripts/typesafe-judge.mjs", import.meta.url));
const ID = "3f0c2a9e-1b4d-4c7a-9a2e-5d6f7a8b9c0d";
const AUDIT = { JEV_AUDIT_BOT: "CuratorTest", JEV_AUDIT_ITEM: "17", JEV_DECISION_ID: ID };
const SKIP = ["--audit-skipped-private"];
const INPUT = {
  question: "SYNTHETIC-QUESTION-TEXT",
  options: [{ id: "A", label: "a" }, { id: "B", label: "b" }],
  context: "SYNTHETIC-CONTEXT-TEXT",
  recommended: "A",
};

const TEMP_DIRS = [];
after(() => { for (const d of TEMP_DIRS) rmSync(d, { recursive: true, force: true }); });
function tmpHome() {
  const d = realpathSync(mkdtempSync(path.join(tmpdir(), "jev-audit-home-")));
  TEMP_DIRS.push(d);
  return d;
}

const stateDir = (home) => path.join(home, ".local", "state", "agent-metrics");
const journal = (home) => path.join(stateDir(home), "jev-audit.jsonl");
const records = (home) => readFileSync(journal(home), "utf8").trimEnd().split("\n").map((l) => JSON.parse(l));
const mode = (p) => statSync(p).mode & 0o777;

function reply(choice = "A", confidence = 0.9) {
  return {
    status: 200,
    json: {
      answers: {
        answer: { type: "choice", choice, confidence, probabilities: { A: 0.9, B: 0.1 } },
        sufficiency: { type: "noul", noul: 0.9 },
      },
    },
  };
}

// A valid reply with some fields of the answer replaced.
function patched(fields) {
  const out = reply();
  Object.assign(out.json.answers.answer, fields);
  return out;
}

async function fakeTypeSafe(t, answer = reply()) {
  const seen = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; });
    req.on("end", () => {
      seen.push(body);
      res.writeHead(answer.status, { "content-type": "application/json" });
      res.end(JSON.stringify(answer.json));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { url: `http://127.0.0.1:${server.address().port}`, seen };
}

// `stdin: null` leaves the pipe open: a mode that reads stdin would hang and be killed.
function run({ home, args = [], env = {}, stdin = JSON.stringify(INPUT), url = "http://127.0.0.1:9", key = "ts_DUMMY" }) {
  const { TYPESAFE_API_KEY, TYPESAFE_DEFAULT_MODEL, TYPESAFE_BASE_URL, TYPESAFE_LOG_LEVEL, JEV_AUDIT_BOT, JEV_AUDIT_ITEM, JEV_DECISION_ID, ...clean } = process.env;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      env: { ...clean, HOME: home, TYPESAFE_BASE_URL: url, ...(key ? { TYPESAFE_API_KEY: key } : {}), ...env },
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill(), 20000);
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("error", reject);
    child.on("close", (status) => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
    child.stdin.on("error", () => {});
    if (stdin !== null) child.stdin.end(stdin);
  });
}

test("a received answer is recorded with exactly the v1 fields, private and without any text", async (t) => {
  const api = await fakeTypeSafe(t);
  const home = tmpHome();
  const before = Date.now();
  const r = await run({ home, url: api.url, env: AUDIT });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "");
  const [rec, ...rest] = records(home);
  assert.equal(rest.length, 0);
  assert.deepEqual(Object.keys(rec), ["v", "ts", "bot", "item", "decision_id", "status"]);
  assert.deepEqual({ ...rec, ts: null }, { v: 1, ts: null, bot: "CuratorTest", item: 17, decision_id: ID, status: "agree" });
  assert.match(rec.ts, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.ok(Date.parse(rec.ts) >= before - 1000);
  assert.equal(mode(stateDir(home)), 0o700);
  assert.equal(mode(journal(home)), 0o600);
  assert.doesNotMatch(readFileSync(journal(home), "utf8"), /SYNTHETIC|ts_DUMMY/);
});

test("agree needs the recommended pick at the threshold; anything else received is disagree", async (t) => {
  const home = tmpHome();
  for (const answer of [reply("A", 0.7), reply("A", 0.69), reply("B", 0.99)]) {
    const api = await fakeTypeSafe(t, answer);
    const r = await run({ home, url: api.url, env: AUDIT });
    assert.equal(r.status, 0, r.stderr);
  }
  assert.deepEqual(records(home).map((x) => x.status), ["agree", "disagree", "disagree"]);
});

test("no card means item null, and an upper-case id is stored in lower case", async (t) => {
  const api = await fakeTypeSafe(t);
  const home = tmpHome();
  await run({ home, url: api.url, env: { JEV_AUDIT_BOT: "CuratorTest", JEV_DECISION_ID: ID.toUpperCase() } });
  assert.equal(records(home)[0].item, null);
  assert.equal(records(home)[0].decision_id, ID);
});

const FAILURES = [
  ["no key", "unavailable", { key: null }],
  ["no connection", "unavailable", {}],
  ["a rejected key", "unavailable", { answer: { status: 401, json: { error: "no" } } }],
  ["a rejected request", "error", { answer: { status: 400, json: { error: "no" } } }],
  ["a malformed answer", "error", { answer: { status: 200, json: { answers: {} } } }],
  ["an unknown choice", "error", { answer: reply("Z") }],
  ["unreadable input", "error", { stdin: "not json" }],
  ["a confidence above one", "error", { answer: reply("A", 2) }],
  ["a negative confidence", "error", { answer: reply("A", -1) }],
  ["an empty probability map", "error", { answer: patched({ probabilities: {} }) }],
  ["probabilities as a list", "error", { answer: patched({ probabilities: [0.9, 0.1] }) }],
  ["a probability above one", "error", { answer: patched({ probabilities: { A: 1.5, B: 0.1 } }) }],
];
for (const [label, status, { key, answer, stdin }] of FAILURES) {
  test(`${label} is recorded as ${status}, never as an answer`, async (t) => {
    const api = answer ? await fakeTypeSafe(t, answer) : null;
    const home = tmpHome();
    const r = await run({ home, env: AUDIT, ...(api ? { url: api.url } : {}), ...(key === null ? { key } : {}), ...(stdin ? { stdin } : {}) });
    assert.equal(r.status, 2);
    assert.deepEqual(records(home).map((x) => x.status), [status]);
  });
}

test("without the audit variables nothing is written and nothing is said", async (t) => {
  const api = await fakeTypeSafe(t);
  const home = tmpHome();
  const r = await run({ home, url: api.url });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "");
  assert.equal(existsSync(stateDir(home)), false);
});

const BAD_ENV = [
  ["no bot", { JEV_DECISION_ID: ID }],
  ["a blank bot", { ...AUDIT, JEV_AUDIT_BOT: "  " }],
  ["a bot name with a control character", { ...AUDIT, JEV_AUDIT_BOT: "a\nb" }],
  ["no decision id", { JEV_AUDIT_BOT: "CuratorTest" }],
  ["a non-v4 decision id", { ...AUDIT, JEV_DECISION_ID: "3f0c2a9e-1b4d-1c7a-9a2e-5d6f7a8b9c0d" }],
  ["a card that is not a number", { ...AUDIT, JEV_AUDIT_ITEM: "CC-17" }],
];
for (const [label, env] of BAD_ENV) {
  test(`${label}: the call works as before, warns and writes nothing`, async (t) => {
    const api = await fakeTypeSafe(t);
    const home = tmpHome();
    const r = await run({ home, url: api.url, env });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).accepted, true);
    assert.match(r.stderr, /^jev audit: not recorded \(.+\)\n$/);
    assert.equal(existsSync(journal(home)), false);
  });

  test(`${label}: --audit-skipped-private confirms nothing`, async () => {
    const home = tmpHome();
    const r = await run({ home, args: SKIP, env, stdin: null });
    assert.equal(r.status, 2);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, /jev audit: not recorded/);
    assert.equal(existsSync(journal(home)), false);
  });
}

test("--audit-skipped-private records without stdin, network, key or local config", async (t) => {
  const api = await fakeTypeSafe(t);
  const home = tmpHome();
  // A local config that cannot be parsed proves the mode never opens it.
  mkdirSync(path.join(home, ".verus-skills"));
  writeFileSync(path.join(home, ".verus-skills", "config.json"), "{broken", { mode: 0o600 });
  const r = await run({ home, args: SKIP, url: api.url, env: AUDIT, stdin: null });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "");
  assert.deepEqual(JSON.parse(r.stdout), { audit: "recorded", status: "skipped_private", decision_id: ID });
  assert.equal(api.seen.length, 0);
  assert.deepEqual(records(home).map((x) => [x.status, x.item]), [["skipped_private", 17]]);
});

test("--audit-skipped-private takes no other argument", async () => {
  const home = tmpHome();
  const r = await run({ home, args: [...SKIP, "SYNTHETIC-PRIVATE"], env: AUDIT, stdin: null });
  assert.equal(r.status, 2);
  assert.doesNotMatch(r.stderr, /SYNTHETIC/);
  assert.equal(existsSync(journal(home)), false);
});

test("records are appended and loose permissions are tightened", async () => {
  const home = tmpHome();
  mkdirSync(stateDir(home), { recursive: true });
  writeFileSync(journal(home), '{"kept":true}\n');
  chmodSync(stateDir(home), 0o755);
  chmodSync(journal(home), 0o644);
  await run({ home, args: SKIP, env: AUDIT });
  assert.deepEqual(records(home)[0], { kept: true });
  assert.equal(records(home).length, 2);
  assert.equal(mode(stateDir(home)), 0o700);
  assert.equal(mode(journal(home)), 0o600);
});

test("a partial last line is closed off, so the new record stays readable", async () => {
  const home = tmpHome();
  mkdirSync(stateDir(home), { recursive: true });
  writeFileSync(journal(home), '{"v":1,"ts":"2026');
  await run({ home, args: SKIP, env: AUDIT });
  await run({ home, args: SKIP, env: AUDIT });
  const lines = readFileSync(journal(home), "utf8").split("\n");
  assert.equal(lines.length, 4);
  assert.equal(lines[0], '{"v":1,"ts":"2026');
  assert.deepEqual(lines.slice(1, 3).map((l) => JSON.parse(l).status), ["skipped_private", "skipped_private"]);
});

// Ids "0" and "1" are also array indices, so only the shape can tell a list from a map.
test("with numeric option ids a probability list is still an error and a keyed map an answer", async (t) => {
  const stdin = JSON.stringify({ ...INPUT, options: [{ id: "0", label: "a" }, { id: "1", label: "b" }], recommended: "0" });
  const home = tmpHome();
  for (const probabilities of [[0.9, 0.1], { 0: 0.9, 1: 0.1 }]) {
    const api = await fakeTypeSafe(t, patched({ choice: "0", probabilities }));
    await run({ home, url: api.url, env: AUDIT, stdin });
  }
  assert.deepEqual(records(home).map((x) => x.status), ["error", "agree"]);
});

// Each entry leaves the journal unwritable and returns what must stay untouched.
const BROKEN = [
  ["the state directory is a file", (home) => {
    mkdirSync(path.dirname(stateDir(home)), { recursive: true });
    writeFileSync(stateDir(home), "x");
    return stateDir(home);
  }],
  ["the journal is a symlink", (home) => {
    mkdirSync(stateDir(home), { recursive: true });
    const target = path.join(home, "elsewhere");
    writeFileSync(target, "x");
    symlinkSync(target, journal(home));
    return target;
  }],
  ["the state directory is a symlink", (home) => {
    const target = path.join(home, "elsewhere");
    mkdirSync(target);
    mkdirSync(path.dirname(stateDir(home)), { recursive: true });
    symlinkSync(target, stateDir(home));
    return null;
  }],
  ["the journal is a FIFO", (home) => {
    mkdirSync(stateDir(home), { recursive: true });
    execFileSync("mkfifo", [journal(home)]);
    return null;
  }],
];
for (const [label, breakIt] of BROKEN) {
  test(`${label}: the judge still answers, with one warning that names no path`, async (t) => {
    const api = await fakeTypeSafe(t);
    const home = tmpHome();
    const untouched = breakIt(home);
    const r = await run({ home, url: api.url, env: AUDIT });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).accepted, true);
    assert.match(r.stderr, /^jev audit: not recorded \([\w -]+\)\n$/);
    assert.ok(!r.stderr.includes(home));
    if (untouched) assert.equal(readFileSync(untouched, "utf8"), "x");
    if (label.includes("directory is a symlink")) assert.equal(existsSync(path.join(home, "elsewhere", "jev-audit.jsonl")), false);
  });
}

test("a permission question is never auto-accepted, though Jev's agreement is recorded", async (t) => {
  const api = await fakeTypeSafe(t);
  const home = tmpHome();
  const r = await run({ home, url: api.url, env: AUDIT, stdin: JSON.stringify({ ...INPUT, owner_permission: true }) });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.accepted, false);
  assert.match(out.block, /разрешение даёт только владелец/);
  assert.doesNotMatch(out.block, /принято автоматически/);
  assert.equal(api.seen[0].includes("owner_permission"), false);
  assert.equal(records(home)[0].status, "agree");
});

test("a permission flag that is not a boolean is refused before anything is sent", async (t) => {
  const api = await fakeTypeSafe(t);
  const r = await run({ home: tmpHome(), url: api.url, stdin: JSON.stringify({ ...INPUT, owner_permission: "yes" }) });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /owner_permission must be a boolean/);
  assert.equal(api.seen.length, 0);
});
