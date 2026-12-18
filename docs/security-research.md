# Can a team show why a security ticket was closed?

19 December 2026 · Defensive product research and a proposed field test

**Recommendation.** Test a local report that compares existing security alerts with ticket outcomes, owners and approved exceptions. Start with one product team that handles weekly reviews across repositories and a separate ticket system. Ask the team to bring two redacted snapshots to its next review. Show which decisions have supporting evidence, which records disagree and which questions the exports cannot answer.

The likely user is a product security engineer at a mid-sized software company. The engineering owner should be able to resolve a discrepancy without buying or migrating to a new system. A security lead might sponsor recurring use if assembling this evidence is costly. These are hypotheses. This research includes no customer interviews, deployment results, market-size estimate or evidence of willingness to pay.

## What the incident data establishes

| Primary source | Observation | Interpretation |
| --- | --- | --- |
| [Verizon 2026 Data Breach Investigations Report](https://www.verizon.com/about/news/breach-industry-wide-dbir-finds) | In the 2025 data, exploitation of vulnerabilities was the entry point in 31% of breaches. Third parties were involved in 48%. | These dimensions overlap. Third parties include vendors beyond software dependencies. Neither number gives the risk of any particular alert. |
| [Mandiant M-Trends 2026](https://cloud.google.com/blog/topics/threat-intelligence/m-trends-2026) | Across more than 500,000 hours of incident investigations in 2025, organizations first detected malicious activity internally in 52% of cases, up from 43% in 2024. Global median dwell time rose from 11 to 14 days. | An incident response caseload differs from the general population. Dwell time measures detection delay. It cannot serve as a ticket closure metric. |
| [IBM and Ponemon Institute, 2026](https://newsroom.ibm.com/2026-07-29-ibm-study-one-in-four-malicious-breaches-are-ai-enabled%2C-costing-companies-6-million-on-average) | The study covered 602 breached organizations from March 2025 through February 2026. IBM classified one in four **malicious** breaches as AI-enabled, a reported 56% relative increase. | This is a subset of breaches in a selected sample. It gives no estimate of how often an individual company's AI system will be involved in an incident. |
| [Stanford AI Index 2026](https://hai.stanford.edu/ai-index/2026-ai-index-report/responsible-ai) | The AI Incident Database recorded 362 incidents in 2025, up from 233 in 2024. | The database covers many forms of harm. Reporting and visibility affect the count. Keep this series separate from breach data. |

These sources justify care with incident evidence. The stronger reason to test this particular workflow comes from documented discrepancies between tools.

## Three ways an honest report can mislead

1. **The branch changed.** [GitHub documents](https://docs.github.com/en/code-security/how-tos/manage-security-alerts/manage-code-scanning-alerts/resolve-alerts) that a non-default branch can show an open alert while the detail page reflects the default branch's fixed status. A reviewer needs the branch and analysis context behind both records.
2. **The workflow changed.** In [AWS Security Hub CSPM](https://docs.aws.amazon.com/securityhub/latest/userguide/findings-workflow-status.html), an archived finding can become active again while its workflow remains suppressed. Preserve the provider's record state, workflow and any control result separately.
3. **The report changed.** In a [closed DefectDojo issue from February 2026](https://github.com/DefectDojo/django-DefectDojo/issues/14363), a team reported that importing an empty report closed findings beyond the intended test. This historical report suggests a regression test for empty or differently scoped inputs. It establishes neither a current defect nor its prevalence.

## Existing choices

| Alternative | When to use it |
| --- | --- |
| [GitHub security overview](https://docs.github.com/en/code-security/concepts/security-at-scale/security-overview) and [AWS Security Hub CSPM](https://docs.aws.amazon.com/securityhub/latest/userguide/findings-workflow-status.html) | Use native workflows when the team can track every decision in one provider. Confirm the reviewer's visibility before interpreting a missing result. |
| [DefectDojo Community](https://docs.defectdojo.com/triage_findings/finding_deduplication/deduplication_across_tools/) | Strong open-source alternative for recurring imports and deduplication. [Risk acceptance and expiration](https://docs.defectdojo.com/triage_findings/findings_workflows/os__risk_acceptance/) already exist. Test whether configuration solves the problem first. |
| [OWASP Dependency-Track](https://docs.dependencytrack.org/triage/analysis-states/) | Use its component findings, analysis decisions and audit history for a software supply-chain review. Preserve those decisions in any comparison. |
| [ArmorCode](https://www.armorcode.com/application-security-posture-management) and [Wiz](https://www.wiz.io/platform) | ArmorCode offers application security posture management with correlation and ticket routing. Wiz covers cloud-native application protection with cloud context and remediation workflows. These are vendor descriptions. No independent performance or pricing comparison was conducted. |
| A spreadsheet or a saved SQL query | The baseline for a small team with stable exports. A reusable report earns its place only if it catches scope mistakes or reduces repeat work after setup. |

The gap worth testing is a periodic, independent check across tools a team already uses, especially when it cannot grant another service persistent access. Teams with reliable native reconciliation have little reason to switch.

## Proposed extension for ticket reconciliation

Start with previously exported GitHub alert instances, a ticket table and an exception register. Process approved files locally. An aggregate dashboard total cannot identify an individual alert. Require these fields or return a specific uncertainty.

| Input | Minimum evidence |
| --- | --- |
| Both snapshots | Source and schema version, UTC cutoff, repository coverage, filters, visibility, export completeness and record counts. Treat missing pages, stale snapshots or changed access as coverage gaps. |
| Existing alert | Provider, tenant, stable repository ID, alert kind and number, [instance reference and analysis context](https://docs.github.com/en/rest/code-scanning/code-scanning), observed state and evidence timestamp. Keep revisions as evidence. Never join by title alone. |
| Ticket or exception | Explicit link to the scoped alert, responsible team, decision and time, applicable release, approver and expiration where required. Evaluate renewals against the same scope. |

**Synthetic review.** Ticket T7 records a fix on the release branch at 10:00 UTC. The provider's last observation at 09:50 is too old to judge. A fresh matching observation at 11:00 still says open, so the release owner should review the discrepancy. An observation on another branch leaves T7 unverified. An expired exception without a matching renewal calls for review. A missing owner calls for assignment. A row absent from the second export remains unverified.

Return the reason, source row references, times, unresolved assumptions and next reviewer for each decision. Keep explicit provider resolution distinct from independent proof of remediation. The report cannot establish exploitability, a breach or compliance. [FIRST's EPSS](https://www.first.org/epss/faq) estimates observed exploitation in the wild over 30 days. It cannot establish local exposure or decide whether to close a ticket.

## Responsible handling

Use only authorized exports and synthetic examples in public. Retain allowlisted metadata, replace personal identifiers with team aliases, exclude code, raw messages and credentials, and agree on deletion before each pilot. Keep the review offline with no scanning, provider writes, link fetching or automatic decisions. Treat imported text as untrusted data. A deterministic comparison needs no model. If summarization is later evaluated, use redacted inputs, prohibit tool access and require a reviewer to verify each statement against a row. See the [ACM Code of Ethics](https://www.acm.org/code-of-ethics) and [NIST's Generative AI Profile](https://nvlpubs.nist.gov/nistpubs/AI/NIST.AI.600-1.pdf).

Use [NIST SSDF](https://csrc.nist.gov/pubs/sp/800/218/final) for the software response process and [NIST SP 800-61r3](https://csrc.nist.gov/pubs/sp/800/61/r3/final) for escalation into an established incident response process. For review design, [Google's *Building Secure and Reliable Systems*, chapter 16](https://google.github.io/building-secure-and-reliable-systems/raw/ch16.html) covers roles and priority. [Ross Anderson's *Security Engineering*, chapter 8](https://www.cst.cam.ac.uk/archive/rja14/book.html) motivates asking who bears the cost of ambiguous closures. [*Defensive Security Handbook*, chapter 6](https://www.oreilly.com/library/view/defensive-security-handbook/9781098127237/ch06.html) gives incident response context.

## Feasibility and decision gates

1. **Discovery.** Ask five teams to reconstruct their last review. Count preparation time, ambiguous decisions and existing native fixes. Stop if the problem rarely recurs or teams cannot obtain authorized, comparable records.
2. **Offline prototype.** Use synthetic pairs covering renames, two branches, fresh and stale observations, duplicated rows, expired and renewed exceptions, missing pages and conflicting mappings. Require deterministic output, zero network requests and zero unsupported closure claims. The main uncertainty is availability of reliable links and timestamps.
3. **Shadow review.** With permission, compare two review cycles at three teams against their spreadsheet or existing platform. Have reviewers independently judge a sample of flagged and unflagged rows. Count confirmed discrepancies, misses, false alarms, unassessable rows and total effort including export preparation.
4. **Decision.** Proposed thresholds are at least two teams choosing a second run, a 25% reduction in median total review time and no false assurances or sensitive output. Publish counts and sample limits. Stop if the same result is simpler in DefectDojo or a query. Add a second provider only after repeat demand.

## What you can test today

[Security coverage](https://puneetrkrajput.github.io/afterspan/security/) compares current and earlier alert counts by scope, layer and asset, using an independently declared inventory. It flags gaps and withholds comparisons if the capture went backwards, the source format changed, or either side has incomplete coverage or unknown disposition. It cannot evaluate ticket closure or exception validity. Those are research proposals above.

[AI refund approvals](https://puneetrkrajput.github.io/afterspan/?demo=refunds) tests a second hypothesis. A team with an independent approval log, a tool gateway and a durable ledger can compare intended authority to committed effects after an incident. [OWASP’s guidance on identity and privilege abuse](https://genai.owasp.org/agentic-applications-2026/asi03-identity-and-privilege-abuse/) describes the risk of agents acting with delegated authority. The [AI Agent Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html) covers controls at execution time. The offline review cannot enforce those controls. An inconsistency may come from clock skew, field mapping, an incomplete trail or a real policy violation. Investigate at the authoritative systems.

For a pilot, ask the team to reproduce a prior review locally with one valid retry, two receipts for a single action, an expired grant, a changed target and a missing log. Measure how many discrepancies the reviewer finds and how often they incorrectly assert that authorization was valid. Collect no customer payloads, access tokens or unredacted reports.
