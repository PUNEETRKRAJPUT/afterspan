# Review existing security reports

Use an inventory and previously exported findings to answer two questions. Which assets have a recent, complete report? What did those reports flag? The default review reads local JSON without connecting to providers or scanning assets. See [team handoffs and optional AI](briefing.md) and the separate [GitHub Actions status reader](workflow-health.md) for opt-in modes.

## Try the example

```sh
node cli.mjs security site/security/sample.json
node cli.mjs security site/security/sample.json --baseline site/security/baseline.json
node cli.mjs security site/security/sample.json --details
```

[The synthetic snapshot](../site/security/sample.json) contains nine expected assets across four layers. Six have current, complete reports. One asset has no report, one has an old report and one has a partial report. Seven findings were open when their reports were captured, including one critical and three high. The closed high finding does not contribute to the open high count.

The default JSON summary includes totals and a coverage percentage rounded to the nearest integer. With [the earlier snapshot](../site/security/baseline.json), six asset positions are comparable. One has more open findings, one has fewer, and three comparisons remain inconclusive. A change in counts alone cannot distinguish remediation from rule or inventory changes.

Use `--details` locally for asset, rule and scope information. Review aliases before sharing. `--strict` returns exit code 2 for incomplete coverage, open critical, high or unrated findings, unknown status or an inconclusive requested comparison. Inspect the counts even on a successful run. A clean summary cannot prove that vulnerabilities are absent.

## Build an inventory first

List assets independently of the findings file. Each unique combination of scope, layer and asset contributes one position to the denominator. For instance, a repository with both dependency and application reports should have separate positions in those two layers. Avoid double-counting overlapping pages or snapshots of the same export.

```json
{
  "asOf": "2026-08-14T09:00:00Z",
  "maxAgeMs": 86400000,
  "scopes": [{
    "scope": "Analytics",
    "layer": "Datastores",
    "assets": ["orders-db", "archive", "replica"],
    "reports": [{
      "format": "normalized",
      "capturedAt": "2026-08-14T07:00:00Z",
      "assets": ["orders-db", "archive"],
      "complete": true,
      "data": [
        { "asset": "orders-db", "rule": "DB-17", "severity": "high", "status": "open" }
      ]
    }]
  }]
}
```

Here the archive has a report with zero findings. The replica is missing. Both assets count toward the expected inventory. Select a cutoff and maximum age that reflect the reporting cadence. A report captured exactly at the age threshold is fresh. Future reports are invalid.

| Coverage | Meaning |
| --- | --- |
| covered | The report is fresh and explicitly complete, with no contradictory provider evidence. |
| partial | The report is fresh but completeness is absent, false or contradicted by the export. |
| stale | The capture is older than the maximum age, even if it was also partial. |
| missing | No report declares the asset. The entire scope can be missing. |

Declare `complete` only after checking the report boundary, filters, pagination, run success and inventory scope. An empty list alone does not establish coverage. The numerator counts covered positions. Severity and status totals retain observations from partial and stale reports so open findings remain visible. Those observations describe their capture times.

## Supported exports

Place a parsed report in `data`. The CLI also accepts a relative `path` in its place, inside the manifest directory. Supply the assets actually represented by each report. A native export belongs to exactly one declared inventory alias. This can represent a repository, an account or a named reporting boundary. Split multi-account or organization exports by the inventory boundary before using repository-specific or resource-specific aliases. The reader never guesses which resources a report assessed.

