# The shrinking volume

A database volume loses free space while table sizes and request volume stay flat.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/shrinking-volume/incident.jsonl
```

Which check best explains the extra disk use?

- Compare table index sizes
- Measure free space in the application cache
- Check the export slot’s restart LSN and reader state

## Distinguish similar symptoms

A stalled archive can also fill the WAL directory. Compare archive progress with the slot’s restart position over time. A stuck slot position and rising retained bytes while archiving continues point to the reader.

Compare these independent examples with the same command.

- [Expected match](match-binary-boundary.jsonl) · An inactive slot holds exactly 1 GiB
- [No match expected](quiet-one-mib-short.jsonl) · The retained amount is just below the threshold

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Compare restart_lsn with the current WAL position in pg_replication_slots and confirm which consumer owns the slot.
- [ ] Follow one test change through the reader. Confirm its receipt downstream, the slot’s restart_lsn advances and retained WAL stops growing across checkpoints.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=shrinking-volume#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=shrinking-volume)
