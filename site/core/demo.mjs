import { policies } from './audit.mjs'
export function demo(id = 'orders') {
  if (!['orders', 'refunds'].includes(id)) throw Error('Choose orders or refunds.')
  const refund = id === 'refunds'
  const policy = refund ? 'approval' : 'delivery'
  const stages = policies[policy]
  const asOf = Date.parse('2026-08-14T09:45:00Z')
  const options = { policy, stages, asOf, sloMs: 30000, complete: stages.filter((s) => s !== 'cdc') }
  const rows = []
  const count = refund ? 48 : 256
  const labels = refund
    ? ['approval-store', 'agent-gateway', 'payments-ledger']
    : ['orders-db', 'orders-outbox', 'debezium', 'orders.v2', 'fulfillment', 'warehouse']
  for (let i = 0; i < count; i++) {
    const time = asOf - (count - i) * 2900 - 500
    const row = {
      eventId: (refund ? 'req_' : 'evt_') + (71007 + i),
      key: (refund ? 'acct_' : 'ord_') + (5431 + i),
      digest: 'v1-' + (15412104 + i * 679).toString(16),
      traceId: (0xab15be9381n + BigInt(i) * 14159n).toString(16).padStart(32, '0'),
    }
    if (refund)
      Object.assign(row, {
        approvalId: 'grant_' + (i === 6 ? 5 : i),
        action: 'refund.create',
        environment: 'prod',
        actor: 'support-agent',
      })
    else row.version = 1 + (i % 7)
    for (const [j, stage] of stages.entries()) {
      if (i === count - 1 && stage === 'sink') break
      const out = {
        ...row,
        service: labels[j],
        stage,
        time: time + [0, 50, 182, 325, 542, 862][j] + (j ? (i % 13) * 13 : 0),
      }
      if (stage === 'sink') out.effectId = (refund ? 'refund_' : 'receipt_') + (8821 + i)
      if (refund) {
        if (stage === 'source') {
          if (i === 1) continue
          out.expiresAt = time + (i === 2 ? 15 : 60000)
        } else {
          if (i === 0) out.key = 'acct_9003'
          if (i === 3) out.digest = 'v1-35af'
          if (i === 7) out.environment = 'sandbox'
        }
        if (i === 8 && stage === 'sink') delete out.effectId
      } else {
        if (
          (i === 0 && stage === 'outbox') ||
          (i === 3 && stage === 'consumer') ||
          ([5, 11, 19].includes(i) && stage === 'sink')
        )
          break
        if ([6, 15].includes(i) && stage === 'cdc') continue
        if (stage === 'kafka')
          Object.assign(out, { topic: 'orders.v2', partition: i % 8, offset: String(16643 + i) })
        if (stage === 'sink') {
          if ([2, 12].includes(i)) out.digest = 'v1-acdf'
          if ([7, 17].includes(i)) out.time += 46150
          if (i === 8) out.version--
        }
      }
      rows.push(out)
      if (i === (refund ? 4 : 1) && stage === 'sink')
        rows.push({ ...out, time: out.time + 110, effectId: out.effectId + 'b' })
      if (i === 22 && stage === 'consumer') rows.push({ ...out, time: out.time + 10 })
    }
  }
  return { options, rows }
}
