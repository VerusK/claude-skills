# Review: VerusK/headless-browser vs 769f77fc12ce6eeb557ea7d74856bafe25ed8cff
## Verdict
NOT READY — Worker instructions still allow interactive checks in Orca, and sandbox restrictions prevented confirmation of a green full suite.
## Findings (confidence 7+)
[P1] (confidence: 9/10) agents/verus-worker.md:21 — Static trace: a worker testing click-to-focus on a local page requiring the owner's extension gets the role body (skills/subagent-driven-development/SKILL.md:129–131) without the stand section (implementer-prompt.md:75–76). The role requires headless only without owner credentials or extensions and bans only touch, scroll and keyboard tests in Orca. As at base, the worker can therefore click in the owner's visible tab and move focus away from their work. The contract and references/runtime.md:122 require headless for every such check. USING.md:42 and the stand prompt at lines 87–98 repeat the gap. — Give all six interaction types unconditional headless precedence in each copy, require a blocker if impossible, regenerate the patch and check that precedence across copies in tests/stand-acceptance.test.mjs:93.
## Previous findings
None
## Appendix (confidence below 7)
None
## Outside the task
None
## Plan alignment notes
No plan given
## Ledger triage
None
## Not verified and why
The full run of `node --test --test-concurrency=1 tests/*.test.mjs` exited 1. The sandbox denied local test servers permission to listen on 127.0.0.1 (EPERM) in judge and audit tests. The retained failure output was truncated, so I cannot rule out other failures or confirm 437/437. All 20 stand-acceptance tests passed separately.
Browser selection and cleanup were assessed statically because the changes supply instructions and text assertions only. No live worker or owner browser session was exercised.
<!-- end of review -->