| Format | Data and interpretation |
| --- | --- |
| `dependabot` | An array of [GitHub Dependabot alerts](https://docs.github.com/en/rest/dependabot/alerts). The reader uses the GHSA ID or CVE ID and prefers the affected vulnerability’s severity over the advisory severity. Open counts as open. Fixed, dismissed and automatically dismissed count as closed. Check all pages before asserting completeness. |
| `codescanning` | A single repository’s [GitHub code scanning alert array](https://docs.github.com/en/rest/code-scanning/code-scanning#list-code-scanning-alerts-for-a-repository). Each alert needs a unique positive `number` and a nonempty `rule.id`. Open counts as open. Fixed, dismissed and closed count as closed. The reader uses `rule.security_severity_level` and ignores the diagnostic level in `rule.severity`. GitHub keeps [pagination in HTTP Link headers](https://docs.github.com/en/rest/using-the-rest-api/using-pagination-in-the-rest-api). Verify the export includes every page before marking it complete. |
| `securityhub` | An AWS [GetFindings](https://docs.aws.amazon.com/securityhub/1.0/APIReference/API_GetFindings.html) response or an array of [ASFF findings](https://docs.aws.amazon.com/securityhub/1.0/APIReference/API_AwsSecurityFinding.html). A continuation token forces partial coverage. The rule uses the compliance control ID or a generator alias. Only the [severity label](https://docs.aws.amazon.com/securityhub/1.0/APIReference/API_Severity.html) is interpreted. Active new and notified [workflow states](https://docs.aws.amazon.com/securityhub/1.0/APIReference/API_Workflow.html) count as open. Archived, suppressed, resolved or passed observations count as closed. |
| `scc` | A Google Cloud Security Command Center v2 [ListFindingsResponse](https://docs.cloud.google.com/security-command-center/docs/reference/rest/v2/ListFindingsResponse). Each item in `listFindingsResults` needs a nested [finding](https://docs.cloud.google.com/security-command-center/docs/reference/rest/v2/organizations.sources.locations.findings) with a unique `name` and a `category`. Active findings count as open even when muted. Inactive counts as closed. A nonempty `nextPageToken`, missing `totalSize` or mismatch between that total and the array length makes the export partial. |
| `sarif` | An inline [SARIF 2.1.0](https://docs.oasis-open.org/sarif/sarif/v2.1.0/os/sarif-v2.1.0-os.html) document with driver rules and results. No runs, missing results or unsuccessful invocations force partial coverage. Pass, informational and inapplicable outcomes are skipped. A failure is open. Accepted suppressions and absent baseline results are closed. Review and undecided outcomes are unknown. External property files and extension rule tables are outside this subset. |
| `normalized` | An array using the four fields in the example. Map other Azure, Google Cloud, database or application exports to declared aliases offline. Multiple assets can share a report when every finding names one of them. Split reports with different coverage boundaries. |

A closed finding describes a workflow decision. Suppression, archival and dismissal do not prove remediation. Unknown statuses are counted separately. Severity totals include only open observations. The accepted normalized severities are `critical`, `high`, `medium`, `low`, `info` and `unrated`. Supported statuses are `open`, `closed` and `unknown`.

For SARIF, the reader uses [security-severity scores](https://docs.github.com/en/code-security/reference/code-scanning/sarif-files/sarif-support) on the result or linked driver rule. Local bands start at 9 for critical, 7 for high and 4 for medium. Positive values below 4 are low. Missing scores, zero or scores outside the 0–10 range remain unrated. A diagnostic level of error alone has no security score.

### Compare repository and cloud evidence

Save this synthetic example as `evidence.json` and run `node cli.mjs security evidence.json --strict`. The repository report is complete. The cloud report has one of two findings, leaving coverage at 50%. The active high finding still counts and the gate exits with code 2.

```json
{
  "asOf": 200,
  "maxAgeMs": 50,
  "scopes": [
    {
      "scope": "Demo", "layer": "Code", "assets": ["orders"],
      "reports": [{
        "format": "codescanning", "capturedAt": 190, "assets": ["orders"], "complete": true,
        "data": [{"number": 1, "state": "fixed", "rule": {"id": "demo/check", "security_severity_level": "low"}}]
      }]
    },
    {
      "scope": "Demo", "layer": "Cloud", "assets": ["warehouse"],
      "reports": [{
        "format": "scc", "capturedAt": 190, "assets": ["warehouse"], "complete": true,
        "data": {
          "listFindingsResults": [
            {"finding": {"name": "demo-item", "category": "DEMO", "state": "ACTIVE", "severity": "HIGH"}}
          ],
          "totalSize": 2
        }
      }]
    }
  ]
}
```

Both formats map critical, high, medium and low security severities. Missing or unexpected levels remain unrated and unrecognized states remain unknown. GitHub rule IDs and SCC categories always receive local aliases. Matching names within one format share a rule count, so check for naming overlaps across tools or sources. The default summary omits all rule labels.

## Boundaries and privacy

- Use short, curated aliases in the inventory. They remain visible in the detailed report. Keep credentials, customer names, real account identifiers and hostnames out of those aliases. The reader accepts up to 80 ASCII characters with letters, digits, spaces, periods, hyphens, underscores and an optional single slash.
- Results retain only declared aliases, format, status, severity and a rule label. Public advisory ID shapes and short control codes remain readable. Other rule names receive snapshot-local aliases in encounter order. Do not compare those aliases across independent snapshots. The reader omits provider descriptions, URLs, resource identifiers, messages, raw paths and snippets.
- The CLI permits 8 MiB and 256 files per snapshot, counting the manifest. The shared engine permits up to 25,000 inventory positions and 25,000 findings. Repeated alert numbers, repeated Security Hub finding identities and overlapping reports within one position are rejected. Distinct alerts under one rule count separately. No cross-provider deduplication is attempted.
- For a baseline, keep naming, provider, filters and rules consistent. Only a matching position covered in both snapshots without unknown statuses gets a numerical change. A removed asset does not automatically count as a fix.

Comparisons match exact scope, layer and asset aliases. The earlier cutoff must precede the current one. Changes are inconclusive for renamed or removed assets, missing coverage, unresolved statuses, a changed provider format or a capture timestamp that regressed. The caller must verify that filters, permissions and rules stayed comparable. A delta measures the difference between two open counts. It cannot identify which alert changed.
