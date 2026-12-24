# Coupons that only work alone

A coupon and a basket load separately, but applying a discount fails on a new Redis cluster.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/paired-coupons/incident.jsonl
```

Which key design keeps the check and update atomic for one basket?

- Give both keys the same basket-specific hash tag
- Give the keys identical expiration times
- Route each key to a different replica

## Distinguish similar symptoms

A stale cluster routing table can interrupt a promotion even when both keys share a slot. Compare the two computed slot numbers and the reply code. A MOVED response identifies a different owner for a slot.

Compare these independent examples with the same command.

- [Expected match](match-script-inputs.jsonl) · The server rejects the script’s key combination
- [No match expected](quiet-slot-moved.jsonl) · A single slot has a new owner

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Compare CLUSTER KEYSLOT for every key supplied to the failing script, including any client-added prefixes.
- [ ] Run the coupon script for two test baskets. Check each basket’s keys share a slot, each total changes once and a rejected coupon leaves both values unchanged.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=paired-coupons#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=paired-coupons)
