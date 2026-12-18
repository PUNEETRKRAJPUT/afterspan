import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decode, normalize, timeMs } from '../site/core/evidence.mjs'
import { reconcile } from '../site/core/reconcile.mjs'

const path = ['source', 'outbox', 'cdc', 'kafka', 'consumer', 'sink']
const pathOptions = { stages: path, complete: path, asOf: 1000, sloMs: 100 }
const ends = ['source', 'sink']
const short = { ...pathOptions, stages: ends, complete: ends }
const item = (stage, time, values = {}) => ({ stage, eventId: 'receipt', time, ...values })
const full = path.map((stage, i) => item(stage, 200 + i))
const run = (rows, options = short) => reconcile(rows, options).flows[0]
const codes = (flow) => flow.findings.map((f) => f.code)
const sources = (eventId, version, time, key = 'item') => item('source', time, { eventId, version, key })

test('a complete observation path needs no optional metadata or completeness promise', () => {
  const input = Object.freeze(full.map((row) => Object.freeze({ ...row })).reverse())
  const frozen = Object.freeze({ asOf: 1000, sloMs: 5 })
  const flow = run(input, frozen)
  assert.equal(flow.ageMs, 800)
  assert.equal(flow.latencyMs, 5)
  assert.equal(flow.status, 'ok')
  assert.deepEqual(flow.findings, [])
  assert.deepEqual(flow.rows, full)
  for (const [i, row] of flow.rows.entries()) assert.equal(row, input[input.length - i - 1])
  assert.deepEqual(reconcile([], short), { flows: [] })
})

test('the exact target boundary still allows completion, even at epoch and zero budget', () => {
  const rows = [item('source', 0)]
  const config = { ...short, asOf: 0, sloMs: 0 }
  assert.equal(run(rows, config).status, 'pending')
  assert.equal(run([item('sink', 0), ...rows], config).latencyMs, 0)
  assert.equal(run([item('sink', 0), ...rows], config).status, 'ok')
  assert.equal(run(rows, { ...config, asOf: 1 }).status, 'issue')
  assert.equal(run([item('source', 900)]).status, 'pending')
  assert.equal(run([item('source', 899)]).status, 'issue')
})

test('missing tails identify one first verified gap, avoiding cascaded failure claims', () => {
  for (const [index, stage] of path.entries()) {
    if (!index) continue
    const rows = full.slice(0, index)
    const missing = run(rows, pathOptions)
    assert.equal(missing.status, 'issue')
    assert.equal(missing.latencyMs, null)
    assert.deepEqual(codes(missing), ['missing_stage'])
    assert.equal(missing.findings[0].stage, stage)
    const pending = run(rows, { ...pathOptions, asOf: 300 })
    assert.equal(pending.status, 'pending')
    assert.deepEqual(codes(pending), ['pending'])
    const partial = run(rows, { ...pathOptions, complete: [] })
    assert.equal(partial.status, 'unknown')
    assert.deepEqual(codes(partial), ['coverage_gap'])
  }
  const sinkOnly = run(full.slice(0, 2), { ...pathOptions, complete: ['sink'] })
  assert.equal(sinkOnly.findings[0].stage, 'sink')
  assert.match(sinkOnly.findings[0].check, /watermark/i)
})

test('an internal gap requires explicit coverage, even if the sink is present', () => {
  const rows = full.filter((r) => r.stage !== 'cdc')
  const complete = run(rows, { ...pathOptions, asOf: 220 })
  assert.equal(complete.status, 'issue')
  assert.equal(complete.findings[0].stage, 'cdc')
  const partial = run(rows, { ...pathOptions, complete: ['sink'] })
  assert.equal(partial.status, 'unknown')
  assert.deepEqual(codes(partial), ['coverage_gap'])
  const selected = path.filter((s) => s !== 'cdc')
  const skipped = run(rows, { ...pathOptions, stages: selected, complete: selected })
  assert.equal(skipped.status, 'ok')
})

test('an orphan row gets no fabricated source age or latency', () => {
  const rows = [item('sink', 500)]
  const orphan = run(rows)
  assert.equal(orphan.status, 'issue')
  assert.equal(orphan.ageMs, null)
  assert.equal(orphan.latencyMs, null)
  assert.equal(orphan.findings[0].stage, 'source')
  assert.equal(run(rows, { ...short, complete: ['sink'] }).status, 'unknown')
})

test('a late first observed effect needs sink coverage for a target violation', () => {
  const rows = [item('source', 500), item('sink', 601)]
  const delayed = run(rows)
  assert.equal(delayed.status, 'issue')
  assert.equal(delayed.latencyMs, 101)
  assert.deepEqual(codes(delayed), ['late_sink'])
  const partial = run(rows, { ...short, complete: [] })
  assert.equal(partial.status, 'unknown')
  assert.deepEqual(codes(partial), ['latency_uncertain'])
  rows.push(item('sink', 600))
  assert.equal(run(rows).status, 'ok')
  assert.equal(run(rows).latencyMs, 100)
})

