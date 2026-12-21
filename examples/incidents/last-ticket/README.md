# The last ticket

Two shoppers see one ticket left. The second gets a server error instead of a sold-out message.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/last-ticket/incident.jsonl
```

How should checkout handle this failure within a bounded retry budget?

- Start a fresh transaction and repeat the availability check
- Replay only the final decrement
- Treat the failed commit as a completed booking

## Distinguish similar symptoms

A unique constraint can also reject a second reservation. Read the database error code and check which transaction committed before deciding whether the failed reader needs a new snapshot.

Compare these independent examples with the same command.

- [Expected match](match-concurrent-write.jsonl) · Overlapping updates require a fresh snapshot
- [No match expected](quiet-unique-violation.jsonl) · The second insert violates a unique constraint

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Trace the retry boundary and verify that all reads and writes repeat together before any external side effects.
- [ ] Race two reservations for the final test ticket. Confirm one booking and one payment request. The other request should see sold out after a fresh read.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=last-ticket#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=last-ticket)
