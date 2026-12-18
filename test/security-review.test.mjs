import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { review, summary } from '../site/core/review.mjs'
import { sample, baseline } from '../site/security/sample.mjs'

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url))
const finding = (severity, status = 'open') => ({ asset: 'store', severity, status, rule: 'DB-1' })
const snapshot = (asOf, data = [], extra = {}) => ({
  asOf,
  maxAgeMs: 100,
  scopes: [
    {
      scope: 'Orders',
      layer: 'Data',
      assets: ['store'],
      reports: [{ assets: ['store'], capturedAt: asOf, format: 'normalized', complete: true, data, ...extra }],
    },
  ],
})

function scratch(t) {
  const root = mkdtempSync(join(tmpdir(), 'review-private-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}
function write(dir, name, data) {
  const file = join(dir, name)
  writeFileSync(file, JSON.stringify(data))
  return file
}
function strict(expected, ...args) {
  const result = spawnSync(process.execPath, [cli, 'security', '--strict', ...args], {
    encoding: 'utf8',
    timeout: 15000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, expected, result.stderr || result.stdout)
  assert.doesNotMatch(result.stdout + result.stderr, /review-private-|private-body|private-input|node:internal/)
  if (expected === 1) {
    assert.equal(result.stdout, '')
    assert.ok(result.stderr.trim())
    return
  }
  assert.equal(result.stderr, '')
  return JSON.parse(result.stdout)
}

test('browser examples match the downloadable snapshots and show only comparable changes', () => {
  for (const [file, data] of [
    ['sample', sample],
    ['baseline', baseline],
  ]) {
    const url = new URL('../site/security/' + file + '.json', import.meta.url)
    assert.deepEqual(data, JSON.parse(readFileSync(url, 'utf8')))
  }
  const report = review(sample, baseline)
  assert.deepEqual(Object.fromEntries(report.assets.map((a) => [a.asset, a.change])), {
    'order-api': 1,
    'web-cart': -1,
    'invoice-worker': 0,
    'aws-live': 0,
    'azure-live': null,
    'gcp-dev': null,
    warehouse: 0,
    archive: 0,
    'events-db': null,
  })
  const single = review(sample)
  assert.deepEqual(summary(single), { totals: single.totals, coveragePercent: 67 })
  assert.ok(single.assets.every((a) => !('change' in a) && !('baseline' in a)))
})

test('moving the same alias to another scope or layer leaves both positions inconclusive', () => {
  for (const move of [{ scope: 'Returns' }, { layer: 'Storage' }]) {
    const current = snapshot(200)
    Object.assign(current.scopes[0], move)
    const result = review(current, snapshot(100, [finding('high')]))
    assert.equal(result.totals.expected, 1)
    assert.deepEqual(
      result.assets.map((a) => [a.coverage, a.baseline, a.open, a.change]),
      [
        ['covered', 'absent', 0, null],
        ['removed', 'covered', null, null],
      ],
    )
    assert.deepEqual(summary(result).comparison, { comparable: 0, increases: 0, decreases: 0, inconclusive: 2 })
  }
})

test('baseline cutoffs use absolute time even when the timezone or encoding differs', () => {
  const current = snapshot('2026-08-14T09:00:00Z')
  for (const asOf of ['2026-08-14T14:30:00+05:30', Date.parse(current.asOf) + 1]) {
    assert.throws(() => review(current, snapshot(asOf)), /older/)
  }
  const prior = snapshot('2026-08-14T14:29:59+05:30')
  assert.equal(review(current, prior).assets[0].change, 0)
})

test('a newer cutoff cannot turn a reversed capture or changed format into a decrease', () => {
  const prior = snapshot(150, [finding('high')], { capturedAt: 125 })
  const older = snapshot(200, [], { capturedAt: 124 })
  const switched = snapshot(200, [], { format: 'dependabot' })
  for (const current of [older, switched]) {
    const result = review(current, prior)
    assert.equal(result.totals.covered, 1)
    assert.equal(result.assets[0].change, null)
    assert.equal(summary(result).comparison.inconclusive, 1)
  }
  const same = snapshot(200, [finding('high')], { capturedAt: 125 })
  assert.equal(review(same, prior).assets[0].change, 0)
  assert.equal(review(snapshot(200), prior).assets[0].change, -1)
})

test('strict mode checks exact coverage and individual statuses even when the percentage rounds up', (t) => {
  const dir = scratch(t)
  const check = (expected, data) => strict(expected, write(dir, 'current.json', data))
  const almost = snapshot(200)
  const scope = almost.scopes[0]
  scope.assets = Array.from({ length: 200 }, (_, i) => 'asset-' + i)
  scope.reports[0].assets = scope.assets.slice(1)
  assert.equal(check(2, almost).totals.missing, 1)
  for (const data of [
    snapshot(200, [], { capturedAt: 99 }),
    snapshot(200, [], { complete: false }),
    snapshot(200, [finding('low', 'unknown')]),
    ...['critical', 'high', 'unrated'].map((severity) => snapshot(200, [finding(severity)])),
  ])
    check(2, data)
  check(0, snapshot(200, [finding('medium'), finding('critical', 'closed')]))
  check(1, { ...snapshot(200), scopes: [] })
})

test('an inconclusive baseline alone blocks an otherwise clean strict run', (t) => {
  const dir = scratch(t)
  const current = write(dir, 'current.json', snapshot(200))
  for (const prior of [
    snapshot(100, [finding('low', 'unknown')]),
    snapshot(100, [], { complete: false }),
    { ...snapshot(100), scopes: [{ scope: 'Orders', layer: 'Data', assets: ['store'] }] },
  ]) {
    const result = strict(2, current, '--baseline', write(dir, 'prior.json', prior))
    assert.equal(result.totals.covered, 1)
    assert.equal(result.comparison.inconclusive, 1)
  }
})

test('each manifest resolves its own relative export and rejects files outside its directory', (t) => {
  const dir = scratch(t)
  const current = join(dir, 'current')
  const prior = join(dir, 'prior')
  const path = 'private-input.json'
  mkdirSync(current)
  mkdirSync(prior)
  write(current, path, [])
  const external = write(prior, path, [{ ...finding('high'), message: 'private-body' }])
  const manifest = (dir, asOf, path) => write(dir, 'index.json', snapshot(asOf, [], { path, data: undefined }))
  const now = manifest(current, 200, path)
  const before = manifest(prior, 100, path)
  const result = strict(0, now, '--baseline', before)
  assert.equal(result.comparison.decreases, 1)
  assert.doesNotMatch(JSON.stringify(result), /Orders|store|DB-1/)
  const reject = (path) => strict(1, manifest(current, 200, path))
  reject(external)
  reject('../prior/' + path)
  reject('private-input-missing.json')
  if (process.platform !== 'win32') {
    symlinkSync(external, join(current, 'link.json'))
    reject('link.json')
  }
})