test('clock skew does not produce negative latency or a target violation', () => {
  const reversed = run([item('source', 600), item('sink', 500)])
  assert.equal(reversed.latencyMs, null)
  assert.deepEqual(codes(reversed), ['time_reversal'])
  const interior = run([...full.slice(0, 5), item('sink', 800), item('consumer', 190)], pathOptions)
  assert.equal(interior.status, 'unknown')
  assert.ok(codes(interior).includes('time_reversal'))
  assert.ok(!codes(interior).includes('late_sink'))
})

test('redeliveries and repeated observations of one committed effect are informational', () => {
  const rows = [
    ...full.slice(0, 4),
    item('consumer', 205),
    item('consumer', 207),
    item('sink', 208, { effectId: 'write-a' }),
    item('sink', 210, { effectId: 'write-a' }),
  ]
  const repeat = run(rows, pathOptions)
  assert.equal(repeat.status, 'ok')
  assert.deepEqual(codes(repeat), ['repeated_observation', 'repeated_observation'])
  rows.push(item('sink', 240, { effectId: 'write-b' }))
  const duplicated = run(rows, pathOptions)
  assert.equal(duplicated.status, 'issue')
  assert.equal(duplicated.findings[0].code, 'duplicate_effect')
  assert.equal(duplicated.findings[0].stage, 'sink')
  assert.equal(duplicated.latencyMs, 8)
  assert.equal(
    run([item('source', 800, { effectId: 'transaction' }), item('sink', 801, { effectId: 'projection' })])
      .status,
    'ok',
  )
})

test('source comparisons include version zero and every occurrence, while omitted attributes are optional', () => {
  const s = item('source', 500, { key: 'a', version: 0, digest: 'canonical' })
  assert.equal(run([s, item('sink', 510)]).status, 'ok')
  assert.equal(run([s, item('sink', 511, { version: 0 })]).status, 'ok')
  const changed = run([
    s,
    item('sink', 501, { version: 0 }),
    item('sink', 502, { key: 'b', version: 1, digest: 'changed' }),
  ])
  assert.equal(changed.status, 'issue')
  assert.deepEqual(codes(changed), ['digest_drift', 'key_drift', 'version_drift', 'repeated_observation'])
})

test('source disagreement blocks arbitrary comparisons and lower-confidence observations remain separate', () => {
  const conflict = run([
    item('source', 500, { version: 5 }),
    item('source', 500, { version: 9 }),
    item('sink', 510, { version: 5 }),
  ])
  assert.equal(conflict.status, 'issue')
  assert.deepEqual(codes(conflict), ['source_conflict', 'repeated_observation'])
  const unknown = run([item('source', 500), item('sink', 510, { key: 'a' }), item('sink', 520, { key: 'b' })])
  assert.equal(unknown.status, 'unknown')
  assert.ok(codes(unknown).includes('observation_conflict'))
})

test('first sink observations detect a lower version arriving late without treating a redelivery as a new change', () => {
  const a = sources('one', 1, 500)
  const b = sources('two', 3, 501)
  const older = item('sink', 550, { eventId: 'one' })
  const newer = item('sink', 540, { eventId: 'two' })
  const rows = [a, b, newer, older]
  const report = reconcile(rows, short)
  assert.deepEqual(codes(report.flows[0]), ['version_regression'])
  assert.equal(report.flows[0].findings[0].stage, 'sink')
  assert.equal(report.flows[1].status, 'ok')
  // Earlier occurrence, equal times, distinct entities, unknown version and an ordinary version gap.
  for (const normal of [
    [...rows, { ...older, time: 520 }],
    [a, b, { ...older, time: newer.time }, newer],
    [a, { ...b, key: 'different' }, older, newer],
    [a, { ...b, version: undefined }, older, newer],
    [a, b, { ...older, time: 530 }, newer],
  ])
    assert.ok(reconcile(normal, short).flows.every((flow) => flow.status === 'ok'))
})

test('Kafka uses exact offsets within one topic partition, ignoring gaps and repeated deliveries', () => {
  const both = ['source', 'kafka', 'sink']
  const options = { ...short, stages: both, complete: both }
  const other = sources('two', 9, 402)
  const records = [
    sources('one', 1, 400),
    other,
    item('sink', 440, { eventId: 'one' }),
    item('sink', 450, { eventId: 'two' }),
  ]
  const first = item('kafka', 411, {
    eventId: 'one',
    topic: 'changes',
    partition: 0,
    offset: '9007199254740993',
  })
  const second = { ...first, eventId: 'two', time: 412, offset: '9007199254740992' }
  const analyze = (...kafka) => reconcile([...records, ...kafka], options).flows
  const reversed = analyze(first, second)
  assert.deepEqual(codes(reversed[0]), ['version_regression'])
  assert.equal(reversed[0].findings[0].stage, 'kafka')
  for (const patch of [
    { partition: 1 },
    { topic: 'other' },
    { offset: undefined },
    { partition: undefined },
    { topic: undefined },
    { offset: '9223372036854775807' },
  ]) {
    assert.ok(analyze(first, { ...second, ...patch }).every((flow) => flow.status === 'ok'))
  }
  assert.ok(analyze(first, second, { ...first, offset: '7' }).every((flow) => flow.status === 'ok'))
  const collision = analyze(first, { ...second, offset: first.offset })
  for (const flow of collision) assert.deepEqual(codes(flow), ['offset_collision'])
})

