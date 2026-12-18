# Afterspan discovery • Which orders still need attention?

19 December 2026 · Desk research and a proposed field test

**Recommendation.** Test a local, read-only comparison of business events and their downstream effects. Start with one question an on-call engineer faces after Kafka recovers. Of the orders accepted during the interruption, which reached fulfillment exactly once, which have conflicting evidence, and which still need investigation?

The first users to interview are backend engineers at mid-sized product companies where one team owns orders, a second owns fulfillment and a third manages analytics. Recruit teams that already export small slices of data during incidents. Their day-to-day alternative is a broker console, logs and a hand-written SQL join. Platform engineers and data owners can assess whether the inputs are obtainable. The engineering manager who owns incident recovery is a potential sponsor. **These are hypotheses.** No interviews, purchase commitments, market-size estimate or comparative product benchmarks are represented here.

## Why this problem merits a test

| Evidence | Implication for the product |
| --- | --- |
| [PagerDuty’s August 2025 Kafka incident](https://www.pagerduty.com/eng/august-28-kafka-outages-what-happened-and-how-were-improving/) delayed processing. The outbox preserved pending work, accepted events survived, and some customers may have seen duplicate webhooks. | Separate acceptance, publication and the final effect. Calling every delayed item lost could prompt a damaging replay. |
| [Grab’s order platform](https://engineering.grab.com/how-we-store-millions-orders) describes separately managed transactional and analytical views, with different freshness expectations and handling for duplicates and ordering. [Parse.ly’s incident report](https://www.parse.ly/kafkapocalypse/) describes rebuilding missing reporting periods. | An analytics discrepancy can persist while customer-facing orders work. Compare the expected versions and the destination cutoff before calling either side wrong. |
| [Uber’s Chaperone](https://www.uber.com/gb/en/blog/chaperone-audit-kafka-messages/) counts messages across pipeline stages and describes how timestamp differences can produce false alarms. [Netflix’s Flink talk](https://www.infoq.com/presentations/netflix-event-stream-flink/) covers delayed events, large joins and validating batch and streaming results. | Check identities as well as totals. Record the source window, observed time and allowed delay separately. These large deployments demonstrate failure modes, with limited evidence about smaller teams’ budgets. |
| [A developer asked how to recover after a sink write fails](https://stackoverflow.com/questions/61681872/kafka-data-reads-and-offset-management-with-sink). [Another asked about duplicate outbox events across consumers](https://stackoverflow.com/questions/79886745/debezium-transaction-outbox-in-spring-boot-how-to-avoid-duplicate-kafka-event). [A MongoDB connector user reported a restart failure on a quiet collection](https://www.mongodb.com/community/forums/t/how-to-prevent-failed-to-resume-change-stream-on-rarely-changed-collections/161653). | Support questions identify concrete investigation tasks. They establish neither frequency nor demand for a new product. |

## The first useful workflow

Take a bounded export of orders that required fulfillment in a given time window. Include records committed before the end of the window even if they reached the consumer later. For each source event, specify the expected destination, effect and maximum allowed delay. Compare the outbox, broker records, receiver ledger and optional analytical projection. Show the last confirmed stage and next check beside each discrepancy.

**Synthetic example.** Four orders required one picking ticket each. The warehouse has four tickets in total. Grouping by order reveals that A has two distinct tickets, B has none, and C and D have one each. A count-only check passes. Replaying the entire batch could create more duplicates.

| Observations | What to report | Next check |
| --- | --- | --- |
| A has one source event, two distinct picking ticket IDs | Possible duplicate effect | Check whether splits are permitted and verify the receiver’s uniqueness rule. |
| B has an outbox event and Kafka record. A complete, settled ticket export has no matching row. | Expected ticket absent as of cutoff | Inspect the dead-letter queue and receiver’s durable write before authorizing a repair. |
| C has two Kafka records and one ticket | Repeated publication, one recorded effect | Compare the two broker coordinates and deduplication history. Repeated reads at one offset are a different case. |
| D has a ticket. The analytical view still shows version 8 while the source is at 9. | Pending until the warehouse cutoff passes, then stale if still behind | Check the load watermark, late events and merge rules. Keep fulfillment untouched. |
| A connector lost its resume point during the only available source export | Unknown scope for the affected period | Obtain an independent source snapshot or historical audit. Report the gap alongside any positive evidence. |

## What a production integration would need

The [original incident lab](https://puneetrkrajput.github.io/afterspan/lab.html) replays logs and limited OTLP JSON. The following is a **proposed evidence model**. A timestamped log message alone cannot establish a committed transaction or a complete population.

| Evidence | Minimum useful fields and checks |
| --- | --- |
| Expected business action | Environment, tenant, producer, event ID, business key, version, event type, committed time, expected target and multiplicity. Preserve cancellations and legitimate fan-out. If the database and outbox were written independently, begin with the authoritative business table so a missing outbox row is visible. |
| Publication | Cluster, topic, partition and offset as a decimal string. Preserve the event ID header. Deduplicate repeated observations of the same broker coordinate. [Debezium’s relational outbox router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html) normally puts the event ID in the header and uses the aggregate ID as the record key. A single order can legitimately generate many events. |
| Durable effect | Destination, event identity, receiver transaction status, effect ID, applied version and observation time. An attempt log or committed consumer position alone cannot establish the external write. [Kafka’s delivery guarantees](https://kafka.apache.org/42/design/design/) explain the boundary. |
| MongoDB change capture | Namespace, operation, document key, event time, opaque resume token and source version where available. Distinguish an ordinary CDC update from a [transactional outbox event](https://debezium.io/documentation/reference/stable/transformations/mongodb-outbox-event-router.html). [An update lookup can return later state](https://www.mongodb.com/docs/manual/changestreams/). [An expired resume point](https://www.mongodb.com/docs/kafka-connector/current/troubleshooting/recover-from-invalid-resume-token/) leaves an evidence gap. |
| Coverage for each input | Filter, inclusive start, exclusive end, extraction time, known completeness boundary, partition ranges, sampling, truncation, retention gaps and accepted lateness. Missing coverage means unknown. A complete source population is required to estimate total affected orders. |

Use the [CloudEvents source and ID pair](https://github.com/cloudevents/spec/blob/main/cloudevents/spec.md) within the stated environment and tenant. Group effects separately by destination. Check the documented field mapping before joining datasets. If IDs do not survive a hop, request an explicit mapping or mark the result ambiguous. Use [Kafka telemetry attributes](https://opentelemetry.io/docs/specs/semconv/messaging/kafka/) and traces for supporting context. [Sampling](https://opentelemetry.io/docs/concepts/sampling/) can remove an entire trace. Treat absent traces and already purged outbox rows as insufficient evidence.

Keep raw IDs and source-row references in the local view. Export an alias-based summary with input coverage, counts, assumptions and unresolved questions. Keep any review list with real IDs separate and access-controlled. Never infer permission to replay, mutate data or reset offsets.

## What already solves parts of the job

| Alternative | Why choose it | Remaining question to test |
| --- | --- | --- |
| SQL joins and [dbt audit helper](https://github.com/dbt-labs/dbt-audit-helper) | Simple, inspectable comparisons when the data is already in one warehouse. | Does a reusable cross-system comparison save time after export preparation? |
| [Kafbat UI](https://github.com/kafbat/kafka-ui), [Confluent message browser](https://docs.confluent.io/cloud/current/topics/messages.html) and [Stream Lineage](https://docs.confluent.io/cloud/current/stream-governance/stream-lineage.html) | Investigate message content, offsets, topics and topology. A [maintainer response](https://github.com/provectus/kafka-ui/discussions/4481) confirms header filtering in Kafbat. | Can an engineer follow the same ID into the receiver’s database without manually joining exports? |
| [Datadog Kafka Console](https://docs.datadoghq.com/data_streams/kafka/), [Dynatrace Business Flow](https://docs.dynatrace.com/docs/observe/business-observability/business-flow) and [meshIQ](https://www.meshiq.com/products/b2b-flow-intelligence/) | Stream health, business-event correlation and transaction tracking already exist. Dynatrace explicitly supports examining incomplete flows. | Is there a team without that instrumentation or access that can still export reliable evidence? |
| [AWS DMS validation](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Validating.html) and [ksqlDB joins](https://docs.confluent.io/platform/current/ksqldb/developer-guide/joins/join-streams-and-tables.html) | Validate supported replication tasks or continuously join event streams with explicit lateness rules. | Is a one-off incident review preferable to configuring ongoing validation? |
| [Flink reconciliation proof of concept](https://github.com/loosechippings/flink-recon) and [Kafka/PostgreSQL reconciliation service](https://github.com/DimitryIvaniuta/reconciliation-data-quality-pipeline) | Direct precedents compare expected IDs or database projections. The latter also describes duplicate detection, aggregate checks and replay. | Can a portable, review-only comparison work from small exports with fewer setup steps? Repository descriptions were reviewed. Deployment maturity was not assessed. |

The narrow opportunity is a review before repair across systems that different teams own. The main adoption risk is obtaining trustworthy input. If the team only has sampled logs and short-lived broker data, start by documenting the missing instrumentation. A tool cannot reconstruct the missing history.

## Validation before expanding

1. **Interview eight engineers across at least four unrelated teams.** Ask about their most recent missing, delayed or duplicated event. Have them reconstruct the timeline, tools, access requests, checks, elapsed time, approval path and consequences. Record cases where a simple query worked. Ask who could authorize a pilot and what data must stay local.
2. **Benchmark the current process.** Provide two matched synthetic incidents with known answers. Alternate which one each participant solves with existing tools versus the prototype. Include equal totals with different IDs, repeated delivery with one effect, a legitimate split, a stale analytical view and a truncated export. Count preparation time, correct classifications, missed discrepancies and unsafe replay recommendations.
3. **Test repeat use.** Ask willing teams to rerun locally on a second historical incident within two weeks, using their own approved exports. Collect only consented aggregate outcomes. Compare against the time required to prepare the data and perform their usual SQL checks.
4. **Decide using proposed gates.** Continue if at least three teams can supply joinable data, two repeat the workflow independently, median end-to-end time falls at least 30% against their baseline, and no incomplete case is labeled safe to replay. These are decision thresholds for a small pilot. If the data is unavailable or SQL is faster, publish templates and training scenarios first. Defer hosted storage, automated remediation and direct database connections until repeated demand is observed.

Further engineering references include [Gunnar Morling’s CDC talk](https://www.infoq.com/presentations/cdc-microservices/), [AWS guidance on dual writes and idempotency](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) and [Uber’s DBEvents implementation](https://www.uber.com/us/en/blog/dbevents-ingestion-framework/).
