import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFiles, simulate } from '../site/core/records.mjs'
import { metrics, signals, report, markdown } from '../site/core/analysis.mjs'
import drills from '../site/drills.mjs'

const root = new URL('../', import.meta.url)
function run(...args) {
  const result = spawnSync(process.execPath, ['cli.mjs', ...args], { cwd: root, encoding: 'utf8' })
  assert.ifError(result.error)
  return result
}
function fixtureDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'afterspan-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('metrics use the first deployment as a boundary, excluding it from both error shares', () => {
  const rows = ['info', 'error', 'warn', 'deploy', 'error', 'error', 'info', 'recovery']
    .map((level, i) => ({ level, time: 100 + i * 150, service: i % 2 ? 'store' : 'worker' }))
  assert.deepEqual(metrics(rows), {
    events: 8, services: 2, errors: 3, durationMs: 1050, beforeAndAfter: [33.3, 50]
  })
  for (const window of [rows.slice(0, 1), rows.slice(0, 3), rows.slice(0, 4), rows.slice(3)]) {
    assert.deepEqual(metrics(window).beforeAndAfter, [])
  }
})

test('signals point back to the original event and follow evidence order, independent of drill order', () => {
  const rows = readFiles([JSON.stringify([
    { time: 7, message: '184 concurrent fills for key sample' },
    { time: 1, message: 'SLOWLOG KEYS prefix-* took 420 ms' },
    { time: 9, message: 'SLOWLOG KEYS other-* took 370 ms' }
  ])])
  const hits = signals(rows, drills)
  assert.deepEqual(hits.map(h => [h.id, h.index]), [['slow-read', 0], ['cold-start', 1]])
  assert.deepEqual(signals(rows, drills.slice().reverse()), hits)
})

test('redacted JSON and Markdown retain relative timing and stable aliases across input files', t => {
  const dir = fixtureDir(t)
  const files = [join(dir, 'sensitive-first.jsonl'), join(dir, 'sensitive-second.json')]
  const data = [
    { time: 1798000000123, service: 'private-route', trace: 'order-sensitive-27', level: 'warn',
      message: '184 concurrent fills for key secret-item', durationMs: 75 },
    { time: 1798000000163, service: 'private-route', message: 'secret-item found' },
    { time: 1798000000100, service: 'private-worker', trace: 'order-sensitive-27', message: 'token-private' },
    { time: 1798000000200, service: 'private-worker', trace: 'order-sensitive-28', message: 'token-private' }
  ]
  const sources = [data.slice(0, 2).map(d => JSON.stringify(d)).join('\n'), JSON.stringify(data.slice(2))]
  files.forEach((file, i) => writeFileSync(file, sources[i]))
  const expected = report(readFiles(sources), drills)
  assert.deepEqual(expected.timeline, [
    { event: 1, offsetMs: 0, level: 'info', service: 'svc-1', trace: 'trace-1', durationMs: null },
    { event: 2, offsetMs: 23, level: 'warn', service: 'svc-2', trace: 'trace-1', durationMs: 75 },
    { event: 3, offsetMs: 63, level: 'info', service: 'svc-2', trace: null, durationMs: null },
    { event: 4, offsetMs: 100, level: 'info', service: 'svc-1', trace: 'trace-2', durationMs: null }
  ])
  assert.equal(expected.signals[0].index, 1)
  for (const args of [['--json', ...files], files]) {
    const result = run(...args)
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stderr, '')
    assert.doesNotMatch(result.stdout, /1798000000|private-|token-private|sensitive-|secret-item|184 concurrent/)
    if (args[0] === '--json') assert.deepEqual(JSON.parse(result.stdout), expected)
    else {
      assert.equal(result.stdout.trim(), markdown(expected).trim())
      assert.match(result.stdout, /Event 2/)
      assert.match(result.stdout, /svc-2/)
    }
  }
})

test('CLI lists the published catalog and reproduces the browser report for a demo', () => {
  const list = run('--list')
  assert.equal(list.status, 0, list.stderr)
  assert.deepEqual(list.stdout.trim().split(/\r?\n/).map(s => s.split(/\s+/)[0]), drills.map(d => d.id))
  const last = drills.at(-1)
  const demo = run('--demo', last.id, '--json')
  assert.equal(demo.status, 0, demo.stderr)
  assert.deepEqual(JSON.parse(demo.stdout), report(simulate(last), drills))
})

test('CLI rejects invalid files, directories and missing drills without partial reports', t => {
  const dir = fixtureDir(t)
  const invalid = join(dir, 'broken.jsonl')
  writeFileSync(invalid, '{"time":12,"message":"ok"}\ninvalid-row-private')
  for (const args of [['--json', 'site/checkout.jsonl', invalid], [dir], [join(dir, 'invalid-row-private')], ['--demo', 'invalid-row-private']]) {
    const result = run(...args)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.ok(result.stderr.trim())
    assert.doesNotMatch(result.stderr, /invalid-row-private/)
  }
})
