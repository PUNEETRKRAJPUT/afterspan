# A parcel without a tracking update

Tracking events arrive until a driver attaches a delivery photo.

## Try the incident

The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.

```sh
node cli.mjs examples/incidents/missing-parcel/incident.jsonl
```

Which change keeps large photos out of the Kafka request budget?

- Lower the consumer batch size
- Store the photo separately and publish a reference
- Increase the producer acknowledgement timeout

## Distinguish similar symptoms

A broker batch limit can reject a parcel after transmission. Compare the producer’s serialized size and outgoing request count with broker acknowledgements. A local size rejection leaves no matching request at the broker.

Compare these independent examples with the same command.

- [Expected match](match-serialized-size.jsonl) · The producer ties its exception to the configured request cap
- [No match expected](quiet-broker-limit.jsonl) · Only the topic message size limit is named

Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.

## Investigation and recovery

- [ ] Measure serialized payloads before sending and compare them with max.request.size and the topic’s batch size limit.
- [ ] Submit a test parcel with the largest supported photo. Confirm the record stays under the producer limit, receives a broker acknowledgement and its photo reference resolves for the consumer.

[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=missing-parcel#studio) · [Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=missing-parcel)
