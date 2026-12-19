import test from 'node:test'
import assert from 'node:assert/strict'
import { review } from '../site/core/review.mjs'
import { triage, triageNotes } from '../site/core/triage.mjs'
import { sample, baseline } from '../site/security/sample.mjs'

const finding = (asset, severity, status = 'open') => ({
  asset,
  severity,
  status,
  rule: 'TEST-117',
  message: 'private-payload',
})
function snapshot(asOf, assets, data, options = {}) {
  return {
    asOf,
    maxAgeMs: 10,
    scopes: [
      {
        scope: 'Private Team',
        layer: 'Private Layer',
        assets,
        reports: [{ assets, data, complete: true, capturedAt: asOf, format: 'normalized', ...options }],
      },
    ],
  }
}

test('the demo groups overlapping reasons per position and keeps totals safe for an aggregate export', () => {
  const report = review(sample, baseline)
  const original = structuredClone(report)
  const result = triage(report)
  assert.deepEqual(result.totals, {
    review: 7,
    critical: 1,
    high: 3,
    unknown: 0,
    unrated: 0,
    incomplete: 3,
    increases: 1,
    inconclusive: 3,
    removed: 0,
  })
  assert.equal(result.items.length, 7)
  assert.deepEqual(result.items[0].reasons, ['critical', 'increases'])
  assert.equal(result.items[0].ref, 'case-1')
  assert.equal(result.items[0].asset, 'order-api')
  assert.equal(result.items[0].findings.length, 1)
  assert.ok(result.items.every((a) => a.questions.length && a.questions.every((q) => q.endsWith('?'))))
  assert.ok(result.items.every((a) => a.evidence.length && a.reasons.length))
  assert.deepEqual(triage(report), result)
  assert.deepEqual(report, original)
})

test('prioritizes open critical and high over missing ratings and unknown statuses, ignoring closed severity', () => {
  const data = [
    finding('a', 'critical', 'closed'),
    finding('b', 'unrated', 'closed'),
    finding('c', 'unrated'),
    finding('d', 'critical', 'unknown'),
    finding('e', 'high'),
    finding('f', 'critical'),
    finding('f', 'critical'),
    finding('f', 'high'),
  ]
  const { totals, items } = triage(review(snapshot(200, ['a', 'b', 'c', 'd', 'e', 'f'], data)))
  assert.deepEqual(
    items.map((a) => a.asset),
    ['f', 'e', 'd', 'c'],
  )
  assert.deepEqual(
    items.map((a) => a.reasons),
    [['critical', 'high'], ['high'], ['unknown'], ['unrated']],
  )
  assert.equal(totals.critical, 1)
  assert.equal(totals.high, 2)
  assert.equal(totals.unknown, 1)
  assert.equal(totals.unrated, 1)
  assert.equal(totals.inconclusive, 0)
})

test('the default brief excludes aliases, rule labels and raw evidence, including in baseline changes', () => {
  const data = [
    finding('private-asset', 'high'),
    { ...finding('private-asset', 'low'), rule: 'private-rule' },
  ]
  const report = review(snapshot(200, ['private-asset'], data), snapshot(100, ['private-asset'], []))
  const text = triageNotes(report)
  assert.match(text, /case-1/)
  assert.match(text, /Open count up by 2/)
  assert.match(text, /Questions for the owner/)
  assert.doesNotMatch(text, /private|TEST-117|normalized/i)
  assert.equal(triageNotes(report, 'true'), text)
  const details = triageNotes(report, true)
  for (const label of ['Private Team', 'Private Layer', 'private-asset', 'TEST-117', 'normalized-rule-1'])
    assert.ok(details.includes(label))
  assert.doesNotMatch(details, /private-payload|private-rule/)
})

test('a stale or incomplete export remains a coverage gap even with zero findings', () => {
  for (const options of [{ complete: false }, { capturedAt: 189 }]) {
    const current = snapshot(200, ['config'], [], options)
    const prior = snapshot(100, ['config'], [finding('config', 'critical')])
    const { items, totals } = triage(review(current, prior))
    assert.deepEqual(items[0].reasons, ['incomplete', 'inconclusive'])
    assert.equal(totals.critical, 0)
    assert.equal(totals.incomplete, 1)
    assert.equal(totals.inconclusive, 1)
    assert.equal(items[0].change, null)
  }
})

test('missing inventory evidence stays distinct from baseline-only positions and count increases', () => {
  const current = snapshot(200, ['same', 'new'], [finding('same', 'low')])
  current.scopes[0].assets = ['same', 'new', 'absent']
  const prior = snapshot(100, ['same', 'old'], [])
  const { totals, items } = triage(review(current, prior))
  assert.equal(totals.review, 4)
  assert.equal(totals.removed, 1)
  assert.equal(totals.incomplete, 1)
  assert.equal(totals.increases, 1)
  assert.equal(totals.inconclusive, 3)
  assert.deepEqual(items.find((a) => a.asset === 'absent').reasons, ['incomplete', 'inconclusive'])
  assert.deepEqual(items.find((a) => a.asset === 'old').reasons, ['removed', 'inconclusive'])
  assert.deepEqual(items.find((a) => a.asset === 'new').reasons, ['inconclusive'])
  assert.deepEqual(items.find((a) => a.asset === 'same').reasons, ['increases'])
})

test('unknown ratings and rule labels stay attached to the correct scope and layer', () => {
  const a = snapshot(200, ['shared'], [finding('shared', 'unrated')])
  const b = snapshot(200, ['shared'], [finding('shared', 'medium')])
  a.scopes.push({ ...b.scopes[0], layer: 'Elsewhere' }, { ...b.scopes[0], scope: 'Other' })
  const result = triage(review(a))
  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].findings.length, 1)
  assert.equal(result.items[0].unrated, 1)
  assert.equal(result.items[0].scope, 'Private Team')
  assert.equal(result.items[0].layer, 'Private Layer')
})

test('a comparable drop or a remaining medium finding alone does not imply resolution', () => {
  const current = snapshot(200, ['service'], [finding('service', 'medium')])
  const prior = snapshot(100, ['service'], [finding('service', 'critical'), finding('service', 'medium')])
  const report = review(current, prior)
  assert.equal(report.assets[0].change, -1)
  assert.equal(triage(report).items.length, 0)
  assert.match(triageNotes(report), /Other findings may remain open/)
})
