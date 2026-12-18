# Reconcile ten order changes

A warehouse reports the expected number of writes, yet one order never reached its outbox and another produced two entries. Trace each event through six stages to see why totals alone are misleading.

## Run the incident

From the repository root, use Node.js 22 or later. The six synthetic exports are checked in, so this command works offline.

```sh
node cli.mjs reconcile --config examples/orders/manifest.json
```

[The manifest](manifest.json) maps four CSV files and two nested JSONL files into a single path. The snapshot closes at 09:02 UTC on 3 June 2026. Each source change has a 30-second delivery target. The capture export is partial. All other stages have complete event history for this exercise.

The 56 observations represent 10 changes. Expect **5 issues, 3 OK, 1 unknown and 1 pending**. A flow can have more than one finding.

| Event | Result | Evidence to inspect |
| --- | --- | --- |
| evt-100 | OK | One order with a comma in its key crosses every stage in 500 ms. |
| evt-101 | Issue | The order commits. The independent outbox write rolls back. Check the transaction boundary in [pipeline.sql](pipeline.sql). |
| evt-102 | OK | Two consumer attempts have different trace IDs. Only one durable receipt exists. |
| evt-103 | Issue | Two attempts produce two committed entries. Compare their receipt IDs in [projection.csv](projection.csv). |
| evt-104 | Issue | The sink uses an older revision and amount. Both its version and state digest differ. |
| evt-105 | Issue | The first sink entry arrives after 35 seconds, five seconds over the target. |
| evt-106 | Unknown | The CDC export omits this event. Broker and projection evidence remain present. |
| evt-107 | Issue | Revision 1 arrives at the sink after revision 2 for the same order. Check whether stale writes can replace newer state. |
| evt-108 | OK | Revision 2 arrives in 500 ms. The earlier revision carries the ordering finding. |
| evt-109 | Pending | The sink has no receipt yet. Only five seconds have elapsed at the cutoff. |

In this fixture, [consumer.csv](consumer.csv) has 11 attempts for nine distinct events. The warehouse also has nine rows. The extra receipt for evt-103 masks the absent receipt for evt-109 in a simple row count.

## Reproduce the snapshots

Python 3.9 or later with the standard `sqlite3` module and SQLite 3.25 or later can rebuild the evidence. There is no external database or broker to start.

```sh
python3 examples/orders/generate.py --check
node --test test/reconcile.test.mjs
```

The first command creates a fresh in-memory database, executes real SQLite commits and a rollback, derives capture and broker observations, and compares the six exports byte for byte. The second verifies the evidence and decision rules. Run `python3 examples/orders/generate.py` without the flag to overwrite the six local fixtures after an intentional change.

[The SQL](pipeline.sql) uses fixed incident times. It simulates the CDC feed, broker positions, lost acknowledgements and worker delays. [The Python driver](generate.py) processes deliveries in commit order. In the normal handler, the receipt guard and projection entry commit together. The deliberately broken handler for evt-103 skips that guard. One capture row is filtered out at export time to demonstrate incomplete evidence. No sleeps, services or network calls are involved.

## Replace the fixture with a production slice

1. Choose one ordered route and one namespace. Start with a bounded, read-only export of committed changes. Preserve one event ID across the business write, outbox, capture, broker, consumer attempts and projection history. Keep the entity key separate. Here two events share one order key.
2. Take a consistent source and outbox snapshot. Record the cutoff and downstream export watermarks. Include archived rows when claiming exhaustive coverage. A latest-value table, expired outbox or compacted topic may omit earlier changes. Leave those stages out of `complete` unless you recovered the relevant history.
3. Map actual stage timestamps. Use broker append times and projection commit times where available. Copying the original creation time into every timestamp would hide lag. Preserve decimal offsets as strings, including values beyond JavaScript’s safe integer range. Only compare offsets in the same cluster, topic and partition.
4. Use `effectId` for a committed business effect with a stable ledger identifier. Keep retry and attempt identifiers in `traceId`. Analyze independent destinations separately when one event intentionally produces multiple effects.
5. Compute an optional digest over the same canonical business fields at each stage. This fixture hashes sorted, compact UTF-8 JSON for `amount_minor`, `order` and `revision` using SHA-256. Tokenize sensitive identifiers consistently before local analysis. A digest alone does not anonymize predictable values.
6. Review findings against the relevant transaction or offset history. The fixture reveals its injected faults in the seed. With live data, a gap identifies a place to investigate. Confirm the durable state and replay guard before considering a repair.