test('untrusted identifiers do not escape into findings or exception messages', () => {
  const canary = 'private-id-449'
  const bad = item('source', 0, { key: canary, effectId: canary, traceId: canary, eventId: canary })
  const flow = run([bad, { ...bad, key: 'other', time: 200, stage: 'sink' }])
  assert.ok(!JSON.stringify(flow.findings).includes(canary))
  for (const f of flow.findings) {
    assert.ok(['info', 'warning', 'error'].includes(f.severity))
    for (const field of ['code', 'title', 'detail', 'check', 'stage']) assert.ok(f[field].length)
  }
  assert.throws(
    () => run([{ ...bad, stage: canary }]),
    (error) => !error.message.includes(canary),
  )
  const hostile = ['__proto__', 'constructor', 'a|b', 'toString']
  const flows = reconcile(
    hostile.map((eventId) => ({ ...bad, eventId })),
    short,
  ).flows
  assert.deepEqual(
    flows.map((f) => f.eventId),
    hostile.sort(),
  )
})

test('rejects invalid paths, coverage claims, timestamps and noncanonical field types', () => {
  for (const options of [
    null,
    {},
    { ...short, sloMs: NaN },
    { ...short, asOf: -1 },
    { ...short, stages: [] },
    { ...short, stages: ['sink'] },
    { ...short, stages: ['source', 'sink', 'sink'] },
    { ...short, stages: ['source', 'consumer', 'cdc', 'sink'] },
    { ...short, stages: ['source', 'log', 'sink'] },
    { ...short, complete: ['outbox'] },
    { ...short, complete: ['sink', 'sink'] },
    { ...short, complete: 'source' },
  ]) {
    assert.throws(() => reconcile([], options), TypeError)
  }
  const valid = item('source', 1)
  for (const patch of [
    { eventId: '' },
    { eventId: 4 },
    { eventId: ' ' },
    { stage: 'outbox' },
    { eventId: 'x'.repeat(257) },
    { key: '\u202eabc' },
    { digest: 'x\ny' },
    { service: null },
    { effectId: 1 },
    { traceId: 'x'.repeat(257) },
    { topic: ' ' },
    { version: -1 },
    { version: 1.5 },
    { version: Number.MAX_SAFE_INTEGER + 1 },
    { partition: -1 },
    { partition: 2147483648 },
    { offset: 120 },
    { offset: '1.2' },
    { offset: '9223372036854775808' },
    { time: 1001 },
    { time: -1 },
    { time: 1.1 },
    { time: Infinity },
  ]) {
    assert.throws(() => run([{ ...valid, ...patch }]), TypeError)
  }
  for (const rows of [null, 'bad', {}, [null], Array(1)]) assert.throws(() => run(rows), TypeError)
})

test('large, shuffled snapshots produce the same deterministic results without mutating source rows', () => {
  const input = []
  for (let i = 0; i < 5000; i++) {
    input.push(sources('entry-' + i, i, 0), item('sink', 1, { eventId: 'entry-' + i }))
  }
  const forward = reconcile(input, short).flows
  const backward = reconcile([...input].reverse(), short).flows
  assert.equal(forward.length, 5000)
  assert.ok(forward.every((f) => f.status === 'ok'))
  assert.deepEqual(forward, backward)
})

test('the SQLite order exports reconcile through the same CSV and JSONL adapters as the CLI', () => {
  const folder = new URL('../examples/orders/', import.meta.url)
  const read = (name) => readFileSync(new URL(name, folder), 'utf8')
  const manifest = JSON.parse(read('manifest.json'))
  const rows = manifest.files.flatMap((file) => normalize(decode(read(file.path)).rows, file))
  assert.equal(rows.length, 56)
  const options = { ...manifest, asOf: timeMs(manifest.asOf) }
  const { flows } = reconcile(rows, options)
  assert.deepEqual(
    flows.map((f) => [f.eventId, f.status, f.latencyMs, ...codes(f)]),
    [
      ['evt-100', 'ok', 500],
      ['evt-101', 'issue', null, 'missing_stage'],
      ['evt-102', 'ok', 500, 'repeated_observation'],
      ['evt-103', 'issue', 500, 'duplicate_effect', 'repeated_observation'],
      ['evt-104', 'issue', 500, 'digest_drift', 'version_drift'],
      ['evt-105', 'issue', 35000, 'late_sink'],
      ['evt-106', 'unknown', 500, 'coverage_gap'],
      ['evt-107', 'issue', 4000, 'version_regression'],
      ['evt-108', 'ok', 500],
      ['evt-109', 'pending', null, 'pending'],
    ],
  )
  assert.equal(flows[0].rows[0].key, 'north,100')
  assert.equal(flows[0].rows.find((r) => r.stage === 'kafka').offset, '9007199254740993')
  assert.equal(flows[1].findings[0].stage, 'outbox')
  assert.equal(flows[6].findings[0].stage, 'cdc')
  assert.equal(flows[9].ageMs, 5000)
})
