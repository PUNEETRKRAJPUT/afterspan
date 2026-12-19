# Check a retry list before and after recovery

A queue backlog drains. Fulfillment says it wrote five receipts for five orders. The totals match, but a duplicate can hide a missing order. [Open the working example](https://puneetkumar.in/afterspan/) or use the same five events in the CLI.

```sh
node cli.mjs replay --demo
node cli.mjs replay --demo --after-demo --json
node cli.mjs replay site/docs/replay-before.json --ids site/docs/retry-ids.txt --after site/docs/replay-after.json --json --include-ids
```

The first two commands use generated fixtures. The third runs against the actual downloadable [before](../site/docs/replay-before.json), [ID list](../site/docs/retry-ids.txt) and [after](../site/docs/replay-after.json) files. The private flag includes their synthetic identifiers.

| Event | Consumer rows | Receipts at 09:45 UTC | At 09:46 UTC | What to check |
| --- | ---: | --- | --- | --- |
| `evt_71029` | 2 | 1 | 1 | Exclude from retries. Repeated observations can describe one committed effect. |
| `evt_71008` | 1 | 2 | 2 | Verify both receipt IDs with fulfillment. One observed attempt can coexist with two effects. |
| `evt_71012` | 1 | 0 | 1 | A receipt arrived late. The elapsed target still appears in the findings. |
| `evt_71011` | 1 | 1 | 2 | A new duplicate appeared. Pause and inspect the ledger. |
| `evt_71016` | 1 | 1 | 1 | Exclude from retries. The original receipt is still present. |

The second snapshot is cumulative. The change in evidence cannot tell you whether a retry, a delayed worker or another process wrote a particular receipt.

## What to export

Use **one tenant, environment, route and intended effect** per review. Choose one stable operation ID for each change. An order can have several changes. Reusing the order ID across them would combine separate writes. A receipt must identify one durable committed write, even when the export repeats it. Separate legitimate fan-out into distinct routes. Batch receipts shared by design do not fit this contract.

1. Export a list of proposed event IDs in UTF-8, one per line. Duplicates and blank lines are rejected. Case and spaces matter.
2. Export authoritative source commits and destination receipts. Include other IDs sharing the receipt namespace to detect cross-event ownership. Optional intermediate records explain the path. Ensure clocks and timestamp meanings are aligned.
3. Set the cutoff to a boundary covered by both exports. Verify retention, filtering, pagination and ingestion watermarks before marking either endpoint complete. Keep partial histories partial. If the entire destination has no rows, omit the empty file and explicitly declare its coverage.
4. After a separately authorized repair, take another snapshot from the same starting boundary with a later cutoff. Preserve the original IDs and old receipts. Both snapshots need identical nonempty `scope`, ordered stages and delivery target. Scope is a caller assertion. Afterspan cannot authenticate it.

The browser reads JSON bundles with `options` and `rows`. The CLI also accepts [mapped exports](../examples/orders/manifest.json). Save a manifest like this beside your CSV files, outside the checkout.

```json
{
  "scope": "demo/eu/fulfillment",
  "stages": ["source", "sink"],
  "complete": ["source", "sink"],
  "asOf": "2026-08-14T09:45:00Z",
  "sloMs": 30000,
  "files": [
    {"stage": "source", "path": "orders.csv", "fields": {"eventId": "operation", "time": "committed"}},
    {"stage": "sink", "path": "receipts.csv", "fields": {"eventId": "operation", "time": "committed", "effectId": "receipt"}}
  ]
}
```

```sh
node cli.mjs replay --config before/manifest.json --ids retry-ids.txt
node cli.mjs replay --config before/manifest.json --ids retry-ids.txt --after-config after/manifest.json --json --strict
```

Map comparable `key`, `version` and `digest` fields when available. Unprovided fields remain unverified. Count comparison cannot establish correctness of the payload. A sampled span, an HTTP success or a broker acknowledgment alone is insufficient evidence of the write.

## What a CI gate means

Use the strict check as a condition for *closing a receipt investigation*. Never connect its success to a replay action. Success means the listed effects already have consistent receipts.

| Result | Interpretation |
| --- | --- |
| committed | One receipt was already present. A later export, if supplied, retains it. |
| recovered | A new receipt appeared after the first cutoff for an event that had none. |
| missing | No receipt in the declared complete export, past the delivery target. Check in-flight work and deduplication. |
| pending | Still within the delivery window. |
| unknown | Incomplete endpoints, missing IDs, an unlabeled sink row or evidence that disappeared. Recover the missing history. |
| conflict | Contradictory evidence, including multiple or shared receipts. The UI labels multiple distinct receipts as Duplicate. |
| regressed | A previously consistent receipt now has conflicting evidence. |

The exit code is 1 on invalid input. With `--strict`, any result except committed or recovered produces 2. An otherwise successful run returns 0. A timestamp equal to the deadline is still within the window. Intermediate gaps and late delivery stay visible even when receipt counts agree. Use [the full pipeline check](https://puneetkumar.in/afterspan/pipeline.html) for intermediate-stage and latency policies. Its general delivery policy supports batch receipts. The one-to-one rule is specific to replay checks.

Cases follow list order. All input rows participate in receipt ownership checks, but only requested IDs receive a verdict. Defaults omit event and receipt IDs. Keep `--json --include-ids` output private. Counts, case order and patterns can still be sensitive.

Each snapshot is limited to 25,000 observations and 8 MiB. A CLI manifest can include up to 16 files. The retry list is limited to 25,000 IDs and 8 MiB. If the export needs partitioning, keep each receipt namespace together. Independently split batches can hide ownership conflicts.
