# A lesson worth twice as much

One completed lesson awards two sets of points when a worker restarts.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/double-points/incident.jsonl
```

What prevents the extra award if a worker crashes right after the write?

- Generate a new event ID on each retry
- Acknowledge the event before writing
- Enforce a unique event ID in the award transaction

## Distinguish similar symptoms

A duplicate log record can look like two awards. Compare distinct ledger entry IDs within one service and one event. Two traces can describe the same committed entry.

Compare these independent examples with the same command.

- [Expected match](match-distinct-entries.jsonl) · One event produces two ledger entries in the same service
- [No match expected](quiet-same-receipt.jsonl) · Two observations refer to the same award

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Group award records by event ID and confirm the deduplication record is committed atomically with the award.
- [ ] In a sandbox, stop the worker after the award commits but before acknowledgement. Deliver the event again and confirm both attempts resolve to one ledger entry and one balance increase.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=double-points#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=double-points)
