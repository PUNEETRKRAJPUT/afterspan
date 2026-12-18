import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import drills from '../site/drills.mjs'
import { simulate, readFiles } from '../site/core/records.mjs'
import { signals } from '../site/core/analysis.mjs'

const folder = new URL('../site/drills/', import.meta.url)
const levels = new Set(['info', 'warn', 'error', 'deploy', 'recovery'])
const text = value => assert.ok(typeof value === 'string' && value.trim().length > 0)
const unrelated = readFiles([JSON.stringify([
  { time: 1, message: 'GET /health 200', level: 'info' },
  { time: 2, message: 'Cache hit rate 99%', service: 'cache' },
  { time: 3, message: '1 concurrent fills for key sample', service: 'cache' },
  { time: 4, message: 'SELECT 1 completed in 4 ms', service: 'db' },
  { time: 5, message: 'A request took 3001 ms', level: 'warn' },
  { time: 6, message: 'Unclassified operation failed', level: 'error' },
  { time: 7, message: 'Back to normal', level: 'recovery' }
])])

test('each published module appears exactly once in the generated index in filename order', async () => {
  const files = readdirSync(folder).filter(name => name.endsWith('.mjs')).sort()
  assert.ok(files.length > 0)
  assert.equal(drills.length, files.length, 'Regenerate the index with npm run index')
  assert.equal(new Set(drills.map(d => d.id)).size, drills.length, 'Duplicate drill ID')
  for (const [i, file] of files.entries()) {
    assert.match(file, /^\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.mjs$/)
    const loaded = await import(new URL(file, folder))
    assert.equal(drills[i], loaded.default, file)
    assert.equal(drills[i].id, file.slice(3, -4), file)
  }
})

for (const drill of drills) {
  test(drill.id + ' has a playable decision, matching evidence and recovery', () => {
    for (const field of ['title', 'topic', 'summary', 'question', 'explanation', 'signal', 'check']) text(drill[field])
    assert.equal(drill.choices.length, 3)
    drill.choices.forEach(text)
    assert.equal(new Set(drill.choices).size, 3)
    assert.ok(Number.isInteger(drill.answer) && drill.answer >= 0 && drill.answer < drill.choices.length)
    assert.ok(drill.events.length >= 7)
    assert.ok(Number.isInteger(drill.pause) && drill.pause >= 3 && drill.pause <= drill.events.length - 2)
    let previous = -1
    for (const event of drill.events) {
      assert.equal(event.length, 5)
      const [seconds, service, level, message, trace] = event
      assert.ok(Number.isFinite(seconds) && seconds >= 0 && seconds <= 300 && seconds > previous)
      previous = seconds
      assert.ok(levels.has(level))
      text(service)
      text(message)
      text(trace)
    }
    const rows = simulate(drill)
    assert.equal(rows.length, drill.events.length)
    const services = new Set(rows.map(row => row.service))
    assert.ok(services.size >= 2 && services.size <= 5)
    assert.ok(new Set(rows.map(row => row.trace)).size < rows.length, 'No related traces')
    assert.ok(rows.slice(drill.pause).some(r => r.level === 'recovery'), 'Missing recovery')
    const visible = rows.slice(0, drill.pause)
    assert.ok(visible.some(r => r.level === 'error' || r.level === 'warn'), 'No visible symptom')
    assert.equal(drill.detect([]), undefined)
    assert.equal(drill.detect(unrelated), undefined)
    const hit = drill.detect(visible)
    assert.ok(visible.includes(hit), 'Return an existing event at or before the pause')
    const hits = signals(rows, drills)
    assert.deepEqual(hits.map(h => h.id), [drill.id], 'Unexpected overlap between drills')
    assert.equal(hits[0].index, visible.indexOf(hit))

    // Replay the same scenario through file ingestion to catch normalization mismatches.
    const imported = readFiles([JSON.stringify(rows)])
    assert.deepEqual(imported, rows)
    assert.deepEqual(signals(imported, drills), hits)
  })
}

test('rapid retries must share a trace and fit in one five-second interval', () => {
  const retry = drills.find(d => d.id === 'retry-wave')
  const events = [0, 2000, 5000].map((time, i) => ({ time, trace: 'a', message: 'Retry attempt ' + (i + 1) }))
  assert.equal(retry.detect(events), events[2])
  assert.equal(retry.detect(events.map(r => ({ ...r, trace: '' }))), undefined)
  assert.equal(retry.detect(events.map((r, i) => i === 1 ? { ...r, trace: 'b' } : r)), undefined)
  assert.equal(retry.detect(events.map((r, i) => i === 2 ? { ...r, time: 5001 } : r)), undefined)
})
