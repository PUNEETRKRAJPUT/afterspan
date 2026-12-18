# Read one log snapshot

Use Node.js 22 or newer from the repository root. This optional command sends a single log query to the provider you select. It does not install an agent, save credentials or connect the browser to your infrastructure. The query never changes records or offsets.

## Choose credentials

For Loki or CubeAPM, set `AFTERSPAN_URL` to your trusted HTTPS base URL. Datadog uses separate variables below. The command appends the provider’s query route, so include any required gateway prefix only once. Use an approved read-only identity with access to the relevant tenant. Supply secrets through an environment variable injected by your secret manager. Do not put them in the URL, query, shell history or repository.

| Access method | Environment |
| --- | --- |
| Grafana Cloud Logs | Use the Loki URL from the stack details. Set `AFTERSPAN_USER` to the Loki instance ID and `AFTERSPAN_TOKEN` to a Cloud access policy token with `logs:read`. Both together select HTTP Basic auth. See [Grafana’s Cloud Logs guide](https://grafana.com/docs/grafana-cloud/send-data/logs/authenticate-to-query-logs/). |
| HTTPS gateway for Loki or CubeAPM | Set only `AFTERSPAN_TOKEN` for Bearer auth if the gateway supports it. The command does not perform browser login, manage cookies or set tenant headers. |
| Approved local service | Leave both credential variables unset. Plain HTTP is limited to credential-free loopback connections at `127.0.0.1` or `[::1]`. |

The [CubeAPM log API](https://docs.cubeapm.com/http-apis/logs-apis) documents a form POST on the query service, commonly port 3140. Bearer authentication depends on your gateway configuration. Keep CubeAPM administrative tokens and ingestion keys out of this workflow. If your provider requires interactive sign-in or unsupported headers, use an approved export instead.

## Query a short window

These examples assume your own local services. Set the base URL and time range for your installation. Use a new directory outside the checkout for every capture. The output contains raw data.

```sh
umask 077
snapshot_dir="$(mktemp -d)"
AFTERSPAN_URL=http://127.0.0.1:3100 node scripts/pull.mjs loki \
  --query '{service_name="orders"} |= "event_id"' \
  --start 2026-01-01T14:30:00Z --end 2026-01-01T14:35:00Z \
  --limit 500 > "$snapshot_dir/loki.json"
```

The [Loki range API](https://grafana.com/docs/loki/latest/reference/loki-http-api/) receives a GET request to `/loki/api/v1/query_range` with `direction=forward`. Use a LogQL expression returning streams. The query appears in the request URL and may be logged by proxies. Output is a single compact JSON object retaining `status`, `data.resultType` and `data.result`. Each series contains labels and values with a decimal-string nanosecond timestamp, raw log line and optional metadata. Query statistics are omitted.

```sh
AFTERSPAN_URL=http://127.0.0.1:3140 node scripts/pull.mjs cubeapm \
  --query '{service.name="orders"} "event_id" | sort by (_time)' \
  --start 2026-01-01T14:30:00Z --end 2026-01-01T14:35:00Z \
  --limit 500 > "$snapshot_dir/cubeapm.jsonl"
```

CubeAPM receives a form-encoded POST to `/api/logs/select/logsql/query`. The [LogsQL results](https://docs.cubeapm.com/http-apis/logs-apis) are written one JSON object per line with `_time`, `_msg` and available fields such as `service.name` and `trace_id`. Use a log query that retains the timestamp and message. All commands expect RFC 3339 start and end times with a timezone and at least one millisecond between them.

## Datadog Logs

Use an organization-approved API key and a [scoped application key](https://docs.datadoghq.com/account_management/api-app-keys/) restricted to `logs_read_data` for the allowed logs. Ask your secret manager to inject them as `AFTERSPAN_DD_API_KEY` and `AFTERSPAN_DD_APP_KEY`. The script sends only the [Datadog authentication headers](https://docs.datadoghq.com/api/latest/authentication/) for this provider. It cannot inspect or narrow existing key permissions.

Choose the [site parameter](https://docs.datadoghq.com/getting_started/site/) explicitly in `AFTERSPAN_DD_SITE`. Accepted values are `datadoghq.com`, `us3.datadoghq.com`, `us5.datadoghq.com`, `datadoghq.eu`, `ap1.datadoghq.com`, `ap2.datadoghq.com`, `uk1.datadoghq.com`, `ddog-gov.com` and `us2.ddog-gov.com`. There is no default region. The command ignores generic gateway settings and builds the fixed HTTPS URL for the selected site.

For an EU1 account, with both keys already injected, a short query looks like this.

```sh
umask 077
snapshot_dir="$(mktemp -d)"
AFTERSPAN_DD_SITE=datadoghq.eu node scripts/pull.mjs datadog \
  --query 'service:orders @event_id:*' \
  --start 2026-01-01T14:30:00Z --end 2026-01-01T14:35:00Z \
  --limit 500 > "$snapshot_dir/datadog.jsonl"
```

A single [Logs Search v2 POST](https://docs.datadoghq.com/api/latest/logs/search-logs-post/) requests the earliest page in ascending timestamp order. No next link is followed. A provider timeout or warning rejects the response. Each JSONL record includes `time`, `service`, `level` and `message`. A fixed set of optional custom attributes supplies `eventId`, `stage`, `key`, `version`, `digest`, `effectId`, `traceId`, `topic`, `partition` and `offset` when present. Common snake-case spellings work, including `event_id` and `effect_id`. The provider log ID never substitutes for the business event ID. Metadata outside these fields is omitted. Messages can still contain sensitive data.

## Review before use

- A successful query returns exit code 0. The default limit is 1,000 entries. Set `--limit` between 1 and 10,000. Reaching the limit or receiving another Datadog page cursor produces a warning on stderr. There is no pagination or automatic retry.
- An empty result, malformed response, provider warning from Loki or Datadog, unexpected number of rows above the limit, redirect, HTTP response other than 200, 30-second timeout, invalid TLS configuration or response over 8 MiB fails the query. The command validates the result before writing it. Shell redirection can still create an empty file or truncate an existing file before the command starts.
- A response containing the literal configured token or its HTTP Basic credential is withheld. This check cannot sanitize arbitrary log content. Review access controls, keep files local and remove them after the investigation.
- Inspect each capture for truncation, retention, sampling, filters and stale timestamps. A result below the cap can still omit records. Never mark a stage complete based solely on this pull.
- For reconciliation, retain structured event IDs, stage and destination evidence. For example, a structured order log might contain `{"stage":"consumer","event_id":"evt-42","effect_id":"ticket-9"}`. Keep large offsets as strings. A request trace ID alone cannot identify a durable effect or establish whether a replay is safe.

The automated tests use synthetic provider responses and an isolated local HTTP server. Live provider credentials and tenant-specific access policies have not been tested.

## Add a capture to a reconciliation

Use a local copy of the [example manifest](../examples/orders/manifest.json) beside your exports. Replace the example files and times. For a Loki stream of structured consumer events, use a file entry such as `{"path":"loki.json","stage":"consumer","fields":{"eventId":"event_id"}}`. For CubeAPM, change the filename and set `"time":"_time"` inside `fields` if the message body also contains a different time. Leave the log stage out of `complete` unless coverage has been independently verified. Each event must have a usable event ID.

Run `node cli.mjs reconcile --config "$snapshot_dir/manifest.json"` from the checkout. A provider capture alone cannot substitute for a source of expected events or an independent record of committed effects.
