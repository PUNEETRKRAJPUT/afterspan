import { posture } from './posture.mjs'
import { timeMs } from './evidence.mjs'

function index(summary, snapshot) {
  const evidence = new Map()
  for (const { scope, layer, reports = [] } of snapshot.scopes)
    for (const record of reports ?? [])
      for (const asset of record.assets) {
        evidence.set(JSON.stringify([scope, layer, asset]), {
          captured: timeMs(record.capturedAt),
          format: record.format,
        })
      }
  const table = new Map()
  for (const { scope, layer, assets } of summary.scopes)
    for (const record of assets) {
      const id = JSON.stringify([scope, layer, record.asset])
      table.set(id, { scope, layer, ...record, ...evidence.get(id) })
    }
  return table
}
export function review(current, previous) {
  const report = posture(current),
    now = index(report, current)
  const before = previous === undefined ? null : index(posture(previous), previous)
  if (before && timeMs(previous.asOf) >= timeMs(current.asOf))
    throw Error('Choose a baseline older than the current snapshot.')
  const assets = []
  for (const key of new Set([...now.keys(), ...(before?.keys() ?? [])])) {
    const item = now.get(key),
      prior = before?.get(key)
    const comparable =
      item?.coverage === 'covered' &&
      prior?.coverage === 'covered' &&
      !item.unknown &&
      !prior.unknown &&
      item.format === prior.format &&
      item.captured >= prior.captured
    const { scope, layer, asset } = item ?? prior
    assets.push({
      scope,
      layer,
      asset,
      coverage: item?.coverage ?? 'removed',
      open: item?.open ?? null,
      critical: item?.critical ?? null,
      high: item?.high ?? null,
      unknown: item?.unknown ?? null,
      ...(before
        ? { baseline: prior?.coverage ?? 'absent', change: comparable ? item.open - prior.open : null }
        : {}),
    })
  }
  const { covered, expected } = report.totals
  return {
    ...report,
    asOf: timeMs(current.asOf),
    maxAgeMs: current.maxAgeMs,
    coveragePercent: Math.round((100 * covered) / expected),
    assets,
    ...(before ? { since: timeMs(previous.asOf) } : {}),
  }
}
export function summary(report) {
  const { totals: t, coveragePercent, assets } = report
  return {
    coveragePercent,
    totals: t,
    ...(report.since !== undefined
      ? {
          comparison: {
            comparable: assets.filter((a) => a.change != null).length,
            increases: assets.filter((a) => a.change > 0).length,
            decreases: assets.filter((a) => a.change < 0).length,
            inconclusive: assets.filter((a) => a.change === null).length,
          },
        }
      : {}),
  }
}
