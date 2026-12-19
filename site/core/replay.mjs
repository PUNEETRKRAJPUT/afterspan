import { audit } from './audit.mjs'
import { limits } from './evidence.mjs'

// Match reconciliation's event ID rules. IDs are opaque, including leading
// whitespace. Never include a supplied identifier or scope in a diagnostic.
const label = (value) =>
  typeof value === 'string' &&
  value.length <= 512 &&
  value.trim().length > 0 &&
  !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value) &&
  [...value].length <= 256

function checkIds(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > limits.rows)
    throw Error('Provide between 1 and 25,000 event IDs.')
  const seen = new Set()
  for (const id of ids) {
    if (!label(id)) throw Error('Invalid event ID. Use nonblank text up to 256 characters.')
    if (seen.has(id)) throw Error('Duplicate event ID in the requested list.')
    seen.add(id)
  }
}

function snapshot(bundle, owners) {
  if (!Array.isArray(bundle?.rows) || !bundle.options) throw Error('Expected a delivery snapshot.')
  const { flows, options } = audit(bundle.rows, bundle.options)
  if (options.policy !== 'delivery') throw Error('Replay review requires the delivery policy.')

  // Index the whole export before filtering to the requested list. Carry
  // ownership forward so moving a receipt to a different event is visible to
  // both owners, even when the original event disappeared from the new export.
  const shared = new Set()
  for (const { stage, effectId, eventId } of bundle.rows) {
    if (stage !== 'sink' || !effectId) continue
    const owner = owners.get(effectId)
    if (owner && owner !== eventId) {
      shared.add(owner)
      shared.add(eventId)
    } else owners.set(effectId, eventId)
  }
  return { options, shared, index: new Map(flows.map((f) => [f.eventId, f])) }
}

function checkPair(before, after) {
  if (after.asOf <= before.asOf) throw Error('The second snapshot needs a later cutoff.')
  if (before.sloMs !== after.sloMs || JSON.stringify(before.stages) !== JSON.stringify(after.stages))
    throw Error('Compare snapshots with the same delivery path and target.')
}

const unique = (values) => [...new Set(values)].sort()
const conflicts = {
  source_conflict: 'identity_conflict',
  key_drift: 'identity_conflict',
  offset_collision: 'identity_conflict',
  observation_conflict: 'state_conflict',
  digest_drift: 'state_conflict',
  version_drift: 'state_conflict',
  version_regression: 'state_conflict',
  time_reversal: 'time_conflict',
}

// Reconciliation sorts by time. Compare the earliest commit and all supplied
// identity fields, even when a duplicate observation omits one of them.
function identity(rows) {
  if (!rows.length) return
  const fields = ['key', 'version', 'digest', 'effectId']
  return [rows[0].time, ...fields.map((k) => rows.find((r) => r[k] !== undefined)?.[k])]
}

function inspect({ options, index, shared }, id, previous) {
  const flow = index.get(id)
  const rows = flow?.rows ?? []
  const source = identity(rows.filter((r) => r.stage === 'source'))
  const sinks = rows.filter((r) => r.stage === 'sink')
  const receipts = unique(sinks.map((r) => r.effectId).filter(Boolean))
  const findings = unique((flow?.findings ?? []).map((f) => f.code))
  const data = { receipts, attempts: rows.filter((r) => r.stage === 'consumer').length, findings }
  const gaps = []
  const errors = []
  if (!flow) gaps.push(previous?.present ? 'event_disappeared' : 'event_not_found')
  else if (!source) gaps.push('source_missing')
  if (!options.complete.includes('source')) gaps.push('source_partial')
  if (!options.complete.includes('sink')) gaps.push('sink_partial')
  if (sinks.some((r) => !r.effectId)) gaps.push('unidentified_receipt')
  if (receipts.length > 1) errors.push('multiple_receipts')
  if (shared.has(id)) errors.push('shared_receipt')
  if (flow?.findings.some((f) => f.stage === 'source' && f.code === 'duplicate_effect'))
    errors.push('identity_conflict')
  for (const code of findings) if (conflicts[code]) errors.push(conflicts[code])
  // A missing intermediate observation or an SLO breach remains visible in
  // findings, but neither changes how many effects reached the ledger.
  return {
    data,
    gaps,
    errors,
    source,
    sink: identity(sinks),
    present: Boolean(flow),
    pending: Boolean(source) && flow.ageMs <= options.sloMs,
  }
}

const changed = (a, b) => a && b && a.some((value, i) => value !== b[i])

function decision(first, next, cutoff) {
  const current = next ?? first
  const prior = first.data.receipts
  const now = current.data.receipts
  const errors = [...first.errors, ...(next?.errors ?? [])]
  const gaps = [...first.gaps, ...(next?.gaps ?? [])]
  const trusted = !first.gaps.length && !first.errors.length
  if (next) {
    if (changed(first.source, next.source)) errors.push('source_changed')
    if (prior.length && !now.length) gaps.push('receipt_disappeared')
    if (prior.length === 1 && now.length === 1 && changed(first.sink, next.sink))
      errors.push('receipt_changed')
    if (trusted && !prior.length && now.length && next.sink[0] <= cutoff) errors.push('backdated_receipt')
  }
  if (errors.length) {
    const verdict = trusted && prior.length === 1 ? 'regressed' : 'conflict'
    return { verdict, reasons: unique([...errors, ...gaps]) }
  }
  if (gaps.length) return { verdict: 'unknown', reasons: unique(gaps) }
  if (prior.length) return { verdict: 'committed', reasons: ['single_receipt'] }
  if (now.length) return { verdict: 'recovered', reasons: ['new_receipt'] }
  if (current.pending) return { verdict: 'pending', reasons: ['within_window'] }
  return { verdict: 'missing', reasons: ['no_receipt'] }
}

/**
 * Review one proposed replay list against normalized delivery snapshots.
 * Results contain private event and receipt IDs. They describe observed
 * commits only and never authorize a retry or perform any I/O.
 */
export function review(before, ids, after) {
  checkIds(ids)
  const owners = new Map()
  const baseline = snapshot(before, owners)
  let followup
  if (after !== undefined) {
    if (!label(before.options.scope) || before.options.scope !== after?.options?.scope)
      throw Error('Set the same explicit options.scope on both snapshots.')
    followup = snapshot(after, owners)
    checkPair(baseline.options, followup.options)
  }
  const totals = { committed: 0, missing: 0, pending: 0, unknown: 0, conflict: 0, recovered: 0, regressed: 0 }
  const items = ids.map((eventId) => {
    const first = inspect(baseline, eventId)
    const next = followup && inspect(followup, eventId, first)
    const result = decision(first, next, baseline.options.asOf)
    totals[result.verdict]++
    return { eventId, ...result, before: first.data, ...(next ? { after: next.data } : {}) }
  })
  return { items, totals, blocked: totals.committed + totals.recovered !== items.length }
}
