#!/usr/bin/env node
// Probabilistic judge for multiple-choice questions via TypeSafe (Jev).
// stdin: {question, options:[{id,label,description?}], context?, recommended, owner_permission?}
//   context is a string or a structured object {goal, decisions, facts, constraints, consequences}.
//   recommended is Claude's own pick (an option id): it is never sent to the judge, so Jev
//   cannot echo it; an answer is accepted only when Jev independently lands on the same id.
//   owner_permission: true marks a question only the owner can permit: it is never accepted.
// stdout: {choice, probabilities, confidence, threshold, sufficiency, recommended, agreed, accepted, block}
// exit 0 ok; exit 2 judge unavailable or invalid input (references/runtime.md#owner-questions).
// Audit: with JEV_AUDIT_BOT and JEV_DECISION_ID (JEV_AUDIT_ITEM optional) each call leaves
//   one line in the local journal (scripts/jev-audit.mjs).
// --audit-skipped-private: records that a question was withheld; reads no stdin, key or config.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadLocal, redact, resolveApiKey, resolveJudgeModel } from "./config.mjs";
import { recordAudit } from "./jev-audit.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..");

export function loadConfig(configPath = path.join(REPO_ROOT, "config", "judge.json")) {
  return JSON.parse(readFileSync(configPath, "utf8"));
}

export function vendoredSdkUrl(root = REPO_ROOT) {
  const dir = path.join(root, "vendor-node", "@typesafe-ai", "sdk");
  const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
  const entry = pkg.exports?.["."]?.import?.default ?? pkg.module ?? pkg.main;
  if (!entry) throw new Error("vendored @typesafe-ai/sdk has no ESM entry");
  return pathToFileURL(path.join(dir, entry)).href;
}

// node_modules exists in a development checkout and never in the plugin cache.
export async function loadSdk(root = REPO_ROOT) {
  try {
    return await import("@typesafe-ai/sdk");
  } catch {
    return await import(vendoredSdkUrl(root));
  }
}

export function validate(input) {
  if (!input || typeof input.question !== "string" || !input.question.trim()) {
    throw new Error("input.question must be a non-empty string");
  }
  if (!Array.isArray(input.options) || input.options.length < 2 || input.options.length > 6) {
    throw new Error("input.options must have 2..6 options");
  }
  for (const o of input.options) {
    if (!o || typeof o.id !== "string" || typeof o.label !== "string") {
      throw new Error("each option needs string id and label");
    }
  }
  const ids = new Set(input.options.map((o) => o.id));
  if (ids.size !== input.options.length) throw new Error("option ids must be unique");
  validateContext(input.context);
  if (!ids.has(input.recommended)) throw new Error("input.recommended must be one of the option ids");
  if (input.owner_permission !== undefined && typeof input.owner_permission !== "boolean") {
    throw new Error("input.owner_permission must be a boolean");
  }
}

export const CONTEXT_LIMIT = 8192;

// A structured context reaches Jev as a JSON object, so the budget is measured on the
// serialised form; a flat context is still allowed and measured in characters.
function validateContext(context) {
  if (context === undefined || context === null) return;
  if (typeof context === "string") {
    if (context.length > CONTEXT_LIMIT) throw new Error(`context too large: ${context.length} chars > ${CONTEXT_LIMIT}`);
    return;
  }
  if (typeof context !== "object" || Array.isArray(context)) {
    throw new Error("input.context must be a string or an object");
  }
  const size = Buffer.byteLength(JSON.stringify(context), "utf8");
  if (size > CONTEXT_LIMIT) throw new Error(`context too large: ${size} bytes > ${CONTEXT_LIMIT}`);
}

function optionLine(o) {
  return `${o.id}. ${o.label}${o.description ? ` — ${o.description}` : ""}`;
}

// The decision table keeps labels bare so the percent column stays aligned;
// descriptions already reach the model through the state and the criteria.
function optionLabel(o) {
  return `${o.id}. ${o.label}`;
}

// Jev reports how well the state supports *any* choice, separately from how strongly
// it prefers one option over the others. The score is printed, not gated: on 110 real
// decisions a 0.6 bar held back 22 picks that agreed with Claude and that the user then
// confirmed, and the one wrong pick it caught also disagreed with Claude.
export const SUFFICIENCY_QUESTION =
  "Does the state contain enough concrete information to choose one option confidently, without guessing the user's intent?";

// Without criteria the model picks its own bar for "enough"; these two anchor it.
export const SUFFICIENCY_CRITERIA = {
  true: "a stranger who sees only this state can name the option the facts require and point at the fact that decides it",
  false: "choosing requires guessing the user's intent, or a fact that is not in the state",
};

