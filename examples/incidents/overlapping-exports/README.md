# Two workers, one export

A large report starts rendering on a second worker before the first worker finishes.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/overlapping-exports/incident.jsonl
```

How should workers handle reports with variable rendering time?

- Renew visibility while work progresses and make writes idempotent
- Delete each message immediately after receiving it
- Reduce the visibility window to speed up retries

## Distinguish similar symptoms

Two independent submissions can launch the same export. Compare original message IDs and delivery attempts with rendering start and finish times. A second delivery of the same message while its first worker is still rendering suggests an expired lease.

Compare these independent examples with the same command.

- [Expected match](match-queue-window-closed.jsonl) · The queue reports lease expiry during a running job
- [No match expected](quiet-renewal-completed.jsonl) · The worker extends visibility before the original deadline

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Compare processing duration with the visibility window and inspect the worker’s renewal and acknowledgement history.
- [ ] Run a test export longer than the initial visibility window. Confirm renewals cover the render, the queue receives an acknowledgement and a repeated delivery returns the same output ID.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=overlapping-exports#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=overlapping-exports)
