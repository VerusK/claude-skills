# Review: VerusK/mullet vs 617ea5ee0c75fe3482e17112cc15db460c27ef91

## Verdict
READY WITH FIXES — Static review found an ambiguous owner approval path and inconsistent outage guidance, and sandbox restrictions prevented 11 CLI tests from completing.

## Findings (confidence 7+)
[P2] (confidence: 9/10) skills/review/SKILL.md:189 — Static trace: a curator confirms a finding whose only viable fix requires raising a paid service limit. The new owner rule forbids judging that choice, but lines 195–199 still require automatic acceptance of the sole fix and line 221 sends every such acceptance to the worker. BASE had the same automatic path without the owner restriction. Plan review lines 64–90 and spec review lines 78–108 have the same gap outside recorded user decisions. The instructions leave the coordinator choosing between stopping and dispatching without approval — Route owner decisions before counting fixes, wait for the owner, and include only authorized actions in the wave. Test the single-option case in all three skills.  
[P2] (confidence: 9/10) tests/patched-skills.test.mjs:146 — The admission assertion matches the command alone. Removing the requirement to honor the returned account and launch mode or the BLOCKED outcome when Codex also fails leaves every new routing assertion green. BASE had no admission contract — Assert those obligations and distinguish new Orca starts from native subagents in an admitted session.  
[P3] (confidence: 10/10) README.md:94 — The README still promises a user question when the judge fails. That matched BASE. For a routine fix with a missing judge key, skills/kickoff/judge.md:62 now tells all three reviews to print and record the recommendation and continue — Document the routine exception and which decisions still require the owner.

## Previous findings
None

## Appendix (confidence below 7)
None

## Plan alignment notes
No plan given

## Ledger triage
None

## Not verified and why
The three changed test files passed all 56 tests. The full npm test run passed 329 of 340. All 11 failing TypeSafe CLI tests reproduced a sandbox denial when their test server attempted to listen on 127.0.0.1 (EPERM), so their request and response behavior remains unverified.

Worker admission, account selection, fallback and multi-round decisions were traced statically. The task limits review to repository data and excludes delegation, live Orca curator work and comparative experiments.
<!-- end of review -->