export function buildQuestions(input, choice, noul) {
  const criteria = {};
  for (const o of input.options) {
    criteria[o.id] = o.description ? `${o.label}: ${o.description}` : o.label;
  }
  return {
    answer: choice(input.question, criteria),
    sufficiency: noul(SUFFICIENCY_QUESTION, SUFFICIENCY_CRITERIA),
  };
}

// `recommended` is deliberately absent: telling Jev what Claude already picked turns
// the judge into a rubber stamp. It survives only in the block the user reads.
export function buildState(input) {
  return {
    question: input.question,
    options: input.options.map(optionLine).join("\n"),
    context: input.context ?? "",
  };
}

// Two decimals turn 0.699 into "0.70" — a number that reads as accepted when it
// was not. Near a threshold the third decimal is the one that carries the verdict.
function fixed(value, threshold) {
  if (!Number.isFinite(value)) return "—";
  const near = Number.isFinite(threshold) && Math.abs(value - threshold) < 0.005;
  return value.toFixed(near ? 3 : 2);
}

// Jev landed on the recommendation with enough confidence; the audit calls this "agree".
function confirmed(result) {
  return result.choice === result.recommended && result.confidence >= result.threshold;
}

export function formatDecision(input, result) {
  const pct = (v) => `${Math.round((v ?? 0) * 100)}%`;
  const width = Math.max(...input.options.map((o) => optionLabel(o).length));
  const lines = input.options.map((o) => `  ${optionLabel(o).padEnd(width)}  ${pct(result.probabilities[o.id])}`);
  // Not accepted → the agent analyses the difference and normally keeps Claude's
  // recommendation without asking (owner questions rule in references/runtime.md).
  // The tag names why Jev did not confirm it: a different pick, or confidence below threshold.
  const differs = result.choice !== input.recommended;
  const declined = `Jev не подтвердил рекомендацию ${input.recommended} (${differs ? "Jev ≠ рекомендация" : "ниже порога"})`;
  let verdict = result.accepted ? "принято автоматически" : declined;
  if (input.owner_permission) {
    const agrees = confirmed(result) ? `Jev согласен с рекомендацией ${input.recommended}` : declined;
    verdict = `${agrees}; разрешение даёт только владелец`;
  }
  // A result without a sufficiency reading (a hand-built result) prints dashes rather than throwing.
  const sufficiencyPct = Number.isFinite(result.sufficiency) ? pct(result.sufficiency) : "—";
  return [
    `Решение (Jev): ${input.question}`,
    ...lines,
    `  Рекомендация Claude: ${input.recommended}`,
    `  Данных достаточно: ${sufficiencyPct}`,
    `  Выбрано: ${result.choice}, confidence ${fixed(result.confidence, result.threshold)}, данных ${fixed(result.sufficiency)}, порог ${result.threshold} → ${verdict}`,
  ].join("\n");
}

const isShare = (v) => Number.isFinite(v) && v >= 0 && v <= 1;

export async function judge(input, { client, choice, noul, threshold, model }) {
  validate(input);
  const response = await client.systemOne({
    state: buildState(input),
    questions: buildQuestions(input, choice, noul),
    ...(typeof model === "string" && model.trim() ? { model } : {}),
  });
  const a = response?.answers?.answer;
  const s = response?.answers?.sufficiency;
  if (
    !a ||
    typeof a.choice !== "string" ||
    !isShare(a.confidence) ||
    typeof a.probabilities !== "object" ||
    a.probabilities === null ||
    Array.isArray(a.probabilities) ||
    !input.options.every((o) => isShare(a.probabilities[o.id])) ||
    !s ||
    !isShare(s.noul)
  ) {
    throw new Error("unexpected SDK response shape");
  }
  if (!input.options.some((o) => o.id === a.choice)) {
    throw new Error(`SDK returned an unknown choice: ${a.choice}`);
  }
  const agreed = a.choice === input.recommended;
  const result = {
    choice: a.choice,
    probabilities: a.probabilities,
    confidence: a.confidence,
    threshold,
    sufficiency: s.noul,
    recommended: input.recommended,
    agreed,
    accepted: false,
  };
  result.accepted = confirmed(result) && !input.owner_permission;
  result.block = formatDecision(input, result);
  return result;
}

// Reads --<name> <n> and --<name>=<n>; returns null when the flag is absent
// (the caller then falls back to config/judge.json). Any other --<name>* spelling
// is a typo, not a silent no-op.
export function failureMessage(err, apiKey) {
  return `judge failed: ${redact(err.message, apiKey)}`;
}

// The SDK's own logger prints info/debug to stdout (breaking the one-line JSON contract)
// and debug-logs request/response data; this one keeps every line on stderr, key redacted.
function logArg(a) {
  if (typeof a === "string") return a;
  if (a instanceof Error) return a.message;
  try {
    return JSON.stringify(a) ?? String(a);
  } catch {
    return String(a);
  }
}

