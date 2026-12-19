// Read already-exported snapshots only. Inventory aliases are supplied by the
// operator. Provider messages, URLs, resource IDs and code never enter the result.
import { timeMs } from './evidence.mjs'

const severities = ['critical', 'high', 'medium', 'low', 'info', 'unrated']
const statuses = ['open', 'closed', 'unknown']
const maxRecords = 25000
const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x)
const string = (x) => typeof x === 'string' && x.length > 0 && x.length <= 512 && x.trim().length > 0
function requireValid(ok, reason) {
  if (!ok) throw new TypeError(reason)
}
function alias(value) {
  requireValid(
    string(value) &&
      value.length <= 80 &&
      value === value.trim() &&
      /^[A-Za-z0-9][A-Za-z0-9 ._-]*(?:\/[A-Za-z0-9][A-Za-z0-9 ._-]*)?$/.test(value),
    'Use short, non-sensitive scope, layer and asset aliases.',
  )
  return value
}
function assets(list) {
  requireValid(
    Array.isArray(list) && list.length > 0 && list.length <= maxRecords,
    'Declare one or more asset aliases.',
  )
  const result = new Set()
  for (const entry of list) result.add(alias(entry))
  requireValid(result.size === list.length, 'Duplicate asset alias in inventory or report.')
  return result
}
function severity(value) {
  const name = typeof value === 'string' ? value.toLowerCase() : ''
  if (name === 'informational') return 'info'
  return severities.includes(name) ? name : 'unrated'
}

// Only narrowly shaped public identifiers and short local control numbers
// survive. Free-form rule names receive report-local aliases, even in SARIF.
function ruleLabel(format, raw, aliases) {
  requireValid(string(raw), 'Each finding needs a rule identifier.')
  // Custom rule IDs and cloud categories can resemble public control codes.
  if (format !== 'codescanning' && format !== 'scc') {
    if (/^(?:GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}|CVE-\d{4}-\d{4,12}|CWE-\d{1,6})$/i.test(raw)) return raw
    if (/^[A-Z][A-Za-z0-9]{0,10}[.-]\d{1,8}$/.test(raw)) return raw
  }
  const key = JSON.stringify([format, raw])
  if (!aliases.has(key)) aliases.set(key, format + '-rule-' + (aliases.size + 1))
  return aliases.get(key)
}

function dependabot(data, emit) {
  requireValid(Array.isArray(data), 'Expected a Dependabot alerts array.')
  const seen = new Set()
  for (const alert of data) {
    requireValid(object(alert) && object(alert.security_advisory), 'Invalid Dependabot alert.')
    if (alert.number !== undefined) {
      requireValid(
        Number.isSafeInteger(alert.number) && alert.number > 0 && !seen.has(alert.number),
        'Invalid or repeated Dependabot alert number.',
      )
      seen.add(alert.number)
    }
    const status =
      alert.state === 'open'
        ? 'open'
        : ['fixed', 'dismissed', 'auto_dismissed'].includes(alert.state)
          ? 'closed'
          : 'unknown'
    const advisory = alert.security_advisory
    emit(
      advisory.ghsa_id ?? advisory.cve_id,
      severity(alert.security_vulnerability?.severity ?? advisory.severity),
      status,
    )
  }
  return true
}

// GitHub paginates in HTTP Link headers. The exported JSON body alone
// cannot establish that all pages were collected. Require the caller's
// complete flag, as for Dependabot.
function codeScanning(data, emit) {
  requireValid(Array.isArray(data), 'Expected a repository code scanning alerts array.')
  const seen = new Set()
  for (const alert of data) {
    requireValid(object(alert) && object(alert.rule), 'Invalid code scanning alert.')
    const { number, state, rule } = alert
    requireValid(
      Number.isSafeInteger(number) && number > 0 && !seen.has(number),
      'Invalid or repeated code scanning alert number.',
    )
    seen.add(number)
    const status =
      state === 'open' ? 'open' : ['fixed', 'dismissed', 'closed'].includes(state) ? 'closed' : 'unknown'
    // Diagnostic rule.severity (error, warning, note) is a separate scale.
    const level = rule.security_severity_level
    emit(rule.id, ['critical', 'high', 'medium', 'low'].includes(level) ? level : 'unrated', status)
  }
  return true
}

