# Old drafts still open

Writers can read yesterday’s drafts, but saving a new one fails.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/missing-drafts/incident.jsonl
```

Why can a read succeed while a write fails?

- The replica is still catching up
- The memory cap blocks growth and eviction is disabled
- The draft key has already expired

## Distinguish similar symptoms

A container memory incident can also interrupt saves. Check whether the same Redis process kept serving reads while returning a command rejection. A restart and dropped connections point to a different failure boundary.

Compare these independent examples with the same command.

- [Expected match](match-quoted-policy.jsonl) · A write is refused at the server memory ceiling
- [No match expected](quiet-pressure-only.jsonl) · The memory gauge is high but no command was refused

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Compare memory usage and maxmemory, inspect the eviction policy and sample the sizes and lifetimes of newly added keys.
- [ ] Save and read back a draft as large as the failed one. Check existing drafts still load and memory stays below maxmemory during a representative batch.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=missing-drafts#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=missing-drafts)
