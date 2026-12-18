# Afterspan

[Open the workbench](https://puneetrkrajput.github.io/afterspan/) · [AI refund audit](https://puneetrkrajput.github.io/afterspan/?demo=refunds) · [Security coverage](https://puneetrkrajput.github.io/afterspan/security/) · [Field guide](https://puneetrkrajput.github.io/afterspan/docs/)

**The queue recovered. Which orders still need attention?** Match accepted changes with outbox entries, CDC observations, Kafka records, consumer attempts and committed effects. Inspect one event at a time before deciding what, if anything, to repair.

[![Order pipeline and the evidence for an overdue outbox event](site/workbench.png)](https://puneetrkrajput.github.io/afterspan/)

Afterspan works on bounded local exports. It runs in the browser and on Node.js 22+ without a database, hosted account or runtime dependencies. It cannot change your infrastructure or determine that replay is safe.

## Try it in a minute

```sh
git clone https://github.com/PUNEETRKRAJPUT/afterspan.git
cd afterspan
node cli.mjs reconcile --config examples/orders/manifest.json
node cli.mjs reconcile --demo refunds --json
node cli.mjs security site/security/sample.json --baseline site/security/baseline.json
npm test
npm start
```

Open [the local workbench](http://127.0.0.1:4178/). In the [SQLite example](examples/orders/), the number of writes looks right. An order committed without an outbox record and another created two receipts. The six exports cover ten changes. Expect five issues, one uncertain event, one pending event and three clear events. You can reproduce the data with Python’s standard library.

## Investigations

| Question | What to bring | How to start |
| --- | --- | --- |
| Did a change arrive once and with the intended state? | One route, a stable event ID, authoritative commits, stage history and actual receipt IDs. | [Map your exports](https://puneetrkrajput.github.io/afterspan/docs/#data) or import the [order bundle](site/docs/orders.json). |
| Did an AI tool act within its grant? | Single-use positive approvals, tool calls and ledger entries from independent sources. Include actor, target, action, argument digest, environment and expiry. | [Compare approval and execution](https://puneetrkrajput.github.io/afterspan/docs/#approval) with the [refund bundle](site/docs/refunds.json). |
| Which systems lack current security evidence? | Declared inventory and existing Dependabot, AWS Security Hub, SARIF 2.1.0 or normalized reports. | [Compare snapshots](docs/posture.md). Coverage is the fraction of asset positions with current complete reports. It cannot estimate the chance of a breach. |
| Where did a request slow down? | JSON logs, OTLP spans or a synthetic incident. | [Practice in the replay lab](https://puneetrkrajput.github.io/afterspan/lab.html). |

**Before interpreting results** choose one tenant, environment and destination. Split valid fan-out into separate runs. Mark a stage exhaustive only when its complete history is available through the stated cutoff. A missing sampled log is inconclusive. Repeated observation alone does not establish duplicate effects. A clean comparison only covers observed IDs and supplied fields. A grant comparison checks consistency, while your application still has to enforce authorization.

## Integration and privacy

- [Optional read-only CLI](docs/pull.md) for Grafana Loki, CubeAPM and Datadog logs. Use your own restricted credentials locally. Keep secrets and real exports outside this repository. A capped query is partial evidence.
- CSV, JSON or JSONL for events. Up to 16 files, 8 MiB combined, 25,000 observations. Map fields with the [example manifest](examples/orders/manifest.json). Use decimal strings for Kafka offsets. The CLI accepts a standalone snapshot with `options` and `rows` or `--config` with relative files.
- `node cli.mjs reconcile --demo orders --fail-on issue` returns 2 when it finds an issue. The `uncertain` gate also covers pending events, partial stages and uncertainty. Invalid inputs return 1. Default Markdown and `--json` reports omit original event IDs. Use `--json --include-ids` only for a private list. Review even redacted reports before sharing.
- Security review reads existing reports locally. It performs no network scans. Use `--details` for a private breakdown and `--strict` to enforce [review criteria](docs/posture.md).
- Read the [incident and market research](docs/research.md) and [defensive security research](docs/security-research.md). Both propose evaluation criteria. These hypotheses have yet to be measured with customer teams.

## Replay lab

[Open the replay studio](https://puneetrkrajput.github.io/afterspan/lab.html) · [Practice a cache failure](https://puneetrkrajput.github.io/afterspan/?drill=cold-start#studio) · [Lab guide](https://puneetrkrajput.github.io/afterspan/lab.html#guide)

A pricing release goes live. Sixteen seconds later the checkout service is returning 504s. Would you increase the timeout, retry, or coalesce reads? Afterspan stops at the decision, lets you inspect the trace and shows what happened next.

Each drill pairs fictional events with a JavaScript detector. Open local logs in the same studio to run those detectors on a real timeline. Follow a trace, compare error share before and after a deployment and export a Markdown brief. A detector points to evidence and suggests a check. It cannot establish cause.

[![Checkout drill paused at a database pressure decision](examples/replay.png)](https://puneetrkrajput.github.io/afterspan/?drill=cold-start#studio)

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

[Contributing and release recovery](CONTRIBUTING.md) covers the shared parser, detector tests and the prepared 45-drill season. New drills appear on main in tested daily batches of one. The public [drill-queue branch](https://github.com/PUNEETRKRAJPUT/afterspan/tree/drill-queue) holds the work prepared in advance.

Created by [Puneet Kumar](https://puneetrkrajput.github.io/). The workflow draws inspiration from [Reckon](https://github.com/piyush-gambhir/reckon) and the scenario approach in [Telephony Voice Simulator](https://github.com/piyush-gambhir/telephony-voice-simulator). Original code under [MIT](LICENSE). Inter and IBM Plex Mono retain their [font licenses](site/fonts).
