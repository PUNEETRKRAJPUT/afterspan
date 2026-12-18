import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readFiles, maxRows, maxBytes } from '../site/core/records.mjs'

const json = JSON.stringify
const epoch = Date.parse('2026-01-01T14:32:00Z')
const start = { time: epoch, message: 'Request accepted' }
const parse = data => readFiles([json(data)])

test('JSON, nested service names and CRLF JSONL merge in chronological order with stable ties', () => {
  const rows = readFiles([
    json([{ '@timestamp': '2026-01-01T20:02:01+05:30', service: { name: 'api' },
      requestId: 'a', statusCode: 503, msg: 'Unavailable', durationMs: 41 }]),
    json({ ts: epoch / 1000, app: 'edge', trace_id: 'a', event: 'First', level: 40 }) + '\r\n\r\n' +
      json({ timestamp: String(epoch), 'service.name': 'jobs', traceId: 'b', body: 'Second', level: 'DEPLOY' }) + '\r\n',
    json({ time: String(epoch / 1000 + 2), message: 'Restored', level: 'recovery' })
  ])
  assert.deepEqual(rows, [
    { time: epoch, service: 'edge', level: 'warn', trace: 'a', message: 'First', duration: null },
    { time: epoch, service: 'jobs', level: 'deploy', trace: 'b', message: 'Second', duration: null },
    { time: epoch + 1000, service: 'api', level: 'error', trace: 'a', message: 'Unavailable', duration: 41 },
    { time: epoch + 2000, service: 'unknown', level: 'recovery', trace: '', message: 'Restored', duration: null }
  ])
})

test('severity levels, response codes and numeric log levels normalize consistently', () => {
  const fields = [{ status: 200 }, { status: 429 }, { level: 'warning' }, { level: 50 },
    { severity: 'FATAL' }, { severityNumber: 13 }, { severityNumber: 17 }, { level: 'custom' }]
  assert.deepEqual(parse(fields.map(f => ({ ...start, ...f }))).map(r => r.level),
    ['info', 'warn', 'warn', 'error', 'error', 'warn', 'error', 'info'])
})

test('display fields are bounded and stripped of control and direction characters', () => {
  const [row] = parse({ ...start, message: 'A\u0000B\nC\u202e' + 'x'.repeat(2000),
    service: 's'.repeat(100), trace: 'q'.repeat(200), durationMs: -1 })
  assert.equal(row.message.length, 1024)
  assert.doesNotMatch(row.message, /[\u0000-\u001f\u202e]/)
  assert.equal(row.service.length, 80)
  assert.equal(row.trace.length, 128)
  assert.equal(row.duration, null)
})

test('OTLP spans and logs share a timeline and preserve service, trace, severity and duration', () => {
  const sample = readFileSync(new URL('../examples/trace.json', import.meta.url), 'utf8')
  const trace = JSON.parse(sample).resourceSpans[0].scopeSpans[0].spans[0].traceId
  const logs = { resourceLogs: [{
    resource: { attributes: [{ key: 'service.name', value: { stringValue: 'queue' } }] },
    scopeLogs: [
      { logRecords: [{ timeUnixNano: '1767277925000999999', traceId: trace,
        body: { stringValue: 'Waiting' }, severityNumber: 13 }] },
      { logRecords: [{ observedTimeUnixNano: '1767277925001000000', traceId: trace,
        body: { stringValue: 'Stopped' }, severityNumber: 17 }] }
    ]
  }] }
  const [span, first, second] = readFiles([sample, json(logs)])
  assert.deepEqual(span, { time: epoch + 5000, duration: 546, service: 'cart', trace,
    level: 'error', message: 'POST /checkout · upstream deadline' })
  assert.deepEqual(first, { time: epoch + 5000, duration: null, service: 'queue', trace,
    level: 'warn', message: 'Waiting' })
  assert.equal(second.time, epoch + 5001)
  assert.equal(second.level, 'error')
  assert.equal(second.message, 'Stopped')
})

test('malformed input fails the entire import without echoing source text', () => {
  assert.throws(() => readFiles([]))
  for (const invalid of ['', '[]', 'null', '42', '{}', json([start, false]),
    json({ ...start, message: '  ' }), json({ ...start, time: -1 }),
    json({ ...start, time: '2026-01-01T14:32:00' }), json({ resourceSpans: [{}] }),
    json({ resourceLogs: [{ scopeLogs: [{ logRecords: [{ timeUnixNano: 'invalid' }] }] }] })
  ]) {
    assert.throws(() => readFiles([json(start), invalid]))
  }
  assert.throws(() => readFiles([json(start), json(start) + '\n\nprivate-marker']), err =>
    /file 2, line 3/i.test(err.message) && !err.message.includes('private-marker'))
})

test('limits count events and UTF-8 bytes across all sources, including OTLP records', () => {
  const packed = json(Array(maxRows).fill(start))
  assert.equal(readFiles([packed]).length, maxRows)
  const logs = { resourceLogs: [{ scopeLogs: [{ logRecords: [
    { timeUnixNano: '1767277925000000000', body: { stringValue: 'One over' } }
  ] }] }] }
  assert.throws(() => readFiles([packed, json(logs)]), /10,?000/)
  const header = json(start)
  const oversized = json({ ...start, message: 'é'.repeat(maxBytes / 2) })
  assert.ok(oversized.length < maxBytes)
  assert.throws(() => readFiles([header, oversized]), /8 MiB/)
})
