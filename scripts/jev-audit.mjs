// Local audit of Jev decisions: the shared v1 contract, read by agent-metrics.
// One JSONL line per call: v, ts, bot, item, decision_id, status. No texts, no
// paths, nothing sensitive. Recording never throws and never blocks the caller.
import { chmodSync, closeSync, constants, fchmodSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export const AUDIT_ENV = ["JEV_AUDIT_BOT", "JEV_AUDIT_ITEM", "JEV_DECISION_ID"];
const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// Control, format and line-separator characters; the reader rejects such names.
const UNPRINTABLE = /[\p{C}\p{Zl}\p{Zp}]/u;

export function auditPath(home = homedir()) {
  return path.join(home, ".local", "state", "agent-metrics", "jev-audit.jsonl");
}

// null: the caller asked for no audit. { reason }: it did, but the values are unusable.
function auditFields(env) {
  if (AUDIT_ENV.every((name) => !env[name])) return null;
  const bot = (env.JEV_AUDIT_BOT ?? "").trim();
  const item = env.JEV_AUDIT_ITEM ?? "";
  const id = env.JEV_DECISION_ID ?? "";
  if (!bot || bot.length > 100 || UNPRINTABLE.test(bot)) return { reason: "JEV_AUDIT_BOT is not a bot name" };
  if (!UUID4.test(id)) return { reason: "JEV_DECISION_ID is not a UUIDv4" };
  // A wrong card must not turn into "no card": better no record than a false one.
  if (item && !(/^[1-9]\d*$/.test(item) && Number.isSafeInteger(Number(item)))) return { reason: "JEV_AUDIT_ITEM is not a card number" };
  return { bot, item: item ? Number(item) : null, decision_id: id.toLowerCase() };
}

function refuse(reason) {
  return Object.assign(new Error(reason), { reason });
}

function own(stats) {
  return typeof process.getuid !== "function" || stats.uid === process.getuid();
}

// O_NOFOLLOW refuses a symlinked journal; O_NONBLOCK keeps a FIFO from hanging the call.
function append(file, line) {
  const dir = path.dirname(file);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const d = lstatSync(dir);
  if (!d.isDirectory() || !own(d)) throw refuse("unsafe state directory");
  if ((d.mode & 0o777) !== 0o700) chmodSync(dir, 0o700);
  const { O_RDWR, O_APPEND, O_CREAT, O_NOFOLLOW = 0, O_NONBLOCK = 0 } = constants;
  const fd = openSync(file, O_RDWR | O_APPEND | O_CREAT | O_NOFOLLOW | O_NONBLOCK, 0o600);
  try {
    const f = fstatSync(fd);
    if (!f.isFile() || !own(f)) throw refuse("unsafe journal file");
    if ((f.mode & 0o777) !== 0o600) fchmodSync(fd, 0o600);
    // An interrupted write leaves a line without its newline: close it off, or both records are lost.
    const last = Buffer.alloc(1);
    const cut = f.size > 0 && readSync(fd, last, 0, 1, f.size - 1) === 1 && last[0] !== 0x0a;
    const data = cut ? `\n${line}` : line;
    if (writeSync(fd, data) !== Buffer.byteLength(data)) throw refuse("short write");
  } finally {
    closeSync(fd);
  }
}

// Returns { recorded, decision_id?, reason? }; reason is absent when no audit was asked for.
export function recordAudit(status, { env = process.env, home, now = () => new Date() } = {}) {
  try {
    const fields = auditFields(env);
    if (!fields) return { recorded: false };
    if (fields.reason) return { recorded: false, reason: fields.reason };
    const { bot, item, decision_id } = fields;
    append(auditPath(home), JSON.stringify({ v: 1, ts: now().toISOString(), bot, item, decision_id, status }) + "\n");
    return { recorded: true, decision_id };
  } catch (err) {
    // Node's own messages carry the path; only the code is safe to print.
    return { recorded: false, reason: err.reason ?? err.code ?? "write failed" };
  }
}
