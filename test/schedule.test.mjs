import test from 'node:test'
import assert from 'node:assert/strict'
import { nextDay } from '../scripts/advance.mjs'
import { readFileSync } from 'node:fs'
const plan = JSON.parse(readFileSync('season.json'))
test('bounded calendar, retry, gap, recovery and end of queue', () => {
  const initial = { count: 0, last: null }
  assert.equal(nextDay(plan, initial, '2026-12-18'), null)
  assert.equal(nextDay(plan, initial, plan.start), plan.items[0])
  const next = { count: 1, last: plan.start }
  assert.equal(nextDay(plan, next, plan.start), null)
  assert.equal(nextDay(plan, next, '2026-12-23'), plan.items[1])
  assert.equal(nextDay(plan, next, '2027-03-01'), null)
  assert.equal(nextDay(plan, { ...next, count: 45 }, plan.end), null)
  assert.throws(() => nextDay(plan, { ...next, count: -1 }, plan.end))
  assert.equal(new Set(plan.items.map((item) => item.name)).size, 45)
})
