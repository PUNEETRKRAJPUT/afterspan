import test from 'node:test'
import assert from 'node:assert/strict'
import { review } from '../site/core/replay.mjs'
import { demo } from '../site/core/demo.mjs'

const route = ['source', 'consumer', 'sink']
const options = { scope: 'local/orders', asOf: 100, sloMs: 10, stages: route, complete: route }
const snapshot = (rows, extra = {}) => ({ options: { ...options, ...extra }, rows })
const later = (rows, extra) => snapshot(rows, { asOf: 200, ...extra })
const src = (eventId = 'a', time = 10) => ({ eventId, stage: 'source', time })
const call = (eventId, time) => ({ eventId, stage: 'consumer', time })
const sink = (eventId, effectId, time = 15) => ({ eventId, stage: 'sink', time, effectId })
const receipt = sink('a', 'receipt')
const result = (before, after) => {
  const { items, blocked } = review(before, ['a'], after)
  assert.equal(blocked, !['committed', 'recovered'].includes(items[0].verdict))
  return items[0]
}

test('preflight counts committed receipts separately from attempts and preserves list order', () => {
  const rows = [
    src(),
    call('a', 11),
    call('a', 12),
    receipt,
    sink('a', 'receipt', 16),
    src('b'),
    call('b', 11),
    sink('b', 'two'),
    sink('b', 'one'),
    src('c', 90),
    src('d', 89),
    src('ignored'),
  ]
  const ids = ['d', 'b', 'a', 'absent', 'c']
  const report = review(snapshot(rows), ids)
  assert.deepEqual(
    report.items.map((r) => r.eventId),
    ids,
  )
  assert.deepEqual(
    report.items.map((r) => r.verdict),
    ['missing', 'conflict', 'committed', 'unknown', 'pending'],
  )
  assert.deepEqual(report.totals, {
    committed: 1,
    missing: 1,
    pending: 1,
    unknown: 1,
    conflict: 1,
    recovered: 0,
    regressed: 0,
  })
  assert.ok(report.blocked)
  assert.deepEqual(report.items[1].before.receipts, ['one', 'two'])
  assert.deepEqual(report.items[1].reasons, ['multiple_receipts'])
  assert.deepEqual(report.items[2], {
    eventId: 'a',
    verdict: 'committed',
    reasons: ['single_receipt'],
    before: { attempts: 2, receipts: ['receipt'], findings: ['repeated_observation'] },
  })
  assert.deepEqual(report.items[3].reasons, ['event_not_found'])
  assert.deepEqual(report, review(snapshot([...rows].reverse()), ids))
  assert.equal(review(snapshot(rows), ['a']).blocked, false)
})

test('both complete endpoints are required, including for a single visible committed receipt', () => {
  for (const [rows, extra, reason] of [
    [[src(), receipt], { complete: ['sink'] }, 'source_partial'],
    [[src(), receipt], { complete: ['source'] }, 'sink_partial'],
    [[src()], { complete: ['source'] }, 'sink_partial'],
    [[src(), sink('a')], {}, 'unidentified_receipt'],
    [[src(), receipt, sink('a')], {}, 'unidentified_receipt'],
    [[receipt], {}, 'source_missing'],
    [[src('outside')], {}, 'event_not_found'],
  ]) {
    const before = snapshot(rows, extra)
    const commit = rows.includes(receipt) ? receipt : sink('a', 'receipt', 150)
    for (const after of [undefined, later([src(), commit])]) {
      const item = result(before, after)
      assert.equal(item.verdict, 'unknown')
      assert.ok(item.reasons.includes(reason))
    }
  }
})

test('intermediate gaps and late commits remain visible without implying another write is needed', () => {
  for (const [complete, code] of [
    [route, 'missing_stage'],
    [['source', 'sink'], 'coverage_gap'],
  ]) {
    const before = snapshot([src()], { complete })
    const after = later([src(), sink('a', 'receipt', 150)], { complete })
    const item = result(before, after)
    assert.equal(item.verdict, 'recovered')
    assert.deepEqual(item.reasons, ['new_receipt'])
    assert.deepEqual(item.before.findings, ['missing_stage'])
    assert.deepEqual(item.after.findings, [code, 'late_sink'].sort())
    assert.equal(result(after).verdict, 'committed')
  }
  const pending = snapshot([src('a', 90)])
  assert.equal(result(pending, later([src('a', 90)])).verdict, 'missing')
})

test('receipt ownership spans every ID in both snapshots, even unselected and disappearing owners', () => {
  const shared = snapshot([src(), receipt, src('b'), sink('b', 'receipt'), src('c'), sink('c', 'receipt')])
  for (const id of ['a', 'b', 'c']) {
    const item = review(shared, [id]).items[0]
    assert.equal(item.verdict, 'conflict')
    assert.deepEqual(item.reasons, ['shared_receipt'])
  }
  const before = snapshot([src(), receipt, src('b')])
  const after = later([src('b'), sink('b', 'receipt', 130)])
  assert.equal(result(before, after).verdict, 'regressed')
  assert.ok(result(before, after).reasons.includes('shared_receipt'))
  const stolen = review(before, ['b'], after).items[0]
  assert.equal(stolen.verdict, 'conflict')
  assert.ok(stolen.reasons.includes('shared_receipt'))
  assert.equal(result(shared, later([src(), receipt])).verdict, 'conflict')
})

