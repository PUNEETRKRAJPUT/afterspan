import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { posture } from '../site/core/posture.mjs'

const sample = () => JSON.parse(readFileSync(new URL('../site/security/sample.json', import.meta.url)))
const stamp = 1000
const scope = (reports, assets = ['store']) => ({ scope: 'West', layer: 'Data', assets, reports })
const snapshot = (scopes) => ({ asOf: stamp, maxAgeMs: 100, scopes })
const report = (format, data, other) => ({
  format,
  data,
  capturedAt: stamp,
  assets: ['store'],
  complete: true,
  ...other,
})
const analyze = (format, data, other) => posture(snapshot([scope([report(format, data, other)])]))
const item = { asset: 'store', rule: 'DB-123', severity: 'high', status: 'open' }
const rawAlert = {
  number: 1,
  security_advisory: { ghsa_id: 'GHSA-2222-3333-4444', severity: 'critical' },
  state: 'open',
}
const asff = {
  Id: 'finding-1',
  Compliance: { SecurityControlId: 'S3.1' },
  Severity: { Label: 'HIGH' },
  Workflow: { Status: 'NEW' },
}
const sarif = (results, extra) => ({
  version: '2.1.0',
  runs: [
    {
      tool: {
        driver: { name: 'fixture', rules: [{ id: 'R-1', properties: { 'security-severity': '8.8' } }] },
      },
      results,
      ...extra,
    },
  ],
})

test('the checked-in example tracks coverage independently from severity and workflow status', () => {
  const data = sample()
  const copy = structuredClone(data)
  const outcome = posture(data)
  assert.deepEqual(data, copy)
  assert.deepEqual(outcome, posture(copy))
  assert.deepEqual(outcome.totals, {
    expected: 9,
    covered: 6,
    missing: 1,
    stale: 1,
    partial: 1,
    open: 7,
    closed: 1,
    unknown: 0,
    critical: 1,
    high: 3,
    medium: 2,
    low: 1,
    info: 0,
    unrated: 0,
  })
  assert.equal(outcome.findings.length, 8)
  assert.equal(outcome.scopes[2].assets[2].coverage, 'missing')
  assert.equal(outcome.scopes[2].assets[1].coverage, 'stale')
  assert.equal(outcome.scopes[2].assets[1].open, 1)
  assert.equal(outcome.scopes[3].assets[2].coverage, 'partial')
  assert.equal(outcome.layers.find((r) => r.layer === 'Datastores').high, 1)
  assert.equal(outcome.rules.find((r) => r.rule === 'APP-014').high, 1)
})

test('an empty export covers only declared assets, and only when recent and exhaustive', () => {
  const current = report('normalized', [], { capturedAt: 900 })
  const missing = posture(snapshot([scope([], ['a', 'b'])]))
  assert.equal(missing.totals.missing, 2)
  const exact = posture(snapshot([scope([current], ['store', 'backup'])]))
  assert.equal(exact.totals.covered, 1)
  assert.equal(exact.totals.missing, 1)
  assert.equal(analyze('normalized', [], { capturedAt: 899 }).totals.stale, 1)
  assert.equal(analyze('normalized', [], { complete: undefined }).totals.partial, 1)
  assert.equal(analyze('normalized', [], { capturedAt: 899, complete: false }).totals.stale, 1)
  assert.equal(analyze('dependabot', []).totals.covered, 1)
})

test('shared layer and rule aggregates use distinct inventory positions and only open severities', () => {
  const first = scope([report('normalized', [item, { ...item, status: 'closed' }])])
  const second = { ...scope([report('normalized', [{ ...item, status: 'unknown' }])]), scope: 'East' }
  const result = posture(snapshot([first, second]))
  assert.equal(result.totals.expected, 2)
  assert.equal(result.layers.length, 1)
  assert.equal(result.rules.length, 1)
  for (const bucket of [result.totals, result.layers[0], result.rules[0]]) {
    assert.equal(bucket.open, 1)
    assert.equal(bucket.closed, 1)
    assert.equal(bucket.unknown, 1)
    assert.equal(bucket.high, 1)
  }
})

test('Dependabot retains separate alert numbers and gives vulnerability severity precedence', () => {
  const states = ['open', 'fixed', 'dismissed', 'auto_dismissed', 'future-state']
  const rows = states.map((state, i) => ({
    ...rawAlert,
    number: i + 1,
    state,
    security_vulnerability: { severity: 'moderate' },
  }))
  const result = analyze('dependabot', rows)
  assert.deepEqual(
    result.findings.map((f) => f.status),
    ['open', 'closed', 'closed', 'closed', 'unknown'],
  )
  assert.equal(result.totals.critical, 0)
  assert.equal(result.totals.unrated, 1)
  assert.throws(() => analyze('dependabot', [rawAlert, rawAlert]))
  assert.throws(() => analyze('dependabot', [{ number: 1 }]))
})

