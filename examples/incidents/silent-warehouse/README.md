# A quiet warehouse on a busy day

Orders reach the database, but the warehouse sees no new picking tasks.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/silent-warehouse/incident.jsonl
```

Where should you look first for the missing picking tasks?

- The consumer offset reset policy
- The database transaction for a second copy of the order
- The relay between committed outbox rows and the broker

## Distinguish similar symptoms

A slow warehouse consumer can create the same missing tasks after publication. Compare the age of unsent outbox rows with the destination’s consumed offset. A growing outbox alongside current consumer offsets points upstream of the broker.

Compare these independent examples with the same command.

- [Expected match](match-first-millisecond-over.jsonl) · One pending event is just beyond the one-minute window
- [No match expected](quiet-exactly-one-minute.jsonl) · The age equals the threshold even with a large backlog

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Inspect the oldest unsent row and compare the relay’s last successful publish and broker acknowledgement times.
- [ ] Match the oldest pending outbox IDs to broker acknowledgements and warehouse receipts. Check each has one committed effect and a fresh order reaches the warehouse within target.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=silent-warehouse#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=silent-warehouse)
