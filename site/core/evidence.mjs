// Shared reader for the browser and CLI. Untrusted data never becomes a query,
// a filename, an HTML fragment or executable mapping code.
export const stages = ['source', 'outbox', 'cdc', 'kafka', 'consumer', 'sink']
export const limits = { bytes: 8 * 1024 * 1024, rows: 25000, files: 16 }
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const defined = (v) => v !== undefined && v !== null && v !== ''
function requireOK(ok, message) {
  if (!ok) throw Error(message)
}
function parseJSON(text, message = 'Expected valid JSON.') {
  try {
    return JSON.parse(text)
  } catch {
    throw Error(message)
  }
}
function embedded(text) {
  if (typeof text === 'string' && text.trimStart().startsWith('{'))
    return parseJSON(text, 'Invalid embedded JSON.')
  return text
}
export function timeMs(value) {
  if (object(value)) value = value.$date?.$numberLong ?? value.$date
  if (typeof value === 'string' && /^\d{1,16}$/.test(value)) value = Number(value)
  if (Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000) return value
  const parts =
    typeof value === 'string' &&
    /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.exec(value)
  const time = parts && Date.parse(value)
  requireOK(
    parts && Number.isFinite(time) && time >= 0 && new Date(parts[1]).toISOString().slice(0, 10) === parts[1],
    'Use Unix milliseconds or an ISO timestamp with a timezone.',
  )
  return time
}
function nanos(v) {
  requireOK(typeof v === 'string' && /^\d{1,22}$/.test(v), 'Use decimal string nanoseconds.')
  return timeMs(Number(BigInt(v) / 1000000n))
}
function csv(text) {
  const records = []
  let fields = [],
    token = '',
    quoted = false,
    end = false,
    names
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i] ?? '\n'
    if (quoted) {
      if (ch !== '"') token += ch
      else if (text[i + 1] === '"') {
        token += '"'
        i++
      } else {
        quoted = false
        end = true
      }
    } else if (ch === ',' || ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      if (!fields.length && !token && !end && ch !== ',') continue
      fields.push(token)
      requireOK(fields.length <= 128, 'CSV exceeds 128 columns.')
      end = false
      token = ''
      if (ch === ',') continue
      if (!names) {
        names = fields.map((s) => s.trim())
        requireOK(
          names.every(Boolean) && new Set(names).size === names.length,
          'CSV needs unique nonempty headers.',
        )
      } else {
        requireOK(
          names.length === fields.length,
          `CSV column count at record ${records.length + 1} does not match the header.`,
        )
        records.push(Object.fromEntries(names.map((key, i) => [key, fields[i]])))
        requireOK(records.length <= limits.rows, 'Too many records.')
      }
      fields = []
    } else if (ch === '"' && token === '' && !end) quoted = true
    else {
      requireOK(ch !== '"' && !end, 'Unexpected text around a quoted CSV value.')
      token += ch
    }
  }
  requireOK(!quoted, 'Unclosed CSV quote.')
  return records
}
function attributes(list = []) {
  requireOK(Array.isArray(list), 'Invalid OTLP attributes.')
  const result = Object.create(null)
  for (const pair of list) {
    requireOK(
      typeof pair?.key === 'string' && !Object.hasOwn(result, pair.key),
      'Invalid or repeated OTLP attribute key.',
    )
    const value = pair.value
    result[pair.key] = value?.stringValue ?? value?.intValue ?? value?.boolValue
  }
  return result
}
function* unpack(o) {
  requireOK(object(o), 'Each row must be a JSON object.')
  if (o.data?.resultType === 'streams') {
    requireOK(o.status === 'success' && Array.isArray(o.data.result), 'Expected successful Loki streams.')
    for (const stream of o.data.result) {
      requireOK(Array.isArray(stream?.values), 'Invalid Loki values.')
      for (const tuple of stream.values) {
        requireOK(Array.isArray(tuple) && typeof tuple[1] === 'string', 'Invalid Loki entry.')
        const [t, line, meta] = tuple,
          body = embedded(line)
        yield { ...stream.stream, ...meta, ...(object(body) ? body : {}), time: nanos(t) }
      }
    }
  } else if (o.resourceLogs || o.resourceSpans) {
    for (const [name, scopes, items] of [
      ['resourceLogs', 'scopeLogs', 'logRecords'],
      ['resourceSpans', 'scopeSpans', 'spans'],
    ]) {
      if (!Object.hasOwn(o, name)) continue
      requireOK(Array.isArray(o[name]), 'Expected an OTLP resource array.')
      for (const resource of o[name]) {
        requireOK(Array.isArray(resource?.[scopes]), 'Expected OTLP scopes.')
        const labels = attributes(resource.resource?.attributes)
        for (const scope of resource[scopes]) {
          requireOK(Array.isArray(scope?.[items]), 'Expected OTLP records.')
          for (const item of scope[items]) {
            requireOK(object(item), 'Invalid OTLP record.')
            const body = embedded(item.body?.stringValue)
            yield {
              ...labels,
              ...(object(body) ? body : {}),
              ...attributes(item.attributes),
              traceId: item.traceId,
              time: nanos(item.timeUnixNano ?? item.startTimeUnixNano),
            }
          }
        }
      }
    }
  } else {
    const body = embedded(o._msg)
    const payload = embedded(o.payload)
    const after = embedded(payload?.after ?? o.after)
    const result = {
      ...(object(body) ? body : {}),
      ...(object(after) ? after : {}),
      ...(object(payload) ? payload : {}),
      ...o,
    }
    if (object(payload)) result.payload = payload
    if (object(after)) result.after = after
    if (Array.isArray(o.headers)) {
      requireOK(o.headers.length % 2 === 0, 'Expected alternating Kafka header names and values.')
      const headers = Object.create(null)
      for (let i = 0; i < o.headers.length; i += 2) {
        const key = o.headers[i]
        requireOK(typeof key === 'string' && !Object.hasOwn(headers, key), 'Invalid or repeated Kafka header.')
        headers[key] = o.headers[i + 1]
      }
      result.headers = headers
    }
    yield result
  }
}
export function decode(text) {
  requireOK(
    typeof text === 'string' && new TextEncoder().encode(text).length <= limits.bytes,
    'Use files up to 8 MiB.',
  )
  text = text.replace(/^\uFEFF/, '')
  requireOK(text.trim().length > 0, 'The file is empty.')
  let source, options
  if (/^[\[{]/.test(text.trimStart())) {
    try {
      source = JSON.parse(text)
    } catch {
      source = []
      let i = 0
      for (const line of text.split('\n')) {
        i++
        if (line.trim()) source.push(parseJSON(line, `Invalid JSON at line ${i}.`))
        requireOK(source.length <= limits.rows, 'Too many records.')
      }
    }
    if (object(source) && 'rows' in source && 'options' in source) {
      options = source.options
      requireOK(object(options) && Array.isArray(source.rows), 'Invalid snapshot bundle.')
      source = source.rows
    } else if (!Array.isArray(source)) source = [source]
  } else source = csv(text)
  const rows = []
  for (const row of source)
    for (const entry of unpack(row)) {
      rows.push(entry)
      requireOK(rows.length <= limits.rows, 'Too many records.')
    }
  requireOK(
    rows.length || options,
    'No observations found. Omit empty exports and configure coverage separately.',
  )
  return { rows, options }
}
const aliases = {
  stage: ['afterspan.stage'],
  eventId: ['event_id', 'event.id', 'headers.id', 'headers.eventId', 'after.event_id'],
  time: ['_time', 'timestamp', 'ts', 'ts_ms', '@timestamp'],
  key: ['aggregateid', 'aggregate_id', 'entityId'],
  version: ['entity_version'],
  digest: ['state_digest'],
  traceId: ['trace_id', 'trace.id'],
  service: ['service.name', 'service_name'],
  effectId: ['effect_id'],
  topic: [],
  partition: [],
  offset: [],
  approvalId: ['approval_id'],
  action: [],
  actor: [],
  environment: [],
  expiresAt: ['expires_at'],
}
export const columns = Object.keys(aliases)
function get(row, path) {
  if (Object.hasOwn(row, path)) return row[path]
  for (const part of path.split('.')) {
    if (!object(row) || !Object.hasOwn(row, part)) return
    row = row[part]
  }
  return row
}
export function normalize(rows, { stage, fields = {} } = {}) {
  requireOK(
    object(fields) &&
      Object.keys(fields).every(
        (k) => columns.includes(k) && typeof fields[k] === 'string' && fields[k].length <= 256,
      ),
    'Unknown mapping or invalid field path.',
  )
  requireOK(!stage || stages.includes(stage), 'Select a valid stage.')
  return rows.map((row, index) => {
    const out = {}
    for (const k of columns) {
      let value
      if (k === 'stage' && stage) value = stage
      else if (Object.hasOwn(fields, k)) value = fields[k] ? get(row, fields[k]) : undefined
      else
        for (const key of [k, ...aliases[k]]) {
          value = get(row, key)
          if (key === 'service' && object(value)) value = value.name
          if (defined(value)) break
        }
      const bad = `Record ${index + 1} needs a valid ${k}.`
      if (!defined(value)) {
        requireOK(!['stage', 'eventId', 'time'].includes(k), bad)
        continue
      }
      if (k === 'time' || k === 'expiresAt') {
        try {
          value = timeMs(value)
        } catch {
          throw Error(bad + ' Use ISO with timezone or Unix milliseconds.')
        }
      } else if (k === 'partition' || k === 'version') {
        if (typeof value === 'string' && /^\d{1,16}$/.test(value)) value = Number(value)
        requireOK(Number.isSafeInteger(value) && value >= 0, bad)
      } else {
        if (object(value) && typeof value.$oid === 'string') value = value.$oid
        if (Number.isSafeInteger(value)) value = String(value)
        requireOK(typeof value === 'string', bad + ' Use text for large identifiers.')
      }
      out[k] = value
    }
    return out
  })
}
