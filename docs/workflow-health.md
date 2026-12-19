# Which GitHub Actions checks stopped reporting?

Use this optional CLI when your team already knows which workflows should run. It checks the most recent run returned for each configured repository, workflow ID and branch. A current successful run earns coverage for one **CI checks** position. It says nothing about which jobs ran, which controls they exercised, or whether the code is safe.

## Start offline

From the repository root with Node.js 22 or later, validate the [synthetic manifest](../examples/workflow-health.json) and run the tests.

```sh
node scripts/workflow-health.mjs examples/workflow-health.json
node --test test/workflow-health.test.mjs
```

Validation prints the number of entries. It makes no requests, even if a token is present. Tests use mocked responses, including in CLI subprocesses. The browser and the scheduled drill publisher never invoke this connector.

Prepare your own private JSON file outside the checkout using the same structure. The example contains fictional identifiers. Validate your file locally before opting in.

| Field | Meaning |
| --- | --- |
| `scope` | A non-sensitive team alias included in the local snapshot. |
| `maxAgeMs` | Maximum run age in milliseconds, inclusive. The example allows 48 hours. Use separate manifests for different reporting cadences. |
| `workflows` | One to ten entries. Each must have exactly the four fields below. |
| `repository` | A known GitHub.com owner and repository such as `example-team/orders`. Use the name without a URL or a `.git` suffix. |
| `workflowId` | The existing workflow’s positive numeric ID as a JSON number. A run ID or workflow filename will not identify the intended workflow. |
| `branch` | One short branch name such as `main` or `release/stable`. Use ASCII letters, digits, underscores, hyphens, dots and slashes. No wildcards or `refs/` prefix. |
| `alias` | A unique local label for this workflow and branch. Use the [snapshot alias conventions](posture.md#boundaries-and-privacy). |

The file must be UTF-8 JSON up to 16 KiB. Each repository, workflow ID and branch combination may appear once. Review every row before authorizing a read. The connector never discovers repositories or looks up workflow IDs.

## Opt in to a read

Use a fine-grained token restricted to the listed repositories with **Actions** repository permission set to **Read-only**. See [GitHub’s permissions for listing runs of one workflow](https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow) and [REST authentication guidance](https://docs.github.com/en/rest/authentication/authenticating-to-the-rest-api). The connector requires an explicit token even for public repositories. It accepts no credentials from files, command-line flags or other token variables.

Have your secret manager inject `AFTERSPAN_GITHUB_TOKEN` into the live command’s environment. Keep the token out of the manifest, history and output. Use a fresh private output path since shell redirection truncates an existing file before the command runs.

```sh
node scripts/workflow-health.mjs ../private-workflows.json
node scripts/workflow-health.mjs --live ../private-workflows.json > ../ci-checks.json &&
  node cli.mjs security ../ci-checks.json --details
```

Only the invocation with `--live` makes requests. For each declared row it sends one authenticated GET to `https://api.github.com/repos/{owner}/{repo}/actions/workflows/{workflow_id}/runs` with the branch, `per_page=1` and `exclude_pull_requests=true`. The request pins [GitHub REST version 2026-03-10](https://docs.github.com/en/rest/about-the-rest-api/api-versions). Scope and aliases stay local. The API response can contain commit, author and repository metadata. The connector discards those fields after checking the response and never fetches logs, artifacts, job details, alerts, code or additional pages. It never triggers or modifies a workflow.

Reads are sequential with a 512 KiB response limit per row, eight seconds per request and a 30-second shared deadline. Redirects and retries are disabled. A denied request, 404, timeout, malformed response or mismatched repository, workflow ID or branch stops the command with exit code 1 and no JSON. Check permissions and the selected IDs. An inaccessible workflow is inconclusive.

## Interpret the snapshot

The command writes a [normalized snapshot](posture.md) to standard output and a short state per manifest row to standard error. The cutoff is the local clock after collection. Capture time is the run’s `created_at`, so an update to an older run cannot reset freshness. The query uses the first result GitHub returns without a success or event filter. It never falls back to an older successful run. Review the run history separately to check missed schedules.

| Coverage | Evidence |
| --- | --- |
| Missing | GitHub successfully returned zero runs for this selection. The alias remains in the inventory without a report. |
| Stale | The run was created more than `maxAgeMs` before the cutoff. Age takes precedence over completion. |
| Partial | A fresh run is unfinished, has any conclusion other than success, or has a different or unverifiable head repository. A branch name can also appear on a fork. |
| Covered | A fresh run for the requested branch and repository has status `completed`, conclusion `success` and a matching head repository. |

Every report contains `data: []` because this connector reads no findings. Zero severity totals are expected even when a workflow fails. Inspect the workflow directly to verify required jobs and inspect its actual report separately. A successful collection can still include gaps. Use `node cli.mjs security ../ci-checks.json --strict` for an exit code of 2 on incomplete coverage.
