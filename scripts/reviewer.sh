#!/usr/bin/env bash
# External reviewer launcher: Orca-managed Codex -> `codex exec` -> exit 3.
# Usage: reviewer.sh --prompt-file F --output REL_OUT --title T [--timeout-min N] [--session-file S] [--repo DIR] | --close-session S
# Exit: 0 report written; 3 no external reviewer available; 1 usage error, or an
# Orca reviewer terminal that could not be closed (left in the session file).
set -uo pipefail

PROMPT_FILE=""; OUTPUT=""; TITLE=""; TIMEOUT_MIN=15; SESSION_FILE=""; REPO=""; CLOSE_SESSION=""
need_value() { [ "$1" -ge 2 ] || { echo "missing value for $2" >&2; exit 1; }; }
while [ $# -gt 0 ]; do
  case "$1" in
    --prompt-file) need_value $# "$1"; PROMPT_FILE="$2"; shift 2;;
    --output) need_value $# "$1"; OUTPUT="$2"; shift 2;;
    --title) need_value $# "$1"; TITLE="$2"; shift 2;;
    --timeout-min) need_value $# "$1"; TIMEOUT_MIN="$2"; shift 2;;
    --session-file) need_value $# "$1"; SESSION_FILE="$2"; shift 2;;
    --repo) need_value $# "$1"; REPO="$2"; shift 2;;
    --close-session) need_value $# "$1"; CLOSE_SESSION="$2"; shift 2;;
    *) echo "unknown arg: $1" >&2; exit 1;;
  esac
done
# --close-session <file>: end one review's Orca session. Closes only the terminal
# named in the file, removes the file, and never fails the caller.
if [ -n "$CLOSE_SESSION" ]; then
  if [ -f "$CLOSE_SESSION" ]; then
    H="$(cat "$CLOSE_SESSION" 2>/dev/null)"
    if [ -n "$H" ] && command -v orca >/dev/null 2>&1; then
      orca terminal close --terminal "$H" --json >/dev/null 2>&1 || true
    fi
    rm -f "$CLOSE_SESSION"
  fi
  exit 0
fi
if [ -z "$PROMPT_FILE" ] || [ -z "$OUTPUT" ] || [ -z "$TITLE" ]; then
  echo "usage: reviewer.sh --prompt-file F --output REL_OUT --title T [--timeout-min N] [--session-file S] [--repo DIR] | --close-session S" >&2
  exit 1
