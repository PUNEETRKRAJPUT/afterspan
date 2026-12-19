# Working on Afterspan

Use Node 22 or newer. Run `npm test` and `npm start`. Make changes in a topic branch. Include a synthetic reproduction and name any unsupported inputs. Never attach a real incident dump.

## Work on comparisons

The event reader, reconciliation rules, approval audit and security snapshot review live in `site/core/`. The UI and CLI call the same functions. Keep input adapters separate from evidence decisions, include a negative test and check both clients. Use `python3 examples/orders/generate.py --check` to verify the example. If the fictional security snapshots change, run `node scripts/samples.mjs` to refresh the static demo. The browser policy blocks outgoing connections. Keep optional provider connections in `scripts/` outside the Pages deployment. For replay fixture changes run `node scripts/replay-samples.mjs`. Test the browser and CLI against the downloaded files. Never include credentials or private evidence in examples. The optional model, workflow health and log adapters use test doubles during CI.

The daily runbooks follow the published detector index. The prepared verification steps in `site/runbooks/checks.mjs` follow manifest order. A runbook is visible when its module appears in `site/drills.mjs`. The library runs each detector against the simulated evidence and links back to the drill. The tests enforce matching IDs, verification text, recovery markers and stable links. No second clock or cursor is needed.

## Add a drill

Copy a starter in `site/drills` into a new file named `50-your-slug.mjs` or higher. Start with a concise problem and a sequence of [seconds, service, level, message, trace]. End with an observed recovery. Choose a pause after the evidence but before the resolution. Write three plausible choices and explain what changes the decision.

Keep detect(rows) pure and bounded. Return the earliest row that establishes the specific signal or undefined. Avoid unbounded backtracking, outside requests or reliance on the example service names. Test unrelated examples and healthy near misses. Run `npm run index`, then `npm test`. Check both the decision and an imported log. Commit the module and generated index.

## Operations

The workflow tests pull requests with read-only access. Main publishes only site/. A scheduled or manually dispatched run on main checks season.json against released.json using UTC. It reads exactly one file from the pinned Git object on drill-queue, checks SHA-256, rebuilds the index and runs the complete test suite. A successful push records the module, index and cursor atomically. The maintainer is author and GitHub Actions is committer. This is automated publication of prepared work.

The first eligible UTC date is 19 December 2026. There are 45 modules. At 04:17 and 12:17 UTC GitHub checks for the next item. A second run on the same day can republish without advancing twice. Missed days extend the season, up to 28 February 2027. No further releases occur once exhausted or expired. Disable the schedule after completion. Runs use the built-in token and the Pages Actions source. Keep drill-queue available until the end of the season.

- **Pause** by disabling Test and publish in Actions. A manual run during the season is a real release if one is due. A main push only tests and deploys.
- **Failed test or concurrent push** leaves the remote cursor unchanged. Fix the cause, rerun from the current main and inspect the diff. Never force a push. To correct a queued module, commit a reviewed replacement on drill-queue and update the manifest commit and affected checksums via a PR.
- **Pages failure after a push** leaves the new cursor in Git. Retry the deployment or dispatch the same day to publish without another commit.
- **Rollback** by pausing and reverting the faulty commit on main, then fixing the affected queue entry and testing before resuming. If later releases depend on it, use a forward fix preserving the cursor. Verify the deployed drill list and a sample import.
