# The vanishing shoe sizes

Only products refreshed by the latest importer lose their size filters.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/vanishing-sizes/incident.jsonl
```

Which test most directly confirms the suspected incompatibility?

- Inspect TYPE on an affected key and compare it with the reader command
- Measure replication lag on the importer
- Check the age of the product page

## Distinguish similar symptoms

An expired size key and a key overwritten with a different data type can both remove catalog filters. Compare the returned value with the key type at read time. An absent field returns an empty result while a mismatched structure produces a command error.

Compare these independent examples with the same command.

- [Expected match](match-hash-read-on-string.jsonl) · A hash lookup targets a key that now stores a string
- [No match expected](quiet-absent-field.jsonl) · A valid hash lookup returns no sizes field

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Run TYPE on an affected key and compare its most recent writer with the reader’s expected data structure.
- [ ] Run both application versions against a test item. Confirm the legacy key remains a hash, the new key has its expected type and both readers return the same stock.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=vanishing-sizes#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=vanishing-sizes)
