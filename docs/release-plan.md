# Afterspan 2.1 · Build around a decision

## Who needs it

An on-call engineer has a list of orders proposed for replay. Kafka lag is back to zero. Fulfillment has as many rows as the order service. Which orders should come off the list, and which still need investigation? The answer must survive a second export and a handoff to another engineer.

A related security review has the same problem with incomplete evidence. A report with no findings, a missing report and a job that stopped running should lead to different decisions. Both workflows start from a declared list of expected items. Both leave a record of what was checked and what remains unresolved.

## Why these workflows

| Evidence | Product decision |
| --- | --- |
| [PagerDuty’s Kafka recovery account](https://www.pagerduty.com/eng/august-28-kafka-outages-what-happened-and-how-were-improving/) describes delayed processing and possible duplicate webhooks. [Confluent’s delivery semantics](https://docs.confluent.io/kafka/design/delivery-semantics.html) distinguish broker guarantees from external effects. | Compare with durable destination receipts. Preserve late delivery as evidence even when the receipt eventually arrives. |
| [SQS redrive](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-configure-dead-letter-queue-redrive.html) issues new message IDs and lacks per-message filtering during redrive. | Join by a stable business event ID. Avoid presenting the check as a queue filter or automatic replay. |
| [Kafbat’s redrive request](https://github.com/kafbat/kafka-ui/issues/1920) describes manual bulk recovery. [Svix](https://docs.svix.com/receiving/using-app-portal/replaying-messages) already provides replay controls. | Fit alongside the team’s existing tools. Check a proposed list before action and verify its effects afterward. |
| [GitHub’s alert pagination](https://docs.github.com/en/rest/using-the-rest-api/using-pagination-in-the-rest-api) and [Google Cloud’s continuation tokens](https://docs.cloud.google.com/security-command-center/docs/reference/rest/v2/ListFindingsResponse) show how an apparently clean export can be incomplete. | Require independent inventory and declared coverage. Preserve reported findings when collection is incomplete. Give owners explicit verification questions. |

These are incident reports, product documentation and a public feature request. They support investigating the problem. Demand, conversion and time savings remain unmeasured.

## Release sequence

1. **Ship the complete tools together.** Browser, CLI, fixtures, tests and docs share one release. Preserve the existing pipeline, AI approval review, log lab and direct links. No infrastructure writes, hosted datastore or paid account are required.
2. **Make each daily release usable during an incident.** The existing 45 modules pair a detector with an exercise. Each module now unlocks a searchable [runbook](https://puneetkumar.in/afterspan/runbooks/) with a detector match, recovery marker, specific verification step, practice link and downloadable handoff. The first release covers a database deadlock. The next covers exhausted PostgreSQL connections.
3. **Keep publication recoverable.** The original drill queue and its checksums stay unchanged. A second pinned queue supplies synthetic logs for the CLI. The generated drill index determines which runbooks appear. Scheduled builds test each batch before pushing. Later runs can add missing regression cases or refresh Pages without releasing a second drill. See [maintenance](../CONTRIBUTING.md).
4. **Validate before adding more integrations.** Ask five backend engineers to open the demo without a walkthrough. Record whether they can identify the missing and duplicated writes in one minute. Ask them to compare the second snapshot and explain why one earlier delay is still recorded. For security, ask a reviewer to find a missing report, distinguish it from an empty one and hand off a case without identifying data. Record where they need a custom script. These are proposed tests, not customer results.

Use [the replay contract](replay.md), [defensive review guide](briefing.md), [event pipeline study](research.md) and [security study](security-research.md) for the full assumptions and competing approaches.
