import { demo } from './demo.mjs'

// Use the same order history as the full pipeline demo. Equal row counts
// conceal an extra write on one order and a missing write on another.
export function replayDemo() {
  const ids = ['evt_71029', 'evt_71008', 'evt_71012', 'evt_71011', 'evt_71016']
  const orders = demo('orders')
  const options = { ...orders.options, scope: 'demo/eu/orders/warehouse' }
  const rows = orders.rows.filter((row) => ids.includes(row.eventId))
  const before = { options, rows }
  const after = structuredClone(before)
  after.options.asOf += 60000
  // A late commit arrives for one order and a second receipt appears on
  // another. A snapshot alone cannot attribute either write to an operator.
  function receipt(eventId, delay, effectId) {
    const prior = rows.find((r) => r.eventId === eventId && r.stage === 'consumer')
    after.rows.push({ ...prior, stage: 'sink', service: 'warehouse', effectId, time: options.asOf + delay })
  }
  receipt(ids[2], 22000, 'receipt_8826')
  receipt(ids[3], 46000, 'receipt_8825b')
  return { before, ids, after }
}
