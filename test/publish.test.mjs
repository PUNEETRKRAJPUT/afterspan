import test from 'node:test'
import assert from 'node:assert/strict'
import { dueCases } from '../scripts/publish.mjs'
import { incidentFiles } from '../scripts/incidents.mjs'
import drills from '../site/drills.mjs'
import { simulate, readFiles } from '../site/core/records.mjs'
import { readFileSync } from 'node:fs'

const sample = drills.find((d) => d.id === 'swapped-seats')
const row = (message) => ({ service: 'db', level: 'error', message })
const exercise = () => ({
  distinction: 'Check the wait graph for a cycle.',
  cases: [
    {
      type: 'match',
      name: 'victim',
      description: 'A transaction was rejected',
      rows: [row('SQLSTATE 40P01')],
    },
    { type: 'quiet', name: 'wait', description: 'A long lock wait', rows: [row('SQLSTATE 55P03')] },
    {
      type: 'match',
      name: 'alternate',
      description: 'A driver reports a deadlock',
      rows: [row('Deadlock found when trying to get lock')],
    },
  ],
})

test('each window is cumulative, starts at five changes and finishes with the available work', () => {
  for (let n = 2; n <= 7; n++) {
    const hourly = Array.from({ length: 24 }, (_, h) => dueCases(n, h))
    assert.equal(hourly[0], 2)
    assert.equal(hourly[5], 2)
    assert.equal(hourly[6], 2 + Math.ceil((n - 2) / 2))
    assert.equal(hourly[9], hourly[6])
    assert.equal(hourly[10], n)
    assert.equal(hourly[23], n)
    for (const checks of [[0, 4, 7, 10, 12], [0, 0, 6, 10, 10], [3, 12], [13], [23]]) {
      let committed = 0,
        cases = 0
      for (const hour of checks) {
        const due = dueCases(n, hour)
        if (!cases) committed += 3
        committed += due - cases
        cases = due
      }
      assert.equal(committed, n + 3)
      assert.ok(committed >= 5 && committed <= 10)
    }
  }
  for (const args of [
    [1, 1],
    [8, 1],
    [3, -1],
    [3, 24],
    [3, 1.5],
    [2.1, 1],
  ])
    assert.throws(() => dueCases(...args))
})

test('the exercise works before optional cases arrive, with no links to pending files', () => {
  const files = incidentFiles(sample, exercise(), drills)
  const dir = 'examples/incidents/swapped-seats/'
  assert.deepEqual(
    files.map((f) => f.path),
    ['incident.jsonl', 'match-victim.jsonl', 'quiet-wait.jsonl', 'README.md', 'match-alternate.jsonl'].map(
      (name) => dir + name,
    ),
  )
  assert.deepEqual(readFiles([files[0].content]), simulate(sample).slice(0, sample.pause))
  for (const file of files.slice(0, 3)) assert.ok(files[3].content.includes(file.path.slice(dir.length)))
  assert.ok(!files[3].content.includes('match-alternate'))
})

test('rejected fixtures cannot escape the directory, repeat an example or make a false claim', () => {
  for (const patch of [
    (s) => (s.cases[0].name = '../invalid'),
    (s) => (s.cases[0].type = 'quiet'),
    (s) => (s.cases[1].rows = [row('SQLSTATE 40P01')]),
    (s) => (s.cases[2].name = s.cases[0].name),
    (s) => (s.cases[2].rows = s.cases[0].rows),
    (s) => (s.cases[2].rows = [row('SQLSTATE 53300')]),
    (s) => (s.cases[2].description = 'First\nSecond'),
    (s) => (s.cases.length = 1),
  ]) {
    const spec = exercise()
    patch(spec)
    assert.throws(() => incidentFiles(sample, spec, drills))
  }
})

test('the example pin identifies a separate immutable data source', () => {
  const pin = JSON.parse(readFileSync('practice.json'))
  assert.match(pin.source, /^[0-9a-f]{40}$/)
  assert.match(pin.sha256, /^[0-9a-f]{64}$/)
  assert.equal(pin.first, 4)
  assert.notEqual(pin.source, JSON.parse(readFileSync('season.json')).source)
})

// Check the actual UTC windows for every release date, including month boundaries.
test('the production calendar covers each phase and a Pages repair on all eligible dates', () => {
  const workflow = readFileSync('.github/workflows/site.yml', 'utf8')
  const times = Array.from(workflow.matchAll(/- cron: '([^']+)'/g), (m) => m[1].split(' '))
  const includes = (expr, n) =>
    expr === '*' ||
    expr.split(',').some((part) => {
      const [span, step = '1'] = part.split('/')
      const [from, to = from] = span.split('-').map(Number)
      return n >= from && n <= to && (n - from) % Number(step) === 0
    })
  const { start, end } = JSON.parse(readFileSync('season.json'))
  for (let ms = Date.parse(start); ms <= Date.parse(end); ms += 86400000) {
    const date = new Date(ms)
    const odd = date.getUTCDate() % 2
    const minutes = times
      .filter(
        ([, , day, month]) => includes(day, date.getUTCDate()) && includes(month, date.getUTCMonth() + 1),
      )
      .flatMap(([minute, hours]) => hours.split(',').map((h) => Number(h) * 60 + Number(minute)))
      .sort((a, b) => a - b)
    assert.deepEqual(minutes, [odd ? 37 : 143, 257, odd ? 457 : 503, 643, 737], date.toISOString())
  }
})
