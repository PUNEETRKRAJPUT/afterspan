# The captions start over

Caption workers repeatedly pick up the same batch despite healthy broker connections.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/looping-captions/incident.jsonl
```

Which adjustment gives this worker time to poll again before the deadline?

- Fetch only five clips per poll
- Reduce the heartbeat interval
- Increase the number of records per batch

## Distinguish similar symptoms

A broker outage can also force reassignment during a batch. Check heartbeat responses alongside the time between poll calls. Healthy heartbeats during an overlong rendering step support a poll deadline failure.

Compare these independent examples with the same command.

- [Expected match](match-configured-poll-limit.jsonl) · The worker reports that its configured poll interval was exceeded
- [No match expected](quiet-heartbeat-timeout.jsonl) · The session expired after missed heartbeats

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Compare the slowest batch processing time with max.poll.interval.ms and inspect rebalances around commit failures.
- [ ] Time the slowest test batch between polls. Confirm it fits the poll interval, the consumer keeps its partition and the next committed offset follows the last completed clip.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=looping-captions#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=looping-captions)
