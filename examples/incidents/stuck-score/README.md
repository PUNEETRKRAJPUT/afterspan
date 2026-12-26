# A score frozen at halftime

The scoreboard still serves results after maintenance, but new goals never appear.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/stuck-score/incident.jsonl
```

Where should the scoreboard send the pending update?

- To node A after waiting for replication
- To both nodes at once
- To the current primary after refreshing discovery

## Distinguish similar symptoms

A stale projection can leave an old score on screen even after a successful write. Check the writer’s reply and compare the stored revision on the primary with the revision served by the read path.

Compare these independent examples with the same command.

- [Expected match](match-replica-refusal.jsonl) · The connected server rejects an increment on a replica
- [No match expected](quiet-read-mode-enabled.jsonl) · A reader enables replica reads without attempting a write

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Compare the role of the writer connection with the primary address returned by the discovery service.
- [ ] Send a test goal through the writer after a staging failover. Check the new primary accepts it once and viewers see the same score after replication catches up.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=stuck-score#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=stuck-score)
