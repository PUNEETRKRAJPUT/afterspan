import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import drills from '../site/drills.mjs'
import { readFiles, simulate } from '../site/core/records.mjs'
import { signals } from '../site/core/analysis.mjs'
import { checks } from '../site/runbooks/checks.mjs'

const season = JSON.parse(readFileSync(new URL('../season.json', import.meta.url)))
const scheduled = new Set(season.items.map(({ name }) => name.slice(3, -4)))
const fixture = /^(match|quiet)-[a-z0-9]+(?:-[a-z0-9]+)*\.jsonl$/

function readLog(file) {
  const source = readFileSync(file, 'utf8')
  const rows = readFiles([source])
  const lines = source.trimEnd().split(/\r?\n/)
  assert.equal(lines.length, rows.length, 'Expect one event per line')
  for (const line of lines) assert.ok(line.trimStart().startsWith('{'), 'Expected a JSON object')
  return rows
}

// Use the generated registry so tomorrow's examples are first required when
// tomorrow's detector ships. Older cases also run against the new detector.
for (const drill of drills) {
  const { id, title, check, pause } = drill
  if (!scheduled.has(id)) continue
  const dir = new URL('../examples/incidents/' + id + '/', import.meta.url)
  const files = existsSync(dir) ? readdirSync(dir).sort() : []
  const cases = files.filter((file) => fixture.test(file))

  test(id + ' has a replayable incident, verification guide and positive and negative controls', () => {
    assert.ok(files.includes('README.md') && files.includes('incident.jsonl'), 'Missing incident or guide')
    assert.deepEqual(files, ['README.md', 'incident.jsonl', ...cases].sort(), 'Unexpected incident filename')
    assert.ok(cases.length >= 2 && cases.length <= 7, 'Expected 2 to 7 regression cases')
    assert.ok(cases.some((file) => file.startsWith('match-')), 'Missing positive example')
    assert.ok(cases.some((file) => file.startsWith('quiet-')), 'Missing negative control')

    const rows = readLog(new URL('incident.jsonl', dir))
    assert.deepEqual(rows, simulate(drill).slice(0, pause))
    assert.deepEqual(signals(rows, drills).map((hit) => hit.id), [id])

    const guide = readFileSync(new URL('README.md', dir), 'utf8')
    for (const text of [title, check, checks[id]]) assert.ok(guide.includes(text), 'Guide missing ' + text)
    const links = Array.from(guide.matchAll(/\[[^\]\n]+\]\(([^)\s]+)\)/g), (match) => match[1])
    assert.ok(links.includes('incident.jsonl') || links.includes('./incident.jsonl'), 'Missing incident link')
    assert.ok(links.some((url) => url.endsWith('?drill=' + id + '#studio')), 'Missing practice link')
  })

  for (const file of cases) {
    test(id + ' / ' + file, () => {
      const rows = readLog(new URL(file, dir))
      const hits = signals(rows, drills).map(({ id, index }) => ({ id, index }))
      const expected = file.startsWith('match-') ? [{ id, index: rows.length - 1 }] : []
      assert.deepEqual(hits, expected)
    })
  }
}
