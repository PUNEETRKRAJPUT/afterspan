import test from 'node:test'
import assert from 'node:assert/strict'
import { audit, brief, notes } from '../site/core/audit.mjs'
import { demo } from '../site/core/demo.mjs'
import { normalize } from '../site/core/evidence.mjs'

const scope = {
  eventId: 'private-request',
  actor: 'private-actor',
  key: 'private-account',
  environment: 'private-stage',
  action: 'private-action',
  digest: 'private-digest',
  approvalId: 'private-approval',
}
const stages = ['source', 'consumer', 'sink']
const options = { policy: 'approval', complete: stages, asOf: 1000, sloMs: 500 }
const records = () => [
  { ...scope, stage: 'source', time: 1, expiresAt: 100 },
  { ...scope, stage: 'consumer', time: 99 },
  { ...scope, stage: 'sink', time: 101, effectId: 'private-ledger' },
]
const result = (rows) => audit(normalize(rows), options)
const codes = (rows) => result(rows).flows.flatMap((f) => f.findings.map((f) => f.code))

test('grant lifetime applies to invocation, including the exact expiry boundary', () => {
  const rows = records()
  assert.deepEqual(codes(rows), [])
  rows[1].time = 100
  assert.deepEqual(codes(rows), ['expired_grant'])
  rows[1].time = 0
  assert.ok(codes(rows).includes('before_grant'))
  rows[0].expiresAt = 1
  assert.ok(codes(rows).includes('invalid_grant'))
})
test('different execution, target and parameters are reviewable discrepancies', () => {
  for (const k of ['approvalId', 'actor', 'environment', 'action', 'key', 'digest']) {
    for (const i of [1, 2]) {
      const rows = records()
      rows[i][k] = 'other'
      assert.deepEqual(codes(rows), [
        k === 'key' ? 'key_drift' : k === 'digest' ? 'digest_drift' : 'scope_mismatch',
      ])
    }
  }
})
test('approval audit needs all binding evidence, expiry and durable effect ID', () => {
  for (const [i, r] of records().entries()) {
    for (const k of Object.keys(r).filter((k) => !['eventId', 'stage', 'time'].includes(k))) {
      const rows = records()
      delete rows[i][k]
      assert.equal(result(rows).flows[0].status, 'unknown')
    }
  }
})
test('a missing approval in sampled evidence stays uncertain', () => {
  const rows = records().slice(1)
  assert.equal(result(rows).flows[0].status, 'issue')
  assert.equal(audit(rows, { ...options, complete: [] }).flows[0].status, 'unknown')
})
test('one receipt and one approval cannot be shared across requests', () => {
  const rows = records()
  const two = rows.concat(rows.map((r) => ({ ...r, eventId: 'second' })))
  for (const f of result(two).flows) {
    assert.deepEqual(f.findings.map((v) => v.code).sort(), ['approval_reuse', 'shared_receipt'])
  }
  assert.ok(codes([...rows, { ...rows[0], actor: 'other' }]).includes('conflicting_grants'))
})
test('redaction drops bindings and timestamps. Opt-in includes only event ID and cutoff', () => {
  const rows = records()
  rows[2].actor = 'different'
  const data = result(rows)
  assert.doesNotMatch(JSON.stringify(brief(data)) + notes(data), /private-|different/)
  const opt = brief(data, true)
  assert.equal(opt.review[0].eventId, scope.eventId)
  assert.doesNotMatch(JSON.stringify(opt), /private-actor|different|private-account/)
})
test('demos exercise different scopes and reject misspelled policies', () => {
  for (const name of ['orders', 'refunds']) {
    const d = demo(name)
    assert.ok(Object.values(audit(d.rows, d.options).totals).every((n) => n > 0))
  }
  assert.throws(() => audit(records(), { ...options, policy: 'approvals' }))
  assert.throws(() => audit(records(), { ...options, stages: ['source', 'sink'] }))
})
