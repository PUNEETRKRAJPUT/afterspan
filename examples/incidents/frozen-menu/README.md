# The menu stops loading

A fast product lookup starts waiting behind a schema change during a long report.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/frozen-menu/incident.jsonl
```

How can you restore menu traffic while allowing the report to finish?

- Build another index on products
- Cancel the waiting migration and retry it later
- Run more report workers

## Distinguish similar symptoms

A slow query plan and a blocked query can both miss a request deadline. Compare execution time with time spent waiting on the relation. Follow the waiting schema change back to its blocker before blaming the lookup plan.

Compare these independent examples with the same command.

- [Expected match](match-lock-manager-wait.jsonl) · The lock manager reports a queued schema change
- [No match expected](quiet-read-lock.jsonl) · A reader waits for a different lock mode

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Use pg_blocking_pids to follow the wait chain from a slow read to the waiting statement and the original lock holder.
- [ ] Run the report and schema change together in staging. Verify the waiting change times out within budget, new menu reads complete and the column exists after the later retry.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=frozen-menu#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=frozen-menu)
