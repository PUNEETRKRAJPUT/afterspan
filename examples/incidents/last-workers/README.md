# The last few workers

A worker rollout stalls while queries on existing sessions stay fast.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/last-workers/incident.jsonl
```

Which change fits the new workers inside the database budget?

- Increase the pool minimum to 12
- Lengthen query timeouts
- Cap each new pool at 6 connections

## Distinguish similar symptoms

Connection refusal at the server can look like exhaustion of the application pool. Compare server rejections with pool wait time and check whether a worker ever opened a server connection.

Compare these independent examples with the same command.

- [Expected match](match-capacity-limit.jsonl) · The server refuses a new client
- [No match expected](quiet-pool-timeout.jsonl) · A client exhausts its own pool before reaching the server

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Count sessions by application and compare total pool capacity during a rollout with the ordinary slots available.
- [ ] Repeat the rollout in staging with old and new pools open. Confirm all ten workers become ready, ordinary sessions stay below the limit and a separate client can still connect.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=last-workers#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=last-workers)