function securityCommandCenter(data, emit) {
  requireValid(
    object(data) && Array.isArray(data.listFindingsResults),
    'Expected an SCC v2 ListFindingsResponse.',
  )
  const { listFindingsResults, nextPageToken, totalSize } = data
  requireValid(
    (nextPageToken === undefined || typeof nextPageToken === 'string') &&
      (totalSize === undefined || (Number.isSafeInteger(totalSize) && totalSize >= 0)),
    'Invalid SCC pagination metadata.',
  )
  const seen = new Set()
  for (const entry of listFindingsResults) {
    const finding = entry?.finding
    requireValid(object(finding) && string(finding.name), 'Invalid SCC finding.')
    requireValid(!seen.has(finding.name), 'Repeated SCC finding name.')
    seen.add(finding.name)
    // Muting changes visibility. An active finding still requires attention.
    const status = finding.state === 'ACTIVE' ? 'open' : finding.state === 'INACTIVE' ? 'closed' : 'unknown'
    const level = finding.severity
    emit(
      finding.category,
      ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(level) ? severity(level) : 'unrated',
      status,
    )
  }
  // Also catch a final page exported on its own, without earlier findings.
  return !nextPageToken && totalSize === listFindingsResults.length
}

function securityHub(data, emit) {
  const rows = Array.isArray(data) ? data : data?.Findings
  requireValid(Array.isArray(rows), 'Expected a Security Hub Findings array.')
  const seen = new Set()
  for (const finding of rows) {
    requireValid(object(finding) && string(finding.Id), 'Invalid Security Hub finding.')
    const id = JSON.stringify([finding.ProductArn ?? '', finding.Id])
    requireValid(!seen.has(id), 'Repeated Security Hub finding ID.')
    seen.add(id)
    const workflow = finding.Workflow?.Status
    const archived =
      finding.RecordState === 'ARCHIVED' ||
      ['SUPPRESSED', 'RESOLVED'].includes(workflow) ||
      finding.Compliance?.Status === 'PASSED'
    const active =
      (finding.RecordState === undefined || finding.RecordState === 'ACTIVE') &&
      ['NEW', 'NOTIFIED'].includes(workflow)
    emit(
      finding.Compliance?.SecurityControlId ?? finding.GeneratorId,
      severity(finding.Severity?.Label),
      archived ? 'closed' : active ? 'open' : 'unknown',
    )
  }
  // An unconsumed continuation contradicts a complete-export claim.
  return !data.NextToken
}

function scoreOf(value) {
  // SARIF level is a tool diagnostic level, not a vulnerability score.
  if (!(typeof value === 'number' || (typeof value === 'string' && /^\d{1,2}(?:\.\d+)?$/.test(value))))
    return 'unrated'
  const score = Number(value)
  if (!(score > 0 && score <= 10)) return 'unrated'
  return score >= 9 ? 'critical' : score >= 7 ? 'high' : score >= 4 ? 'medium' : 'low'
}

function sarif(data, emit) {
  requireValid(data?.version === '2.1.0' && Array.isArray(data.runs), 'Expected a SARIF 2.1.0 document.')
  let finished = data.runs.length > 0
  for (const run of data.runs) {
    requireValid(object(run?.tool?.driver), 'Missing SARIF driver.')
    const rules = run.tool.driver.rules ?? []
    requireValid(Array.isArray(rules) && Array.isArray(run.invocations ?? []), 'Invalid SARIF run metadata.')
    const byId = new Map()
    for (const rule of rules) {
      requireValid(string(rule?.id) && !byId.has(rule.id), 'Invalid or repeated SARIF rule.')
      byId.set(rule.id, rule)
    }
    if (run.invocations?.some((inv) => inv?.executionSuccessful !== true)) finished = false
    if (run.results == null) {
      finished = false
      continue
    }
    requireValid(Array.isArray(run.results), 'Expected a SARIF results array.')
    for (const result of run.results) {
      requireValid(object(result), 'Invalid SARIF result.')
      if (['pass', 'informational', 'notApplicable'].includes(result.kind)) continue
      const index = result.ruleIndex ?? result.rule?.index ?? -1
      requireValid(
        Number.isInteger(index) && index >= -1 && index < rules.length,
        'Invalid SARIF driver rule index.',
      )
      const id = result.ruleId ?? result.rule?.id ?? rules[index]?.id
      requireValid(index === -1 || rules[index].id === id, 'Conflicting SARIF rule identifiers.')
      const suppressions = result.suppressions ?? []
      requireValid(Array.isArray(suppressions), 'Invalid SARIF suppressions.')
      const hidden = result.baselineState === 'absent' || suppressions.some((s) => s?.status === 'accepted')
      const undecided =
        suppressions.some((s) => !['accepted', 'rejected'].includes(s?.status)) ||
        (result.kind !== undefined && result.kind !== 'fail')
      const score = result.properties?.['security-severity'] ?? byId.get(id)?.properties?.['security-severity']
      emit(id, scoreOf(score), hidden ? 'closed' : undecided ? 'unknown' : 'open')
    }
  }
  return finished
}

