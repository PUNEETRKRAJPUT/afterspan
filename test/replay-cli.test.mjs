import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { limits } from '../site/core/evidence.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const cli = join(root, 'cli.mjs')
function run(status, ...args) {
  const result = spawnSync(process.execPath, [cli, 'replay', ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 15000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, status, result.stderr)
  if (status === 1) {
    assert.equal(result.stdout, '')
    assert.ok(result.stderr.trim())
    assert.doesNotMatch(result.stderr, /private-|secret-|node:internal|afterspan-replay-/)
  } else assert.equal(result.stderr, '')
  return result.stdout
}

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'afterspan-replay-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return (name, data) => {
    const file = join(dir, 'private-' + name)
    writeFileSync(file, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data))
    return file
  }
}

const stages = ['source', 'consumer', 'sink']
const options = { scope: 'private-scope', stages, complete: stages, asOf: 1700000001000, sloMs: 100 }
const source = {
  stage: 'source',
  eventId: ' secret-done ',
  key: 'private-order',
  service: 'private-store',
  time: options.asOf - 500,
  digest: 'private-hash',
}
const attempt = { ...source, stage: 'consumer', time: source.time + 5 }
const sink = { ...source, stage: 'sink', time: source.time + 10, effectId: 'secret-committed' }
const missing = { ...source, eventId: 'secret-missing', key: 'private-second' }
const before = { options, rows: [source, attempt, { ...attempt, time: attempt.time + 1 }, sink, missing] }
const after = {
  options: { ...options, asOf: options.asOf + 500 },
  rows: [
    ...before.rows,
    { ...missing, stage: 'sink', time: options.asOf + 20, effectId: 'secret-recovered' },
  ],
}

test('reports follow the ID file, redact private data and distinguish attempts from receipts', (t) => {
  const write = scratch(t)
  const ids = write('ids', missing.eventId + '\r\n' + source.eventId + '\r\n')
  const args = [write('before.json', before), '--ids', ids]
  const notes = run(0, ...args)
  assert.match(notes, /case-1 · missing[\s\S]*case-2 · committed/)
  assert.match(notes, /2 consumer observations/)
  assert.match(notes, /never authorizes a replay/)
  const raw = run(2, ...args, '--strict', '--json')
  assert.equal(raw, run(0, '--json', ...args))
  assert.doesNotMatch(raw + notes, /private-|secret-|1700000|afterspan-replay-/)
  const data = JSON.parse(raw)
  assert.equal(data.total, 2)
  assert.equal(data.blocked, true)
  assert.equal(data.totals.missing, 1)
  assert.deepEqual(
    data.items.map((item) => item.ref),
    ['case-1', 'case-2'],
  )
  assert.equal(data.items[1].before.receiptCount, 1)
  assert.equal(data.items[1].before.attempts, 2)
  assert.equal('eventId' in data.items[1], false)
  assert.equal('receipts' in data.items[1].before, false)
  assert.equal('after' in data.items[1], false)
})

test('a second snapshot can close review, and private JSON opts into only event and receipt IDs', (t) => {
  const write = scratch(t)
  const ids = write('ids', missing.eventId + '\n' + source.eventId)
  const args = ['--strict', '--ids', ids, write('before.json', before), '--after', write('after.json', after)]
  const redacted = run(0, ...args, '--json')
  const notes = run(0, ...args)
  assert.match(notes, /case-1 · recovered/)
  assert.doesNotMatch(redacted + notes, /secret-|private-|1700000/)
  const raw = run(0, ...args, '--include-ids', '--json')
  assert.doesNotMatch(raw, /private-|1700000/)
  const { blocked, items, totals } = JSON.parse(raw)
  assert.equal(blocked, false)
  assert.equal(totals.recovered, 1)
  assert.equal(totals.committed, 1)
  assert.deepEqual(
    items.map((item) => item.eventId),
    [missing.eventId, source.eventId],
  )
  assert.deepEqual(items[0].before.receipts, [])
  assert.deepEqual(items[0].after.receipts, ['secret-recovered'])
  assert.deepEqual(items[1].before.receipts, ['secret-committed'])
})

