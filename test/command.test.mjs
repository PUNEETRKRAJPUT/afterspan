import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { limits } from '../site/core/evidence.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const cli = join(root, 'cli.mjs')
const asOf = 1700000099881
const stages = ['source', 'sink']
const policy = { stages, asOf, complete: stages, sloMs: 100 }
const source = {
  stage: 'source',
  eventId: 'secret-event',
  key: 'private-key',
  traceId: 'private-trace',
  service: 'private-service',
  time: asOf - 9000,
  digest: 'private-digest',
  payload: 'private-payload',
}
const sink = { ...source, stage: 'sink', time: source.time + 1, effectId: 'private-effect' }
const execute = (...args) => {
  const result = spawnSync(process.execPath, [cli, 'reconcile', ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 15000,
  })
  assert.ifError(result.error)
  assert.equal(result.signal, null)
  return result
}
const rejected = (...args) => {
  const result = execute(...args)
  assert.equal(result.status, 1, result.stdout + result.stderr)
  assert.equal(result.stdout, '')
  assert.ok(result.stderr.trim())
  assert.doesNotMatch(result.stderr, /private-|secret-|afterspan-test-|stack trace|node:internal/i)
}
function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'afterspan-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
function write(dir, name, data) {
  const file = join(dir, name)
  writeFileSync(file, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data))
  return file
}

test('the order incident manifest runs without Python and returns its expected totals and stable aliases', () => {
  const path = join(root, 'examples/orders/manifest.json')
  const plain = execute('--config', path)
  assert.equal(plain.status, 0, plain.stderr)
  assert.match(plain.stdout, /10 events/)
  assert.match(plain.stdout, /duplicate_effect/)
  assert.doesNotMatch(plain.stdout, /evt-10|entry-\d|order-10|2026-06-03|9007199254740993/)
  const run = execute('--json', '--config', path, '--fail-on', 'issue')
  assert.equal(run.status, 2)
  assert.equal(run.stderr, '')
  const report = JSON.parse(run.stdout)
  assert.equal(report.total, 10)
  assert.equal(report.policy, 'delivery')
  assert.deepEqual(report.totals, { issue: 5, ok: 3, unknown: 1, pending: 1 })
  assert.equal(report.review[0].ref, 'case-1')
  assert.equal(report.review[0].findings[0].stage, 'outbox')
  assert.equal(report.review[0].findings[0].code, 'missing_stage')
  assert.equal(run.stdout, execute('--config', path, '--json').stdout)
})

test('default CLI output omits absolute times, IDs and raw input even on drift and command failures', (t) => {
  const dir = scratch(t)
  const file = write(dir, 'private-file.json', {
    options: policy,
    rows: [source, { ...sink, key: 'private-value', digest: 'private-other' }],
  })
  for (const flags of [[], ['--json']]) {
    const result = execute(file, ...flags)
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /key_drift/)
    assert.doesNotMatch(result.stdout, /private-|secret-|1700000|1699999|afterspan-test-/)
    assert.equal(result.stderr, '')
  }
  const requested = execute(file, '--include-ids', '--json')
  assert.equal(requested.status, 0)
  assert.doesNotMatch(requested.stdout, /private-|1699999|afterspan-test-/)
  const report = JSON.parse(requested.stdout)
  assert.equal(report.asOf, asOf)
  assert.equal(report.review[0].eventId, source.eventId)
  rejected(file, '--include-ids')
  rejected(write(dir, 'bad.json', { options: policy, rows: [{ ...source, stage: 'private-unknown' }] }))
  rejected(write(dir, 'bad-id.json', { options: policy, rows: [{ ...source, eventId: 'secret-\u202e' }] }))
  rejected(write(dir, 'secret-truncated.json', '{"private-value":"unfinished'))
  rejected(join(dir, 'private-missing.json'))
})

test('the uncertainty gate distinguishes pending, partial history and actionable findings', (t) => {
  const dir = scratch(t)
  for (const [name, options, rows, expected, code] of [
    ['ok', policy, [source, sink], 'ok', 0],
    ['partial-ok', { ...policy, complete: [] }, [source, sink], 'ok', 2],
    ['unknown', { ...policy, complete: [] }, [source], 'unknown', 2],
    ['pending', policy, [{ ...source, time: asOf - 1 }], 'pending', 2],
    ['absent', policy, [source], 'issue', 2],
  ]) {
    const file = write(dir, name + '.json', { options, rows })
    const issues = execute(file, '--json', '--fail-on', 'issue')
    assert.equal(issues.status, expected === 'issue' ? 2 : 0, issues.stderr)
    assert.equal(JSON.parse(issues.stdout).totals[expected], 1)
    const uncertain = execute('--fail-on', 'uncertain', file, '--json')
    assert.equal(uncertain.status, code, uncertain.stderr)
    assert.equal(uncertain.stdout, issues.stdout)
  }
})