fi
case "$OUTPUT" in
  /*) echo "--output must be repo-relative" >&2; exit 1;;
esac
# A non-numeric or zero budget would make every poll loop exit instantly.
case "$TIMEOUT_MIN" in
  ''|*[!0-9]*) TIMEOUT_MIN="";;
esac
if [ -z "$TIMEOUT_MIN" ] || [ "$TIMEOUT_MIN" -lt 1 ]; then
  echo "--timeout-min must be a positive integer" >&2
  echo "usage: reviewer.sh --prompt-file F --output REL_OUT --title T [--timeout-min N] [--session-file S] [--repo DIR] | --close-session S" >&2
  exit 1
fi
[ -f "$PROMPT_FILE" ] || { echo "prompt file not found: $PROMPT_FILE" >&2; exit 1; }
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null)}"
[ -d "$REPO" ] || { echo "not inside a git repo; pass --repo" >&2; exit 1; }
REPO="$(cd "$REPO" && pwd -P)"   # absolute and physical: Orca resolves path: selectors in its own process
NODE_BIN="${NODE:-node}"
ORCA_DISABLED=""
NODE_OK=1
command -v "$NODE_BIN" >/dev/null 2>&1 || { echo "node not found; Orca path disabled, config ignored (env or default only)" >&2; ORCA_DISABLED=1; NODE_OK=""; }

# Codex model / reasoning effort come from scripts/config.mjs (env > local
# ~/.verus-skills/config.json > config/models.json > default). Without node the
# config cannot be read, so only env counts and the built-in defaults below apply
# (the same values as config/models.json); "default" passes no flag at all.
# Locate this script: BASH_SOURCE survives sourcing, and symlinks (including
# relative ones, and chains of them) are followed before taking the dirname.
SELF="${BASH_SOURCE[0]:-$0}"
HOPS=0
while [ -L "$SELF" ] && [ "$HOPS" -lt 40 ]; do
  LINK="$(readlink "$SELF")"
  case "$LINK" in
    /*) SELF="$LINK";;
    *) SELF="$(dirname "$SELF")/$LINK";;
  esac
  HOPS=$(( HOPS + 1 ))
done
SELF_DIR="$(cd "$(dirname "$SELF")" 2>/dev/null && pwd -P)"
if [ -n "$NODE_OK" ]; then
  # config.mjs prints its own field-only error ("config: …"); never echo config values here.
  CFG_OUT="$("$NODE_BIN" "${SELF_DIR:-.}/config.mjs" codex)" || exit 1
  CODEX_MODEL="$(printf '%s\n' "$CFG_OUT" | sed -n 1p)"
  CODEX_REASONING="$(printf '%s\n' "$CFG_OUT" | sed -n 2p)"
else
  CODEX_MODEL="${REVIEWER_CODEX_MODEL:-gpt-6.3-astra}"
  CODEX_REASONING="${REVIEWER_CODEX_REASONING:-medium}"
  # The single-token rule config.mjs applies (/^[\w.:[\]-]+$/); the value is never echoed.
  TOKEN_RE='^[][A-Za-z0-9_.:-]+$'
  [[ "$CODEX_MODEL" =~ $TOKEN_RE ]] || { echo "config: REVIEWER_CODEX_MODEL must be a single token" >&2; exit 1; }
  [[ "$CODEX_REASONING" =~ $TOKEN_RE ]] || { echo "config: REVIEWER_CODEX_REASONING must be a single token" >&2; exit 1; }
fi
# CODEX_FLAGS goes into the Orca --command string, which a shell parses: quote each
# argument, since a token may hold [ ] (a glob to sh/bash, "no matches found" in zsh).
CODEX_FLAGS=""
[ "$CODEX_MODEL" != "default" ] && CODEX_FLAGS="$CODEX_FLAGS -m $(printf '%q' "$CODEX_MODEL")"
[ "$CODEX_REASONING" != "default" ] && CODEX_FLAGS="$CODEX_FLAGS -c $(printf '%q' "model_reasoning_effort=$CODEX_REASONING")"

# Stage the prompt inside the repo so a sandboxed Codex can read it.
mkdir -p "$REPO/.context" "$REPO/$(dirname "$OUTPUT")"
if [ -d "$REPO/.git" ] || [ -f "$REPO/.git" ]; then
  # NB: in a linked worktree git reads <common-dir>/info/exclude, not <gitdir>/info/exclude.
  EXCL="$(cd "$REPO" && git rev-parse --path-format=absolute --git-path info/exclude 2>/dev/null)"
  if [ -z "$EXCL" ]; then # git < 2.31 has no --path-format
    # NB: never default the common dir to "." — a failing rev-parse would then
    # create <repo>/info/exclude inside the working tree.
    COMMON=""
    GCD="$(cd "$REPO" && git rev-parse --git-common-dir 2>/dev/null)"
    [ -n "$GCD" ] && COMMON="$(cd "$REPO" && cd "$GCD" 2>/dev/null && pwd)"
    [ -n "${COMMON:-}" ] && EXCL="$COMMON/info/exclude"
  fi
  if [ -n "$EXCL" ]; then
    mkdir -p "$(dirname "$EXCL")"
    # A repo that already ignores .context/ (its own .gitignore, a global one)
    # needs no exclude entry — never write one it did not ask for.
    git -C "$REPO" check-ignore -q .context 2>/dev/null ||
      grep -qx '\.context/' "$EXCL" 2>/dev/null ||
      echo '.context/' >> "$EXCL"
  else
    echo "warning: could not locate info/exclude; .context/ not excluded" >&2
  fi
fi
PROMPT_REL=".context/${TITLE}-prompt.md"
cp "$PROMPT_FILE" "$REPO/$PROMPT_REL"
rm -f "$REPO/$OUTPUT"

json_get() { # json_get '<js expr over j>'  (reads stdin)
  "$NODE_BIN" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{let j;try{j=JSON.parse(s)}catch{process.exit(1)};const v=(function(j){return eval(process.argv[1])})(j);if(v===undefined||v===null||v===false){process.exit(1)};process.stdout.write(String(v))})' "$1"
}
# Prefer the documented shapes, then fall back to a generic walk for any {handle:"…"}.
find_handle() { json_get '(j&&j.result&&j.result.terminal&&j.result.terminal.handle)||(j&&j.result&&j.result.startupTerminal&&j.result.startupTerminal.handle)||(function f(o){if(!o||typeof o!=="object")return;if(typeof o.handle==="string")return o.handle;for(const v of Object.values(o)){const r=f(v);if(r)return r}})(j)'; }

# The reviewer streams the report and can pause between writes long enough for
# the TUI to look idle, so neither "the file exists" nor "its size held still"
# means "finished". reviewer.md makes every reviewer end the report with
# END_MARKER as its last line; both the Orca and the codex-exec path accept the
# report only once that line is its last non-empty line, and the Orca path only
# then closes a session-less terminal.
END_MARKER='<!-- end of review -->'
report_complete() { [ "$(grep -v '^[[:space:]]*$' "$REPO/$OUTPUT" 2>/dev/null | tail -1)" = "$END_MARKER" ]; }
wait_for_report_end() { # poll for the end marker for N seconds
  local deadline=$(( $(date +%s) + $1 ))
  while [ "$(date +%s)" -lt "$deadline" ]; do
    report_complete && return 0
    sleep 5
  done
  report_complete
}

# Codex's TUI can sit on a question (directory trust, an approval) that
# `tui-idle` cannot tell from readiness; Orca reports it as agentWait.
stuck_on_prompt() { # stuck_on_prompt <handle>
  orca terminal show --terminal "$1" --json 2>/dev/null |
    json_get '(function f(o){if(!o||typeof o!=="object")return;if(o.agentWait&&o.agentWait.reason==="agent-interactive-prompt")return true;for(const v of Object.values(o)){const r=f(v);if(r)return r}})(j)' >/dev/null
}

# ---------- 1. Orca ----------
if [ -z "$ORCA_DISABLED" ] && command -v orca >/dev/null 2>&1 && orca status --json 2>/dev/null | json_get 'j.result&&j.result.runtime&&j.result.runtime.reachable===true' >/dev/null; then
  HANDLE=""
  # The terminals this review owns: one this run created, or one loaded from the
  # session file (an earlier round of the same review). Both are closed on fallback.
  CREATED_HANDLE=""
  LOADED_HANDLE=""
  REPORTED=""
  if [ -n "$SESSION_FILE" ] && [ -f "$SESSION_FILE" ]; then
    HANDLE="$(cat "$SESSION_FILE")"
    orca terminal show --terminal "$HANDLE" --json >/dev/null 2>&1 || HANDLE=""
    LOADED_HANDLE="$HANDLE"
  fi
  START_FAIL=""
  if [ -z "$HANDLE" ]; then
    # Codex's startup update screen ("Update available … 1. Update now") blocks the
    # TUI, and Orca refuses input to it (agent_prompt_blocked): turn the check off.
    # Open the reviewer beside the session that asked for it. Orca gives every
    # terminal its workspace in ORCA_WORKTREE_ID (<repo-id>::<path>); when the
    # reviewed repo is another worktree (a branch kept out of the main checkout),
    # `--worktree path:$REPO` would make Orca adopt that path as a new workspace.
    # Instead open in the session's workspace and cd into the repo.
    ORCA_TARGET="path:$REPO"
    CODEX_CMD="codex -c check_for_update_on_startup=false$CODEX_FLAGS"
    SESSION_WT_PATH="${ORCA_WORKTREE_ID:-}"  # unset outside an Orca terminal; `set -u` fails on `${unset#...}` in bash 4+
    SESSION_WT_PATH="${SESSION_WT_PATH#*::}"
    [ -d "$SESSION_WT_PATH" ] && SESSION_WT_PATH="$(cd "$SESSION_WT_PATH" && pwd -P)"
    if [ -n "${ORCA_WORKTREE_ID:-}" ] && [ "$SESSION_WT_PATH" != "$ORCA_WORKTREE_ID" ] && [ "$SESSION_WT_PATH" != "$REPO" ]; then
      ORCA_TARGET="id:$ORCA_WORKTREE_ID"
      CODEX_CMD="cd $(printf '%q' "$REPO") && $CODEX_CMD"
    fi
    CREATED_HANDLE="$(orca terminal create --worktree "$ORCA_TARGET" --command "$CODEX_CMD" --title "$TITLE" --json 2>/dev/null | find_handle || true)"
    if [ -n "$CREATED_HANDLE" ]; then
      WAIT_OUT="$(orca terminal wait --terminal "$CREATED_HANDLE" --for tui-idle --timeout-ms 90000 --json 2>/dev/null)"
      if printf '%s' "$WAIT_OUT" | json_get 'j.result&&j.result.wait&&j.result.wait.satisfied===true' >/dev/null; then
        HANDLE="$CREATED_HANDLE"
      else
        START_FAIL="$(printf '%s' "$WAIT_OUT" | json_get 'j.result&&j.result.wait&&j.result.wait.blockedReason' 2>/dev/null)"
        START_FAIL="${START_FAIL:-the TUI did not become idle in 90s}"
      fi
    else
      START_FAIL="orca terminal create returned no handle"
    fi
    if [ -n "$HANDLE" ]; then
      # First run in a checkout: Codex asks "Do you trust the contents of this
      # directory?" and tui-idle is satisfied while it waits for the answer.
      if orca terminal read --terminal "$HANDLE" --json 2>/dev/null | grep -qi 'trust'; then
        orca terminal send --terminal "$HANDLE" --text 1 --enter --wait-submit 10 --json >/dev/null 2>&1
        orca terminal wait --terminal "$HANDLE" --for tui-idle --timeout-ms 60000 --json >/dev/null 2>&1 || true
        if stuck_on_prompt "$HANDLE"; then
          echo "orca: still at an interactive prompt after the trust answer, falling back" >&2
          HANDLE=""; REPORTED=1
        fi
      fi
    fi
  fi
  if [ -n "$HANDLE" ]; then
    MSG="Read the file $PROMPT_REL and follow its instructions exactly. Write the report to $OUTPUT"
    if orca terminal send --terminal "$HANDLE" --text "$MSG" --enter --wait-submit 10 --json >/dev/null 2>&1; then
      if stuck_on_prompt "$HANDLE"; then
        echo "orca: the prompt went to an interactive prompt, not the reviewer; falling back" >&2
      else
        # tui-idle is an early-exit hint only — it is satisfied seconds after the
        # send, long before the review is written. The report file is the signal.
        DEADLINE=$(( $(date +%s) + TIMEOUT_MIN * 60 ))
        orca terminal wait --terminal "$HANDLE" --for tui-idle --timeout-ms $(( TIMEOUT_MIN * 60000 )) --json >/dev/null 2>&1 || true
        REMAIN=$(( DEADLINE - $(date +%s) ))
        [ "$REMAIN" -lt 10 ] && REMAIN=10
        if wait_for_report_end "$REMAIN"; then
          if [ -n "$SESSION_FILE" ]; then
            echo "$HANDLE" > "$SESSION_FILE"   # kept for this review's round 2
          elif [ -n "$CREATED_HANDLE" ]; then
            orca terminal close --terminal "$CREATED_HANDLE" --json >/dev/null 2>&1 || true
          fi
          echo "reviewer: orca"
          exit 0
        fi
        echo "orca: no report produced (end marker missing), falling back" >&2
      fi
    else
      echo "orca: no report produced, falling back" >&2
    fi
  elif [ -z "$REPORTED" ]; then
    echo "orca: could not start a codex terminal (${START_FAIL:-unknown}), falling back" >&2
  fi
  # No complete report: stop the Orca reviewer this review owns before codex exec
  # writes the same report (a late writer could overwrite or interleave it), and
  # drop the session so the next round starts a fresh terminal. If the close fails,
  # that reviewer may still be alive: do not fall back, and keep its handle in the
  # session file so a later --close-session can still reach it.
  for OWNED in "$CREATED_HANDLE" "$LOADED_HANDLE"; do
    [ -n "$OWNED" ] || continue
    if ! orca terminal close --terminal "$OWNED" --json >/dev/null 2>&1; then
      [ -n "$SESSION_FILE" ] && echo "$OWNED" > "$SESSION_FILE"
      echo "orca: could not close reviewer terminal $OWNED; not falling back" >&2
      exit 1
    fi
  done
  [ -n "$SESSION_FILE" ] && rm -f "$SESSION_FILE"
fi

# ---------- 2. codex exec ----------
if command -v codex >/dev/null 2>&1; then
  LOG="$REPO/.context/${TITLE}-codex.log"
  rm -f "$REPO/$OUTPUT"   # an unfinished Orca report must never pass as codex's
  EXEC_ARGS=(exec -C "$REPO")
  [ "$CODEX_MODEL" != "default" ] && EXEC_ARGS+=(-m "$CODEX_MODEL")
  EXEC_ARGS+=(-s workspace-write --enable web_search_cached)
  [ "$CODEX_REASONING" != "default" ] && EXEC_ARGS+=(-c "model_reasoning_effort=$CODEX_REASONING")
  EXEC_ARGS+=(-)
  ( cd "$REPO" && codex "${EXEC_ARGS[@]}" < "$REPO/$PROMPT_REL" > "$LOG" 2>&1 ) &
  PID=$!
  deadline=$(( $(date +%s) + TIMEOUT_MIN * 60 ))
  while kill -0 "$PID" 2>/dev/null; do
    [ "$(date +%s)" -ge "$deadline" ] && { kill "$PID" 2>/dev/null; echo "codex exec: timeout after ${TIMEOUT_MIN}m" >&2; break; }
    sleep 2
  done
  wait "$PID" 2>/dev/null
  # The report is the source of truth: a review that merely *discusses* auth/401
  # is a success. When there is no report, report what codex actually said —
  # the log opens with the echoed prompt, so guessing a cause out of it (an auth
  # grep, say) misreads the prompt's own text as codex's failure.
  if report_complete; then
    echo "reviewer: codex-exec"
    exit 0
  elif [ -s "$REPO/$OUTPUT" ]; then
    # Killed at the timeout or cut short: a report without the marker is not a review.
    PARTIAL="$REPO/.context/${TITLE}-partial.md"
    mv -f "$REPO/$OUTPUT" "$PARTIAL"
    echo "codex exec: report incomplete (end marker missing); partial report kept at $PARTIAL" >&2
  else
    TAIL="$(grep -v '^[[:space:]]*$' "$LOG" 2>/dev/null | tail -1)"
    echo "codex exec failed: ${TAIL:-(log empty)} (full log: $LOG)" >&2
  fi
fi

echo "no external reviewer available (Orca and codex both failed or missing)" >&2
exit 3