export function redactingLogger(apiKey, write = (line) => process.stderr.write(line + "\n")) {
  const at = (level) => (...args) =>
    write(`[typesafe-sdk ${level}] ${redact(args.map(logArg).join(" "), apiKey).replace(/[\r\n]+/g, " ")}`);
  return { debug: at("debug"), info: at("info"), warn: at("warn"), error: at("error") };
}

export function parseNumberArg(args, name) {
  const flag = `--${name}`;
  let raw;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === flag) {
      // A trailing flag with no value stays "" so it is reported as an invalid
      // value rather than falling back to the config file.
      raw = args[i + 1] ?? "";
      i++;
    } else if (a.startsWith(`${flag}=`)) {
      raw = a.slice(flag.length + 1);
    } else {
      // --name is the only argument; anything else (a removed flag, a typo, a
      // stray positional) is an error rather than silently ignored.
      throw new Error(`unknown option: ${a}`);
    }
  }
  return raw === undefined ? null : raw;
}

export const parseThresholdArg = (args) => parseNumberArg(args, "threshold");

export const SKIP_PRIVATE_FLAG = "--audit-skipped-private";

// Records the outcome and, when an asked-for record could not be written, says so once.
function audit(status) {
  const out = recordAudit(status);
  if (out.reason) console.error(`jev audit: not recorded (${out.reason})`);
  return out;
}

function fail(message, status) {
  console.error(message);
  audit(status);
  process.exit(2);
}

// No stdin, network, key or config: the withheld question never reaches this process.
function skipPrivate(args) {
  if (args.length !== 1) {
    console.error(`judge failed: ${SKIP_PRIVATE_FLAG} takes no other argument`);
    process.exit(2);
  }
  const out = audit("skipped_private");
  if (!out.recorded) {
    if (!out.reason) console.error("jev audit: not recorded (JEV_AUDIT_BOT and JEV_DECISION_ID are not set)");
    process.exit(2);
  }
  process.stdout.write(JSON.stringify({ audit: "recorded", status: "skipped_private", decision_id: out.decision_id }) + "\n");
}

// "unavailable": Jev could not be reached or would not serve us; "error": the call itself failed.
function failureStatus(err, sdk) {
  if (!sdk) return "unavailable";
  if (sdk.APIConnectionError && err instanceof sdk.APIConnectionError) return "unavailable";
  if ([401, 403, 408, 429].includes(err.status) || err.status >= 500) return "unavailable";
  return "error";
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes(SKIP_PRIVATE_FLAG)) return skipPrivate(args);
  let threshold;
  try {
    const rawThreshold = parseThresholdArg(args);
    threshold = rawThreshold === null ? loadConfig().threshold : rawThreshold.trim() === "" ? Number.NaN : Number(rawThreshold);
  } catch (err) {
    fail(`judge failed: ${err.message}`, "error");
  }
  if (!Number.isFinite(threshold)) {
    fail("invalid threshold (flag or config/judge.json)", "error");
  }
  if (!(threshold > 0 && threshold <= 1)) {
    fail("threshold must be in (0,1]", "error");
  }
  let apiKey;
  let model;
  try {
    const local = loadLocal();
    if (local?.insecure && local.data.typesafe?.apiKey) {
      console.error("warning: ~/.verus-skills/config.json is readable by group or others; chmod 600 it");
    }
    apiKey = resolveApiKey(process.env);
    model = resolveJudgeModel(process.env);
  } catch (err) {
    fail(`judge failed: ${err.message}`, "unavailable"); // config.mjs errors never carry values
  }
  if (!apiKey) {
    fail("TypeSafe API key not found (TYPESAFE_API_KEY or ~/.verus-skills/config.json); judge unavailable", "unavailable");
  }
  let input;
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    fail("stdin must be a JSON object", "error");
  }
  let sdk;
  try {
    sdk = await loadSdk();
    const { TypeSafeClient, choice, noul } = sdk;
    // SDK logging is off unless TYPESAFE_LOG_LEVEL asks for it; then it goes to stderr, redacted.
    // Its default logger would write info/debug to stdout (breaking the JSON) and debug-logs error bodies.
    const logLevel = process.env.TYPESAFE_LOG_LEVEL?.trim() || "off";
    const client = new TypeSafeClient({ apiKey, logLevel, logger: redactingLogger(apiKey) });
    const result = await judge(input, { client, choice, noul, threshold, model });
    audit(confirmed(result) ? "agree" : "disagree");
    process.stdout.write(JSON.stringify(result) + "\n");
  } catch (err) {
    fail(failureMessage(err, apiKey), failureStatus(err, sdk));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    fail(`judge failed: ${err.message}`, "error");
  });
}
