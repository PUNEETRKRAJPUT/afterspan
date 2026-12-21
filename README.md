# Afterspan

**Check for duplicate writes before replaying events.** A retry list contains five orders. The warehouse has five receipts. One order was written twice and another never arrived by the cutoff. Afterspan shows which is which.

[Try the five-order demo](https://puneetkumar.in/afterspan/) · [Review security reports](https://puneetkumar.in/afterspan/security/) · [Incident runbooks](https://puneetkumar.in/afterspan/runbooks/) · [Field guide](https://puneetkumar.in/afterspan/docs/)

[![Five order events mapped to five receipts. One event forks to two receipts and another has no match.](site/replay.png)](https://puneetkumar.in/afterspan/)

## Get an answer in a minute

```sh
git clone https://github.com/PUNEETRKRAJPUT/afterspan.git
cd afterspan
node cli.mjs replay --demo
node cli.mjs replay --demo --after-demo --json
```

| Before replay | After recovery |
| --- | --- |
| Three events have one receipt each. One of them has two consumer observations. | Two still match. One now has a second receipt. |
| One event has two receipts. | The duplicate remains. |
| One event is overdue with no receipt. | A late receipt arrived. The missed target stays visible. |

Use Node.js 22+ with no runtime dependencies or open the browser demo. Both process files locally. Afterspan never publishes a message or modifies your infrastructure. A snapshot cannot prove that replay is safe.

## Bring a retry list

```sh
node cli.mjs replay before.json --ids retry-ids.txt --after after.json --strict
```

Use a stable operation ID per line and one expected receipt per event. Omit `--after` for the first check. Missing evidence, changed receipts and shared IDs block sign-off. Exit 2 means review is needed. Exit 0 with `--strict` means the listed writes **already have matching receipts**. Keep the decision to replay separate. [See input examples and limits](docs/replay.md).

## Review security reports

```sh
node cli.mjs security site/security/sample.json --baseline site/security/baseline.json --brief
```

The example surfaces four assets with open critical or high findings and three reporting gaps. Compare your own inventory with existing Dependabot, GitHub code scanning, AWS Security Hub, Google Cloud SCC, SARIF or normalized exports. Get a prioritized list of questions for each owner. Missing reports stay visible. Coverage measures evidence freshness and completeness. It cannot predict attacks.

[Report formats](docs/posture.md) · [Read selected GitHub workflow statuses](docs/workflow-health.md) · [Optional AI questions from counts only](docs/briefing.md)

The default brief requires no model or API key. The optional CLI can use a local Ollama model or send aggregate counts to OpenAI with explicit opt-in. Always review `--preview-ai` and your organization’s data policy first.

## Trace the full pipeline

```sh
node cli.mjs reconcile --demo orders
node cli.mjs reconcile --config examples/orders/manifest.json
node cli.mjs reconcile --demo refunds --json
npm test
npm start
```

Open [the local workbench](http://127.0.0.1:4178/) or [the 256-event pipeline](https://puneetkumar.in/afterspan/pipeline.html). The pipeline demo follows changes from source through outbox, CDC, Kafka, consumer and warehouse. Expect 11 issues, two uncertain events, one pending event and 242 clear events.

The separate [SQLite example](examples/orders/) has ten changes across six exports. Expect five issues, one uncertain event, one pending event and three clear events. Reproduce the data using Python’s standard library.

## Investigations

| Question | What to bring | How to start |
| --- | --- | --- |
| Did a change arrive once and with the intended state? | One route, a stable event ID, authoritative commits, stage history and actual receipt IDs. | [Map your exports](https://puneetkumar.in/afterspan/docs/#data) or import the [order bundle](site/docs/orders.json). |
| Did an AI tool act within its grant? | Single-use positive approvals, tool calls and ledger entries from independent sources. Include actor, target, action, argument digest, environment and expiry. | [Compare approval and execution](https://puneetkumar.in/afterspan/docs/#approval) with the [refund bundle](site/docs/refunds.json). |
| Which systems lack current security evidence? | Declared inventory and existing Dependabot, AWS Security Hub, SARIF 2.1.0 or normalized reports. | [Compare snapshots](docs/posture.md). Coverage is the fraction of asset positions with current complete reports. It cannot estimate the chance of a breach. |
| Where did a request slow down? | JSON logs, OTLP spans or a synthetic incident. | [Practice in the replay lab](https://puneetkumar.in/afterspan/lab.html). |

**Before interpreting results** choose one tenant, environment and destination. Split valid fan-out into separate runs. Mark a stage exhaustive only when its complete history is available through the stated cutoff. A missing sampled log is inconclusive. Repeated observation alone does not establish duplicate effects. A clean comparison only covers observed IDs and supplied fields. A grant comparison checks consistency, while your application still has to enforce authorization.

## Integration and privacy

- [Optional read-only CLI](docs/pull.md) for Grafana Loki, CubeAPM and Datadog logs. Use your own restricted credentials locally. Keep secrets and real exports outside this repository. A capped query is partial evidence.
- CSV, JSON or JSONL for events. Up to 16 files, 8 MiB combined, 25,000 observations. Map fields with the [example manifest](examples/orders/manifest.json). Use decimal strings for Kafka offsets. The CLI accepts a standalone snapshot with `options` and `rows` or `--config` with relative files.
- `node cli.mjs reconcile --demo orders --fail-on issue` returns 2 when it finds an issue. The `uncertain` gate also covers pending events, partial stages and uncertainty. Invalid inputs return 1. Default Markdown and `--json` reports omit original event IDs. Use `--json --include-ids` only for a private list. Review even redacted reports before sharing.
- Security review reads existing reports locally. It performs no network scans. Use `--details` for a private breakdown and `--strict` to enforce [review criteria](docs/posture.md).
- Read the [incident and market research](docs/research.md) and [defensive security research](docs/security-research.md). Both propose evaluation criteria. These hypotheses have yet to be measured with customer teams.

## Replay lab

[Open the replay studio](https://puneetkumar.in/afterspan/lab.html) · [Practice a cache failure](https://puneetkumar.in/afterspan/?drill=cold-start#studio) · [Lab guide](https://puneetkumar.in/afterspan/lab.html#guide)

A pricing release goes live. Sixteen seconds later the checkout service is returning 504s. Would you increase the timeout, retry, or coalesce reads? Afterspan stops at the decision, lets you inspect the trace and shows what happened next.

Each drill pairs fictional events with a JavaScript detector. Open local logs in the same studio to run those detectors on a real timeline. Follow a trace, compare error share before and after a deployment and export a Markdown brief. A detector points to evidence and suggests a check. It cannot establish cause.

[![Checkout drill paused at a database pressure decision](examples/replay.png)](https://puneetkumar.in/afterspan/?drill=cold-start#studio)

### Test a detector on its own

Each [published incident](examples/incidents/) includes the log before the decision, a troubleshooting guide, a matching example and a similar case that should stay quiet. Open **Test logs on GitHub** in a [runbook](https://puneetkumar.in/afterspan/runbooks/) to find the files. For example, compare a database deadlock with a lock timeout.

```sh
node cli.mjs --json examples/incidents/swapped-seats/match-deadlock-victim.jsonl
node cli.mjs --json examples/incidents/swapped-seats/quiet-lock-timeout.jsonl
```

The first report identifies `swapped-seats`. The second has an empty `signals` array. Each case runs against every published detector in CI. Keep the files separate so one example cannot influence the other.

### Lab commands

Use Node.js 22 or later. The browser app and CLI have no runtime packages, accounts or API keys.

```sh
git clone https://github.com/PUNEETRKRAJPUT/afterspan.git
cd afterspan
npm test
node cli.mjs --list
node cli.mjs --demo retry-wave
node cli.mjs site/checkout.jsonl examples/trace.json > brief.md
node cli.mjs --json site/checkout.jsonl
npm start
```

Visit [the local lab](http://127.0.0.1:4178/lab.html). The reader merges files in timestamp order. Selecting a trace or service filters the event list. The counter and detector checks cover the whole time window up to the playhead. A brief always covers the full dataset.

### Input contract

Pass an array, a single JSON object, or one object per line. [Download a complete example](site/checkout.jsonl).

```json
{"time":"2026-01-01T14:32:08Z","service":"pricing","level":"warn","trace":"q02","message":"184 concurrent fills for key sku-421"}
```

| Field | Interpretation |
| --- | --- |
| time | Required. Modern Unix seconds or milliseconds, or ISO date-time with timezone. Also timestamp, @timestamp or ts. |
| message | Required text. Also msg, event, body or name. Display and analysis use the first 1,024 characters. |
| service | Defaults to unknown. Also service.name, app or name. Limited to 80 characters. |
| trace | Optional correlation ID, up to 128 characters. Also traceId, trace_id, requestId or request_id. |
| level | info, warn, error, deploy or recovery. Common severity and statusCode values also work. |
| durationMs | Optional nonnegative numeric duration in milliseconds. |

The [OTLP JSON](https://opentelemetry.io/docs/specs/otlp/) subset reads resourceSpans/scopeSpans or resourceLogs/scopeLogs per envelope. Use decimal strings for nanosecond timestamps. A span becomes a start event with name, status message, trace ID and millisecond duration. Log bodies must have stringValue. The reader ignores span events, arbitrary attributes and binary payloads. It does not align clocks. The first deploy splits the two error-share samples, excluding that marker. These samples measure log entries, not requests.

### Lab privacy and limits

- 8 MiB total, up to 10,000 events. Invalid records stop the import. Work on a representative slice from synchronized sources.
- Inputs remain in memory. The studio displays messages and original identifiers. Use the local server with sensitive data. The public website requests its own static files from GitHub Pages.
- The exporter uses relative times, service and trace aliases, severity, durations and predefined checks. It drops messages, source names, absolute times and original identifiers. Review the resulting timing patterns and checks before sharing.
- Use synthetic fixtures for issues. Never paste credentials, customer data or production logs.

## Maintenance

[What shipped and why](docs/release-plan.md) explains the incident research, design decisions and evaluation plan. Every daily release also unlocks a [searchable runbook](https://puneetkumar.in/afterspan/runbooks/) with a recovery check and a downloadable handoff.

GitHub Actions publishes one incident per release day from the [45-drill queue](https://github.com/PUNEETRKRAJPUT/afterspan/tree/drill-queue). The [practice queue](https://github.com/PUNEETRKRAJPUT/afterspan/tree/practice-queue) adds examples that should trigger each detector and similar cases that should stay quiet. See [contributing and release recovery](CONTRIBUTING.md) for the test and publication schedule.

Created by [Puneet Kumar](https://puneetkumar.in/). The workflow draws inspiration from [Reckon](https://github.com/piyush-gambhir/reckon) and the scenario approach in [Telephony Voice Simulator](https://github.com/piyush-gambhir/telephony-voice-simulator). Original code under [MIT](LICENSE). Inter and IBM Plex Mono retain their [font licenses](site/fonts).
