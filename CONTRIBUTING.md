# Working on Afterspan

Use Node 22 or newer. Run `npm test` and `npm start`. Make changes in a topic branch. Include a synthetic reproduction and name any unsupported inputs. Never attach a real incident dump.

## Work on comparisons

The event reader, reconciliation rules, approval audit and security snapshot review live in `site/core/`. The UI and CLI call the same functions. Keep input adapters separate from evidence decisions, include a negative test and check both clients. Use `python3 examples/orders/generate.py --check` to verify the example. If the fictional security snapshots change, run `node scripts/samples.mjs` to refresh the static demo. The browser policy blocks outgoing connections. Keep optional provider connections in `scripts/` outside the Pages deployment. For replay fixture changes run `node scripts/replay-samples.mjs`. Test the browser and CLI against the downloaded files. Never include credentials or private evidence in examples. The optional model, workflow health and log adapters use test doubles during CI.

The daily runbooks follow the published detector index. The prepared verification steps in `site/runbooks/checks.mjs` follow manifest order. A runbook is visible when its module appears in `site/drills.mjs`. The library runs each detector against the simulated evidence and links back to the drill. The tests enforce matching IDs, verification text, recovery markers and stable links. No second clock or cursor is needed.

## Add a drill

Copy a starter in `site/drills` into a new file named `50-your-slug.mjs` or higher. Start with a concise problem and a sequence of [seconds, service, level, message, trace]. End with an observed recovery. Choose a pause after the evidence but before the resolution. Write three plausible choices and explain what changes the decision.

Keep detect(rows) pure and bounded. Return the earliest row that establishes the specific signal or undefined. Avoid unbounded backtracking, outside requests or reliance on the example service names. Test unrelated examples and healthy near misses. Run `npm run index`, then `npm test`. Check both the decision and an imported log. Commit the module and generated index.

## Operations

[Test and publish](.github/workflows/site.yml) runs pull request tests with read-only access. A push to `main` tests the site and deploys only `site/` to Pages. A scheduled or manually dispatched run on `main` can also publish prepared work. It uses the built-in GitHub token and records the maintainer as author and GitHub Actions as committer.

The season starts on 19 December 2026. Each UTC day can unlock one of 45 drills. A missed day moves later drills forward, up to 28 February 2027. Publication stops when the queue runs out or the season ends. Remove the cron entries after the season to stop idle runs.

Keep both public branches available. [season.json](season.json) pins the drill modules on `drill-queue`. [practice.json](practice.json) pins synthetic cases on `practice-queue` starting with drill 4. The publisher verifies SHA-256 checksums before using either source. The generated registry and [released.json](released.json) track which drills are live.

### Publication windows

From drill 4, each exercise has five to ten changes. The first batch includes a log that stops before the decision, a matching example, a near miss, a troubleshooting guide and the detector with its drill, registry and release position. More complex examples get up to five additional regression cases. Each case runs against every published detector. Every batch runs the full suite before a single fast-forward push.

| UTC day of month | First batch | Retry | More cases | Finish cases | Retry and refresh Pages |
| --- | --- | --- | --- | --- | --- |
| Odd | 00:37 | 04:17 | 07:37 | 10:43 | 12:17 |
| Even | 02:23 | 04:17 | 08:23 | 10:43 | 12:17 |

[GitHub can delay scheduled jobs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). The publisher uses the actual start time and skips existing examples. If afternoon runs are missed, the next release groups pending cases from the previous drill into one recovery commit. The last release includes all remaining cases immediately.

### Recovery

- **Pause** by disabling Test and publish in Actions. A manual run is a real publication if a drill or examples are due.
- **Failed tests or a rejected push** leave the remote batch unpublished. Fix the cause and rerun from current `main`. Never force a push. For a queue correction, review the new data and update the pinned revision and affected checksums together.
- **Pages failure after a push** leaves the new position in Git. Retry the deployment or dispatch the workflow the same UTC day. Any pending cases can still ship.
- **Rollback** by pausing and reviewing the full batch, including the examples. Prefer a forward fix that preserves the release position when later drills depend on it. Verify the deployed drill list and a sample import before resuming.
- **Rehearsal** requires a disposable full clone with both pinned objects available. Remove the remote, configure a local test identity and call `publish(date)` from `scripts/publish.mjs` with a UTC Date. It creates real local commits. Run `npm test` and inspect the log in that clone.
