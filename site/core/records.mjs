// The browser and CLI deliberately share this bounded, all-or-nothing reader.
export const maxBytes = 8 * 1024 * 1024
export const maxRows = 10000
const fail = (reason) => {
  throw new Error(reason)
}
const text = (v, max = 1024) =>
  typeof v === 'string' || typeof v === 'number'
    ? String(v)
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .trim()
        .slice(0, max)
    : ''
const nanos = (s) => (/^\d{1,20}$/.test(String(s)) ? Number(BigInt(s) / 1000000n) : NaN)
function timestamp(v) {
  if (typeof v === 'number' || /^\d{10,13}$/.test(v)) return Number(v) * (Number(v) < 1e11 ? 1000 : 1)
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/i.test(v)) return Date.parse(v)
  return NaN
}
function level(raw, status, severity) {
  const value = text(raw, 40).toLowerCase()
  if (
    ['error', 'fatal', 'critical', 'panic', 'err', '50', '60'].includes(value) ||
    status >= 500 ||
    severity >= 17
  )
    return 'error'
  if (['warn', 'warning', '40'].includes(value) || status >= 400 || severity >= 13) return 'warn'
  return ['deploy', 'recovery'].includes(value) ? value : 'info'
}
function normalize(r, i) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) fail(`Event ${i} must be an object.`)
  const time = timestamp(r.time ?? r.timestamp ?? r['@timestamp'] ?? r.ts)
  if (!Number.isFinite(time) || time < 0 || time > 8640000000000000)
    fail(`Event ${i} needs a valid timestamp with timezone or Unix time.`)
  const message = text(r.message ?? r.msg ?? r.event ?? r.body ?? r.name)
  if (!message) fail(`Event ${i} needs a message.`)
  return {
    time,
    service: text(r.service?.name ?? r.service ?? r['service.name'] ?? r.app ?? r.name, 80) || 'unknown',
    level: level(r.level ?? r.severity ?? r.severityText, r.statusCode ?? r.status, r.severityNumber),
    trace: text(r.trace ?? r.traceId ?? r.trace_id ?? r.requestId ?? r.request_id, 128),
    message,
    duration: Number.isFinite(r.durationMs) && r.durationMs >= 0 ? r.durationMs : null,
  }
}
function* otel(record) {
  for (const group of record.resourceSpans ?? record.resourceLogs) {
    const service = group.resource?.attributes?.find((a) => a.key === 'service.name')?.value?.stringValue
    for (const scope of group.scopeSpans ?? group.scopeLogs) {
      for (const item of scope.spans ?? scope.logRecords) {
        const start = nanos(item.startTimeUnixNano ?? item.timeUnixNano ?? item.observedTimeUnixNano)
        const end = nanos(item.endTimeUnixNano)
        const bad = Number(item.status?.code) === 2
        yield {
          time: new Date(start).toISOString(),
          service: service ?? 'unknown',
          traceId: item.traceId,
          message: item.name
            ? [item.name, item.status?.message].filter(Boolean).join(' · ')
            : item.body?.stringValue,
          level: bad ? 'error' : item.severityText,
          severityNumber: item.severityNumber,
          durationMs: end - start,
        }
      }
    }
  }
}
export function readFiles(sources) {
  const rows = []
  let size = 0
  for (const [index, src] of sources.entries()) {
    size += new TextEncoder().encode(src).length
    if (size > maxBytes) fail('Choose up to 8 MiB in total.')
    let data
    try {
      data = JSON.parse(src)
    } catch {
      data = src
        .split(/\r?\n/)
        .map((s, i) => {
          if (!s.trim()) return undefined
          try {
            return JSON.parse(s)
          } catch {
            fail(`File ${index + 1}, line ${i + 1} is not valid JSON.`)
          }
        })
        .filter((v) => v !== undefined)
    }
    const before = rows.length
    for (const item of Array.isArray(data) ? data : [data]) {
      const otlp = !!(item?.resourceSpans || item?.resourceLogs)
      try {
        for (const r of otlp ? otel(item) : [item]) {
          if (rows.length >= maxRows) fail('Choose at most 10,000 events.')
          rows.push(normalize(r, rows.length + 1))
        }
      } catch (e) {
        if (otlp && (e instanceof TypeError || e instanceof RangeError))
          fail('Invalid OTLP structure or timestamp.')
        throw e
      }
    }
    if (before === rows.length) fail(`File ${index + 1} has no events.`)
  }
  if (!rows.length) fail('Choose a JSON or JSONL file.')
  return rows.sort((a, b) => a.time - b.time)
}
export function simulate(d) {
  return d.events.map(([s, service, level, message, trace]) => ({
    time: Date.UTC(2026, 0, 1, 14, 32) + Math.round(s * 1000),
    service,
    level,
    message,
    trace: trace || '',
    duration: null,
  }))
}
