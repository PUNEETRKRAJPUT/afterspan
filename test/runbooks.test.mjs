import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import drills from '../site/drills.mjs'
import { simulate } from '../site/core/records.mjs'
import { checks } from '../site/runbooks/checks.mjs'
import { buildLibrary, search, markdown, caution } from '../site/runbooks/library.mjs'

const schedule = JSON.parse(readFileSync(new URL('../season.json', import.meta.url)))
const ids = schedule.items.map(({ name }) => name.slice(3, -4))
const library = buildLibrary()
const page = 'https://example.org/afterspan/runbooks/'
const first = drills.find((drill) => drill.id === ids[0])

test('one distinct verification per planned release with only published drills visible, newest first', () => {
  assert.equal(ids.length, 45)
  assert.deepEqual(Object.keys(checks), ids)
  assert.equal(new Set(Object.values(checks)).size, ids.length)
  for (const value of Object.values(checks)) assert.ok(value.trim().length > 70)
  const published = ids.filter((id) => drills.some((drill) => drill.id === id))
  assert.deepEqual(
    library.map((item) => item.id),
    published.reverse(),
  )
  assert.deepEqual(buildLibrary(drills.toReversed()), library)
  assert.deepEqual(buildLibrary([]), [])
  assert.deepEqual(buildLibrary([{ id: 'toString' }, { id: 'retry-wave' }, { id: 'outside-season' }]), [])
})

test('first match and recovery come from the lab, including trace, relative time and exact log line', () => {
  for (const item of library) {
    const drill = drills.find(({ id }) => id === item.id)
    assert.equal(item.number, String(ids.indexOf(item.id) + 1).padStart(2, '0'))
    const rows = simulate(drill)
    const match = drill.detect(rows)
    const recovery = rows.slice(drill.pause).find((row) => row.level === 'recovery')
    for (const [result, row] of [
      [item.first, match],
      [item.marker, recovery],
    ]) {
      assert.equal(result.message, row.message)
      assert.equal(result.service, row.service)
      assert.equal(result.trace, row.trace)
      assert.equal(result.elapsed, '+' + (row.time - rows[0].time) / 1000 + 's')
    }
    assert.equal(item.check, drill.check)
    assert.equal(item.signal, drill.signal)
    assert.equal(item.verify, checks[item.id])
  }
})

test('search combines literal terms across service, topic and logs without revealing other drills', () => {
  const one = buildLibrary([first])
  assert.deepEqual(search(one, '   '), one)
  assert.deepEqual(search(one, '40p01   POSTGRES  Databases'), one)
  assert.deepEqual(search(one, 'test-27 lock cycle'), one)
  assert.deepEqual(search(one, '40p01 53300'), [])
  assert.deepEqual(search(one, '.*'), [])
  assert.deepEqual(search([], '40p01'), [])
})

test('a detector miss or absent marker fails the runbook check before publication', () => {
  assert.throws(() => buildLibrary([{ ...first, detect: () => undefined }]), /Missing runbook evidence/)
  const events = first.events.filter((row) => row[2] !== 'recovery')
  assert.throws(() => buildLibrary([{ ...first, events }]), /Missing runbook evidence/)
})

test('handoff distinguishes the simulated evidence, action items and human verification results', () => {
  for (const item of library) {
    const md = markdown(item, page + '?ignore=unused#fragment')
    for (const field of [item.first.message, item.marker.message, item.check, item.verify, caution]) {
      assert.ok(md.includes(field))
    }
    assert.equal(md.match(/^- \[ \]/gm).length, 2)
    assert.ok(md.includes('## On-call handoff'))
    assert.equal(item.examples, 'https://github.com/PUNEETRKRAJPUT/afterspan/tree/main/examples/incidents/' + item.id)
    assert.equal(item.href, '?drill=' + item.id)
    assert.equal(item.practice, '../lab.html?drill=' + item.id + '#studio')
    assert.ok(md.includes(page + item.href))
    assert.ok(md.includes('https://example.org/afterspan/lab.html?drill=' + item.id + '#studio'))
    assert.ok(!md.includes('unused'))
  }
})

test('runbook navigation preserves the project path, including the order workbench', () => {
  const html = readFileSync(new URL('../site/runbooks/index.html', import.meta.url), 'utf8')
  for (const href of ['../', '../pipeline.html', '../security/', '../docs/', './']) {
    assert.ok(html.includes('href="' + href + '"'))
    assert.ok(new URL(href, page).pathname.startsWith('/afterspan/'))
  }
})