test('replay supports mapped manifests in both positions and reviews only requested IDs', (t) => {
  const write = scratch(t)
  const config = (name, bundle) => {
    write(
      name + '.json',
      bundle.rows.map(({ eventId, ...row }) => ({ ...row, custom_id: eventId })),
    )
    return write(name + '.manifest', {
      ...bundle.options,
      files: [{ path: 'private-' + name + '.json', fields: { eventId: 'custom_id' } }],
    })
  }
  const ids = write('ids', missing.eventId)
  const args = ['--config', config('first', before), '--ids', ids, '--strict', '--json']
  const baseline = JSON.parse(run(2, ...args))
  assert.equal(baseline.total, 1)
  assert.equal(baseline.totals.missing, 1)
  const compared = JSON.parse(run(0, ...args, '--after-config', config('second', after)))
  assert.equal(compared.total, 1)
  assert.equal(compared.totals.recovered, 1)
})

test('downloadable examples match the built-in demo for both reports', () => {
  assert.match(run(0, '--help'), /--ids/)
  for (const compare of [false, true]) {
    const args = ['--demo']
    const files = ['site/docs/replay-before.json', '--ids', 'site/docs/retry-ids.txt']
    if (compare) {
      args.push('--after-demo')
      files.push('--after', 'site/docs/replay-after.json')
    }
    const output = run(0, ...args, '--json')
    const notes = run(0, ...args)
    assert.equal(output, run(2, ...files, '--strict', '--json'))
    assert.equal(notes, run(2, ...files, '--strict'))
    assert.doesNotMatch(output + notes, /evt_|receipt_\d|ord_|warehouse/)
    const data = JSON.parse(output)
    assert.equal(data.total, 5)
    assert.equal(data.totals.committed, compare ? 2 : 3)
    assert.equal(data.totals.conflict, 1)
    assert.equal(data.totals.recovered, compare ? 1 : 0)
    assert.equal(data.totals.regressed, compare ? 1 : 0)
    assert.equal(data.totals.missing, compare ? 0 : 1)
    assert.equal('after' in data.items[0], compare)
  }
})

test('rejects ambiguous or invalid flags without echoing argument values', () => {
  for (const args of [
    [],
    ['--after-demo'],
    ['--demo', '--include-ids'],
    ['--demo', '--strict', '--strict'],
    ['--demo', '--ids', 'private-path'],
    ['--demo', '--after', 'private-path'],
    ['--demo', '--secret-flag'],
    ['private-file'],
    ['--ids', 'private-file'],
    ['private-file', '--ids', '--json'],
    ['private-file', '--config', 'private-file', '--ids', 'private-ids'],
    ['private-file', '--ids', 'private-ids', '--after', 'private-after', '--after-config', 'private-config'],
  ])
    run(1, ...args)
})

test('invalid, blank, duplicate, oversized and non-UTF-8 IDs and invalid snapshots fail privately', (t) => {
  const write = scratch(t)
  const file = write('before.json', before)
  for (const invalid of [
    '',
    'secret-id\n\nsecret-other',
    'secret-id\nsecret-id',
    'secret-\u202e',
    Buffer.from([0xff]),
    ' '.repeat(limits.bytes + 1),
    'secret-id\n'.repeat(limits.rows + 1),
  ])
    run(1, file, '--ids', write('ids', invalid))
  const ids = write('ids', source.eventId)
  run(1, file, '--ids', 'private-missing')
  run(1, file, '--ids', ids, '--after', file)
  const other = { ...after, options: { ...after.options, scope: 'secret-other' } }
  run(1, file, '--ids', ids, '--after', write('after', other))
  run(1, write('bad', '{"secret-truncated":'), '--ids', ids)
})