test('adding or replacing a known receipt regresses, losing history remains inconclusive', () => {
  const before = snapshot([src(), receipt])
  for (const [rows, verdict, reason] of [
    [[src(), receipt, sink('a', 'receipt', 105)], 'committed', 'single_receipt'],
    [[src(), receipt, sink('a', 'new', 105)], 'regressed', 'multiple_receipts'],
    [[src(), sink('a', 'new', 105)], 'regressed', 'receipt_changed'],
    [[src(), sink('a', 'receipt', 110)], 'regressed', 'receipt_changed'],
    [[src()], 'unknown', 'receipt_disappeared'],
    [[src('b')], 'unknown', 'event_disappeared'],
    [[src(), receipt, sink('a')], 'unknown', 'unidentified_receipt'],
  ]) {
    const item = result(before, later(rows))
    assert.equal(item.verdict, verdict)
    assert.ok(item.reasons.includes(reason))
  }
  assert.equal(result(before, later(before.rows, { complete: ['source'] })).verdict, 'unknown')
})

test('recovery requires the same source identity and a receipt strictly after the previous cutoff', () => {
  const source = { ...src(), key: 'order', version: 0, digest: 'state' }
  const before = snapshot([source])
  const done = sink('a', 'receipt', 101)
  const item = result(before, later([source, done]))
  assert.equal(item.verdict, 'recovered')
  assert.deepEqual(result(before, later([source, { ...done, time: 100 }])).reasons, ['backdated_receipt'])
  for (const patch of [
    { time: 11 },
    { key: 'changed' },
    { version: 1 },
    { digest: undefined },
    { effectId: 'tx' },
  ]) {
    const changed = result(before, later([{ ...source, ...patch }, done]))
    assert.equal(changed.verdict, 'conflict')
    assert.ok(changed.reasons.includes('source_changed'))
  }
  const disputed = snapshot([source, { ...source, version: 2 }])
  assert.equal(result(disputed, later([source, done])).verdict, 'conflict')
  const commits = snapshot([{ ...source, effectId: 'tx-1' }, { ...source, effectId: 'tx-2' }, receipt])
  assert.deepEqual(result(commits).reasons, ['identity_conflict'])
})

test('inconsistent ledger identity, state and timing block an otherwise single receipt', () => {
  const source = { ...src(), key: 'order', version: 0, digest: 'state' }
  for (const [patch, reason] of [
    [{ key: 'other' }, 'identity_conflict'],
    [{ version: 2 }, 'state_conflict'],
    [{ digest: 'other' }, 'state_conflict'],
    [{ time: 9 }, 'time_conflict'],
  ]) {
    const item = result(snapshot([source, { ...receipt, ...patch }]))
    assert.equal(item.verdict, 'conflict')
    assert.ok(item.reasons.includes(reason))
  }
})

test('reject incomparable snapshots without exposing input values', () => {
  const privateText = 'do-not-print'
  const before = snapshot([src()])
  for (const patch of [
    { scope: undefined },
    { scope: '  ' },
    { scope: privateText },
    { scope: 1 },
    { asOf: 100 },
    { asOf: 90 },
    { sloMs: 11 },
    { stages: ['source', 'sink'], complete: ['source', 'sink'] },
  ]) {
    assert.throws(
      () => result(before, later([src()], patch)),
      (e) => !e.message.includes(privateText),
    )
  }
  assert.throws(() => result(snapshot([src()], { scope: undefined }), later([src()])), /scope/)
  assert.throws(() => result(demo('refunds')), /delivery/)
  assert.throws(() => result(before, demo('refunds')), /scope|delivery/)
  assert.throws(() => result(null), /snapshot/)
  const payload = { ...src(), key: privateText, service: privateText, traceId: privateText }
  assert.ok(!JSON.stringify(result(snapshot([payload], { scope: privateText }))).includes(privateText))
})

test('reject malformed and repeated IDs explicitly, preserve whitespace and opaque IDs', () => {
  for (const ids of [
    null,
    [],
    'a',
    [1],
    [null],
    [''],
    [' '],
    ['a\n'],
    ['\u202e'],
    ['a'.repeat(257)],
    Array(1),
    Array(25001),
  ])
    assert.throws(() => review(snapshot([src()]), ids), /event ID/)
  assert.throws(
    () => review(snapshot([src()]), ['secret', 'secret']),
    /^Error: Duplicate event ID in the requested list\.$/,
  )
  const ids = ['__proto__', 'constructor', 'a', ' a ', '🌱'.repeat(256)]
  const before = snapshot(ids.map((id) => Object.freeze(src(id))))
  assert.equal(review(before, ids).totals.missing, ids.length)
})

test('the order demo separates duplicate deliveries, duplicate effects and delayed writes', () => {
  const { items } = review(demo(), ['evt_71029', 'evt_71008', 'evt_71014', 'evt_71013'])
  assert.deepEqual(
    items.map((r) => r.verdict),
    ['committed', 'conflict', 'committed', 'committed'],
  )
  assert.equal(items[0].before.attempts, 2)
  assert.equal(items[0].before.receipts.length, 1)
  assert.equal(items[1].before.receipts.length, 2)
  assert.ok(items[2].before.findings.includes('late_sink'))
  assert.ok(items[3].before.findings.includes('coverage_gap'))
})

test('large cumulative snapshots are invariant to row order and preserve input objects', () => {
  const ids = Array.from({ length: 2000 }, (_, i) => 'order-' + i)
  const sources = ids.map((id) => Object.freeze(src(id)))
  const receipts = ids.map((id) => Object.freeze(sink(id, 'receipt-' + id, 140)))
  const before = snapshot(Object.freeze(sources))
  const after = later(Object.freeze([...sources, ...receipts]))
  const report = review(before, ids, after)
  assert.equal(report.totals.recovered, ids.length)
  assert.equal(report.blocked, false)
  assert.deepEqual(report, review(snapshot([...sources].reverse()), ids, later([...after.rows].reverse())))
})
