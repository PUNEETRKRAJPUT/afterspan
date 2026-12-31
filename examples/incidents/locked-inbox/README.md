# The inbox moves one message at a time

A burst of signups lands in one ordered queue. Welcome messages for one school stop arriving.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/locked-inbox/incident.jsonl
```

What should you verify before moving W18 out of this ordered group?

- Whether all groups share the same worker count
- Whether later messages can safely run before W18
- Whether more retries can increase queue throughput

## Distinguish similar symptoms

A bad schema rollout can reject many different messages at once. Group validation errors by service and message ID, then check whether another group keeps advancing. A repeatedly rejected message only explains the stalled group if it is at the head of that group.

Compare these independent examples with the same command.

- [Expected match](match-third-failure.jsonl) · The third validation failure reaches the review threshold
- [No match expected](quiet-two-rejections.jsonl) · Two attempts fall below the threshold

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Inspect the rejected field and schema version, then confirm ordering requirements before quarantining a message.
- [ ] Check the corrected message and its successor in the same group. Confirm both reach their destination once, in the required order, and the validation failure stops recurring.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=locked-inbox#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=locked-inbox)
