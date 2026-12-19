import test from 'node:test'
import assert from 'node:assert/strict'
import { posture } from '../site/core/posture.mjs'
import { review, summary } from '../site/core/review.mjs'

function snapshot(format, data, extra = {}, asOf = 200) {
  const assets = ['example']
  const reports = [{ format, data, capturedAt: asOf, complete: true, assets, ...extra }]
  return { asOf, maxAgeMs: 50, scopes: [{ scope: 'Demo', layer: 'Service', assets, reports }] }
}

const alert = (number, state, level) => ({
  number,
  state,
  rule: { id: 'Private-123', severity: 'error', security_severity_level: level, description: 'private-body' },
  most_recent_instance: { message: { text: 'private-message' }, location: { path: 'private-path' } },
  html_url: 'https://private.invalid/',
})
const entry = (id, state, severity) => ({
  finding: {
    name: 'private-finding-' + id,
    category: 'Private-123',
    state,
    severity,
    mute: 'MUTED',
    resourceName: 'private-resource',
    sourceProperties: { arbitrary: 'private-text' },
  },
  resource: { name: 'private-resource' },
})
const cloud = (...rows) => ({ listFindingsResults: rows, totalSize: rows.length })

test('GitHub distinguishes alert state and security severity from the diagnostic level', () => {
  const data = [
    alert(1, 'open', 'high'),
    alert(2, 'open', null),
    alert(3, 'open', 'warning'),
    alert(4, 'fixed', 'critical'),
    alert(5, 'dismissed', 'medium'),
    alert(6, 'closed', 'low'),
    alert(7, 'new-state', 'critical'),
  ]
  const result = posture(snapshot('codescanning', data))
  assert.deepEqual(
    result.findings.map((f) => f.status),
    ['open', 'open', 'open', 'closed', 'closed', 'closed', 'unknown'],
  )
  assert.equal(result.totals.high, 1)
  assert.equal(result.totals.unrated, 2)
  assert.equal(result.totals.critical, 0)
  assert.equal(result.rules.length, 1)
  assert.equal(result.rules[0].rule, 'codescanning-rule-1')
  assert.doesNotMatch(JSON.stringify(result), /private/i)
  assert.equal(posture(snapshot('codescanning', [], { complete: undefined })).totals.partial, 1)
  assert.equal(posture(snapshot('codescanning', [])).totals.covered, 1)
})

test('SCC counts muted active findings, keeps unknown states and never exports resource names', () => {
  const data = cloud(
    entry(1, 'ACTIVE', 'CRITICAL'),
    entry(2, 'ACTIVE', 'HIGH'),
    entry(3, 'ACTIVE', 'MEDIUM'),
    entry(4, 'ACTIVE', 'LOW'),
    entry(5, 'ACTIVE', 'SEVERITY_UNSPECIFIED'),
    entry(6, 'INACTIVE', 'HIGH'),
    entry(7, 'STATE_UNSPECIFIED', 'HIGH'),
  )
  const copy = structuredClone(data)
  const result = posture(snapshot('scc', data))
  assert.deepEqual(data, copy)
  assert.equal(result.totals.covered, 1)
  assert.equal(result.totals.open, 5)
  assert.equal(result.totals.closed, 1)
  assert.equal(result.totals.unknown, 1)
  for (const key of ['critical', 'high', 'medium', 'low', 'unrated']) assert.equal(result.totals[key], 1)
  assert.equal(result.rules[0].rule, 'scc-rule-1')
  assert.doesNotMatch(JSON.stringify(result), /private/i)
})

test('SCC requires a matching total and no continuation for coverage and baseline comparisons', () => {
  const report = cloud(entry(1, 'ACTIVE', 'HIGH'))
  const baseline = snapshot('scc', cloud(), {}, 100)
  for (const patch of [
    { nextPageToken: 'private-token' },
    { totalSize: 2 },
    { totalSize: 0 },
    { totalSize: undefined },
  ]) {
    const result = review(snapshot('scc', { ...report, ...patch }), baseline)
    assert.equal(result.totals.partial, 1)
    assert.equal(result.totals.high, 1)
    assert.equal(summary(result).comparison.inconclusive, 1)
    assert.doesNotMatch(JSON.stringify(result), /private/i)
  }
  const complete = snapshot('scc', { ...report, nextPageToken: '' })
  assert.equal(summary(review(complete, baseline)).comparison.increases, 1)
  assert.equal(posture(snapshot('scc', cloud(), { complete: false })).totals.partial, 1)
  assert.equal(posture(snapshot('scc', report, { capturedAt: 0 })).totals.stale, 1)
})

test('reject duplicate identities, malformed report shapes and invalid metadata with safe diagnostics', () => {
  const item = alert(1, 'open', 'low')
  const finding = entry(1, 'ACTIVE', 'LOW')
  for (const [format, data] of [
    ['codescanning', { alerts: [item] }],
    ['codescanning', [item, item]],
    ['codescanning', [{ ...item, number: -1 }]],
    ['codescanning', [{ ...item, rule: {} }]],
    ['codescanning', [null]],
    ['scc', [finding]],
    ['scc', cloud(finding, finding)],
    ['scc', cloud({ finding: { name: 'private-id' } })],
    ['scc', cloud(null)],
    ['scc', { ...cloud(), totalSize: '0' }],
    ['scc', { ...cloud(), nextPageToken: false }],
    ['__proto__', []],
    ['toString', []],
    [['scc'], cloud()],
  ]) {
    assert.throws(
      () => posture(snapshot(format, data)),
      (e) => e instanceof TypeError && !/private/i.test(e.message),
    )
  }
})