function normalized(data, emit) {
  requireValid(Array.isArray(data), 'Expected a normalized finding array.')
  for (const entry of data) {
    requireValid(
      object(entry) && severities.includes(entry.severity) && statuses.includes(entry.status),
      'Use a supported severity and status in normalized findings.',
    )
    emit(entry.rule, entry.severity, entry.status, alias(entry.asset))
  }
  return true
}
const readers = {
  dependabot,
  codescanning: codeScanning,
  securityhub: securityHub,
  scc: securityCommandCenter,
  sarif,
  normalized,
}
const counts = () => ({
  open: 0,
  closed: 0,
  unknown: 0,
  critical: 0,
  high: 0,
  medium: 0,
  low: 0,
  info: 0,
  unrated: 0,
})
const coverage = () => ({ expected: 0, covered: 0, missing: 0, stale: 0, partial: 0, ...counts() })

/**
 * Input contains curated scope aliases and parsed exports. The denominator
 * counts declared (scope, layer, asset) positions, including unobserved assets.
 * No report may claim the same position twice within a snapshot.
 */
export function posture(snapshot) {
  requireValid(
    object(snapshot) &&
      Array.isArray(snapshot.scopes) &&
      snapshot.scopes.length > 0 &&
      snapshot.scopes.length <= maxRecords,
    'Declare expected scopes.',
  )
  const asOf = timeMs(snapshot.asOf)
  requireValid(
    Number.isSafeInteger(snapshot.maxAgeMs) && snapshot.maxAgeMs >= 0,
    'maxAgeMs must be a nonnegative integer.',
  )
  const totals = coverage()
  const scopes = []
  const layers = new Map()
  const rules = new Map()
  const aliases = new Map()
  const findings = []
  const seen = new Set()
  for (const input of snapshot.scopes) {
    requireValid(object(input) && Array.isArray(input.reports ?? []), 'Invalid scope or reports.')
    const scope = alias(input.scope)
    const layer = alias(input.layer)
    const pair = JSON.stringify([scope, layer])
    requireValid(!seen.has(pair), 'Duplicate scope and layer.')
    seen.add(pair)
    if (!layers.has(layer)) layers.set(layer, { layer, ...coverage() })
    const summary = { scope, layer, ...coverage(), assets: [] }
    scopes.push(summary)
    const buckets = [totals, summary, layers.get(layer)]
    const inventory = new Map()
    for (const asset of assets(input.assets)) {
      requireValid(totals.expected < maxRecords, 'Too many expected assets.')
      const entry = { asset, coverage: 'missing', ...counts() }
      inventory.set(asset, entry)
      summary.assets.push(entry)
      for (const bucket of buckets) bucket.expected++
    }
    for (const report of input.reports ?? []) {
      requireValid(
        object(report) && typeof report.format === 'string' && Object.hasOwn(readers, report.format),
        'Unsupported report format.',
      )
      const { format, data, complete = false } = report
      const captured = timeMs(report.capturedAt)
      requireValid(captured <= asOf && typeof complete === 'boolean', 'Invalid report cutoff or completeness.')
      const targets = assets(report.assets)
      requireValid(
        format === 'normalized' || targets.size === 1,
        'Use one inventory alias per raw provider export.',
      )
      for (const asset of targets) {
        requireValid(inventory.get(asset)?.coverage === 'missing', 'Unexpected asset or overlapping reports.')
      }
      const single = targets.values().next().value
      const finished = readers[format](data, (raw, severity, status, asset = single) => {
        requireValid(targets.has(asset), 'Finding outside declared report assets.')
        requireValid(findings.length < maxRecords, 'Too many findings in snapshot.')
        const rule = ruleLabel(format, raw, aliases)
        const key = JSON.stringify([format, rule])
        if (!rules.has(key)) rules.set(key, { format, rule, ...counts() })
        findings.push({ scope, layer, asset, rule, severity, status, format })
        for (const bucket of [...buckets, inventory.get(asset), rules.get(key)]) {
          bucket[status]++
          if (status === 'open') bucket[severity]++
        }
      })
      const stale = asOf - captured > snapshot.maxAgeMs
      for (const asset of targets) {
        inventory.get(asset).coverage = stale ? 'stale' : complete && finished ? 'covered' : 'partial'
      }
    }
    for (const asset of inventory.values()) {
      for (const bucket of buckets) bucket[asset.coverage]++
    }
  }
  return { totals, scopes, layers: [...layers.values()], rules: [...rules.values()], findings }
}
