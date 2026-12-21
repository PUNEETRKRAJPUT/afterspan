# Two seats, one cancellation

Two seat swaps start together. Only one reaches the confirmation page.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/swapped-seats/incident.jsonl
```

What prevents this specific cycle on the next pair of requests?

- Raise the lock wait limit
- Lock both seats in a consistent order
- Add a connection for each swap

## Distinguish similar symptoms

A slow lock holder can create a queue without a cycle. Look for two transactions that each hold a lock the other needs, then identify which one rolled back.

Compare these independent examples with the same command.

- [Expected match](match-deadlock-victim.jsonl) · A driver returns the transaction deadlock code
- [No match expected](quiet-lock-timeout.jsonl) · One waiter reaches its timeout without a cycle

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Compare the lock order of both statements in the deadlock report, including writes made by triggers.
- [ ] In a test database, start A4 → B9 and B9 → A4 together. Confirm neither transaction reports 40P01 and each seat has one owner after both requests finish.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=swapped-seats#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=swapped-seats)
