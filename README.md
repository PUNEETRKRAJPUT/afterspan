# Afterspan

[Open the replay studio](https://puneetrkrajput.github.io/afterspan/) · [Practice a cache failure](https://puneetrkrajput.github.io/afterspan/?drill=cold-start#studio) · [Field guide](https://puneetrkrajput.github.io/afterspan/#guide)

A pricing release goes live. Sixteen seconds later the checkout service is returning 504s. Would you increase the timeout, retry, or coalesce reads? Afterspan stops at the decision, lets you inspect the trace and shows what happened next.

Each drill pairs fictional events with a JavaScript detector. Open local logs in the same studio to run those detectors on a real timeline. Follow a trace, compare error share before and after a deployment and export a Markdown brief. A detector points to evidence and suggests a check. It cannot establish cause.

[![Checkout drill paused at a database pressure decision](examples/replay.png)](https://puneetrkrajput.github.io/afterspan/?drill=cold-start#studio)

## Run locally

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

Visit [127.0.0.1:4178](http://127.0.0.1:4178). The reader merges files in timestamp order. Selecting a trace or service filters the event list. The counter and detector checks cover the whole time window up to the playhead. A brief always covers the full dataset.

## Input contract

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

## Privacy and limits

- 8 MiB total, up to 10,000 events. Invalid records stop the import. Work on a representative slice from synchronized sources.
- Inputs remain in memory. The studio displays messages and original identifiers. Use the local server with sensitive data. The public website requests its own static files from GitHub Pages.
- The exporter uses relative times, service and trace aliases, severity, durations and predefined checks. It drops messages, source names, absolute times and original identifiers. Review the resulting timing patterns and checks before sharing.
- Use synthetic fixtures for issues. Never paste credentials, customer data or production logs.

## Maintenance

[Contributing and release recovery](CONTRIBUTING.md) covers the shared parser, detector tests and the prepared 45-drill season. New drills appear on main in tested daily batches of one. The public [drill-queue branch](https://github.com/PUNEETRKRAJPUT/afterspan/tree/drill-queue) holds the work prepared in advance.

Created by [Puneet Kumar](https://puneetrkrajput.github.io/). The workflow draws inspiration from [Reckon](https://github.com/piyush-gambhir/reckon) and the scenario approach in [Telephony Voice Simulator](https://github.com/piyush-gambhir/telephony-voice-simulator). Original code under [MIT](LICENSE). Inter and IBM Plex Mono retain their [font licenses](site/fonts).