test('Security Hub respects continuation, workflow, archive and indeterminate states', () => {
  const Findings = [
    asff,
    { ...asff, Id: '2', Workflow: { Status: 'NOTIFIED' } },
    { ...asff, Id: '3', RecordState: 'ARCHIVED' },
    { ...asff, Id: '4', Workflow: { Status: 'RESOLVED' } },
    { ...asff, Id: '5', Workflow: { Status: 'SUPPRESSED' } },
    { ...asff, Id: '6', Workflow: undefined },
    { ...asff, Id: '7', Compliance: { ...asff.Compliance, Status: 'PASSED' } },
  ]
  const result = analyze('securityhub', { Findings, NextToken: 'private-marker' })
  assert.equal(result.totals.partial, 1)
  assert.deepEqual(
    result.findings.map((f) => f.status),
    ['open', 'open', 'closed', 'closed', 'closed', 'unknown', 'closed'],
  )
  assert.equal(analyze('securityhub', Findings).totals.covered, 1)
  assert.throws(() => analyze('securityhub', { Findings: [asff, asff] }))
})

test('SARIF applies rule and result scores and does not turn error diagnostics into critical risk', () => {
  const scores = ['0.1', 3.9, 4, 6.9, '7.0', 8.9, 9, 10, 11, '1x', 0]
  const results = scores.map((score) => ({ ruleId: 'R-1', properties: { 'security-severity': score } }))
  results.push({ ruleIndex: 0 }, { ruleId: 'R-2', level: 'error' })
  assert.deepEqual(
    analyze('sarif', sarif(results)).findings.map((f) => f.severity),
    [
      'low',
      'low',
      'medium',
      'medium',
      'high',
      'high',
      'critical',
      'critical',
      'unrated',
      'unrated',
      'unrated',
      'high',
      'unrated',
    ],
  )
})

test('SARIF distinguishes missing results, failed invocations, accepted suppressions and reviews', () => {
  assert.equal(analyze('sarif', sarif(undefined)).totals.partial, 1)
  assert.equal(analyze('sarif', sarif([])).totals.covered, 1)
  assert.equal(analyze('sarif', sarif([], { invocations: [{ executionSuccessful: false }] })).totals.partial, 1)
  const results = [
    { kind: 'pass' },
    { kind: 'informational' },
    { kind: 'notApplicable' },
    { kind: 'fail' },
    { kind: 'review' },
    { kind: 'open' },
    { baselineState: 'absent' },
    { suppressions: [{ status: 'accepted' }] },
    { suppressions: [{ status: 'rejected' }] },
    { suppressions: [{ status: 'underReview' }] },
  ].map((fields) => ({ ruleId: 'R-1', ...fields }))
  assert.deepEqual(
    analyze('sarif', sarif(results)).findings.map((f) => f.status),
    ['open', 'unknown', 'unknown', 'closed', 'closed', 'open', 'unknown'],
  )
  assert.throws(() => analyze('sarif', sarif([{ ruleId: 'R-2', ruleIndex: 0 }])))
  assert.throws(() => analyze('sarif', sarif([{ ruleIndex: 99 }])))
})

test('messages, snippets, account IDs, paths and arbitrary provider rule strings never enter results', () => {
  const secret = 'private-canary-729'
  const reports = [
    analyze('dependabot', [
      {
        ...rawAlert,
        dependency: { manifest_path: secret },
        security_advisory: { ...rawAlert.security_advisory, description: secret },
      },
    ]),
    analyze('securityhub', {
      Findings: [
        {
          ...asff,
          Id: secret,
          Compliance: undefined,
          GeneratorId: secret,
          ProductArn: secret,
          Resources: [{ Id: secret }],
        },
      ],
    }),
    analyze(
      'sarif',
      sarif([{ ruleId: secret, message: { text: secret }, locations: [{ snippet: { text: secret } }] }]),
    ),
    analyze('normalized', [{ ...item, rule: secret, message: secret, snippet: secret }]),
  ]
  for (const result of reports) {
    assert.ok(!JSON.stringify(result).includes(secret))
    assert.deepEqual(Object.keys(result.findings[0]).sort(), [
      'asset',
      'format',
      'layer',
      'rule',
      'scope',
      'severity',
      'status',
    ])
  }
  assert.throws(
    () => analyze('normalized', [{ ...item, asset: secret }]),
    (e) => !e.message.includes(secret),
  )
})

test('reject ambiguous scopes, overlapping reports, unlisted assets and future exports', () => {
  const one = report('normalized', [item])
  for (const input of [
    snapshot([]),
    snapshot([scope([]), scope([])]),
    snapshot([scope([], [])]),
    snapshot([scope([], ['one', 'one'])]),
    snapshot([scope([one, one])]),
    snapshot([scope([one], ['other'])]),
    snapshot([scope([{ ...one, complete: 'true' }])]),
    snapshot([scope([{ ...one, capturedAt: 1001 }])]),
    snapshot([scope([report('dependabot', [], { assets: ['one', 'two'] })], ['one', 'two'])]),
    snapshot([{ ...scope([]), layer: 'https://private.invalid' }]),
    { ...snapshot([scope([])]), maxAgeMs: -1 },
    { ...snapshot([scope([])]), asOf: 'yesterday' },
  ])
    assert.throws(() => posture(input))
  assert.throws(() => analyze('normalized', [{ ...item, severity: 'panic' }]))
  assert.throws(() => analyze('normalized', [{ ...item, status: 'unhandled' }]))
  assert.throws(() => analyze('normalized', Array(25001).fill(item)))
  assert.throws(() => analyze('unsupported', []))
})