test('manifest inputs stay inside their directory, including through symlinks', (t) => {
  const dir = scratch(t)
  const parent = join(dir, 'manifest')
  mkdirSync(parent)
  const external = write(dir, 'private-data.csv', 'time,event_id\n1,id')
  const config = (path) => write(parent, 'config.json', { ...policy, files: [{ stage: 'source', path }] })
  rejected('--config', config(external))
  rejected('--config', config('../private-data.csv'))
  rejected('--config', config('.'))
  rejected('--config', config('private-missing.csv'))
  if (process.platform !== 'win32') {
    symlinkSync(external, join(parent, 'input.csv'))
    rejected('--config', config('input.csv'))
  }
  write(parent, 'input.json', { options: policy, rows: [source] })
  rejected('--config', config('input.json'))
})

test('the CLI refuses invalid UTF-8, malformed manifests, oversized inputs and incomplete reads', (t) => {
  const dir = scratch(t)
  rejected(write(dir, 'bad-utf8.json', Buffer.from([0x7b, 0xff, 0x7d])))
  rejected(write(dir, 'huge.json', ' '.repeat(limits.bytes + 1)))
  rejected(write(dir, 'no-options.json', [source]))
  rejected(write(dir, 'empty.json', { options: policy, rows: [] }))
  rejected('--config', write(dir, 'bad-config.json', '{"private-truncated":'))
  rejected('--config', write(dir, 'files.json', { ...policy, files: Array(limits.files + 1).fill({}) }))
  write(dir, 'first.csv', 'time,event_id\n1,private-event')
  write(dir, 'second.csv', 'time,event_id\n1,"private-invalid')
  rejected(
    '--config',
    write(dir, 'half.json', {
      ...policy,
      files: [
        { stage: 'source', path: 'first.csv' },
        { stage: 'sink', path: 'second.csv' },
      ],
    }),
  )
})

test('invalid arguments produce usage errors, and both built-in cases support JSON', () => {
  assert.match(execute('--help').stdout, /reconcile/)
  for (const args of [
    ['--demo', 'bad'],
    ['--config'],
    ['--unknown'],
    ['--fail-on'],
    ['--demo', 'refunds', '--fail-on', 'never'],
    ['--demo', 'orders', 'extra'],
  ])
    rejected(...args)
  for (const [id, policy] of [
    ['orders', 'delivery'],
    ['refunds', 'approval'],
  ]) {
    const result = execute('--demo', id, '--json')
    assert.equal(result.status, 0, result.stderr)
    const info = JSON.parse(result.stdout)
    assert.equal(info.policy, policy)
    assert.ok(info.totals.issue > 0)
    assert.doesNotMatch(result.stdout, /evt_|grant_|req_|ord_|acct_|support-agent|receipt_/)
  }
})

test('security review separates summary from detail, and strict mode reports incomplete coverage', () => {
  const security = (...args) =>
    spawnSync(process.execPath, [cli, 'security', ...args], { cwd: root, encoding: 'utf8', timeout: 15000 })
  const demo = 'site/security/sample.json'
  const summary = security(demo, '--baseline', 'site/security/baseline.json')
  assert.equal(summary.status, 0, summary.stderr)
  assert.doesNotMatch(summary.stdout, /order-api|azure-live|Checkout|GHSA-|APP-014|Example result/)
  const data = JSON.parse(summary.stdout)
  assert.equal(data.coveragePercent, 67)
  assert.deepEqual(data.comparison, { comparable: 6, increases: 1, decreases: 1, inconclusive: 3 })
  const details = security(demo, '--strict', '--details')
  assert.equal(details.status, 2, details.stderr)
  assert.equal(JSON.parse(details.stdout).assets.length, 9)
  assert.doesNotMatch(details.stdout, /Example result|sample-13/)
  assert.equal(security(demo, '--baseline', demo).status, 1)
})

test('security review can read an existing export beside the manifest without echoing message bodies', (t) => {
  const dir = scratch(t)
  const security = (...args) =>
    spawnSync(process.execPath, [cli, 'security', ...args], { cwd: root, encoding: 'utf8', timeout: 15000 })
  const report = {
    format: 'normalized',
    capturedAt: 1000,
    complete: true,
    assets: ['alias'],
    path: 'report.json',
  }
  const snapshot = {
    asOf: 1000,
    maxAgeMs: 1,
    scopes: [{ scope: 'Orders', layer: 'Data', assets: ['alias'], reports: [report] }],
  }
  const file = write(dir, 'review.json', snapshot)
  write(dir, report.path, [
    { asset: 'alias', rule: 'DB-1', status: 'open', severity: 'low', message: 'private-body' },
  ])
  const result = security(file, '--details', '--strict')
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(result.stdout).totals.low, 1)
  assert.doesNotMatch(result.stdout, /private-body/)
  report.data = []
  const bad = security(write(dir, 'review.json', snapshot))
  assert.equal(bad.status, 1)
  assert.equal(bad.stdout, '')
  assert.doesNotMatch(bad.stderr, /private-body|afterspan-test-/)
})
