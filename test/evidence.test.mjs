import test from 'node:test'
import assert from 'node:assert/strict'
import { decode, normalize, timeMs, limits } from '../site/core/evidence.mjs'
import { audit } from '../site/core/audit.mjs'

const read = (value, mapping) =>
  normalize(decode(typeof value === 'string' ? value : JSON.stringify(value)).rows, mapping)
const row = { stage: 'source', eventId: 'first', time: 0 }
const two = { ...row, eventId: 'second' }
const start = '2026-06-03T09:00:00.123Z'
const instant = Date.parse(start)
const nanos = String(BigInt(instant) * 1_000_000n + 999999n)
const attr = (key, value) => ({ key, value: { stringValue: value } })

test('JSON arrays, individual records, bundles and mixed newline JSONL preserve order', () => {
  assert.deepEqual(read(row), [row])
  assert.deepEqual(read([two, row]), [two, row])
  assert.deepEqual(read('\ufeff' + JSON.stringify(row) + '\r\n\n' + JSON.stringify(two) + '\n'), [row, two])
  const options = { asOf: start, stages: ['source', 'sink'], complete: ['source'], sloMs: 300 }
  const snapshot = { rows: [row], options }
  assert.deepEqual(decode(JSON.stringify(snapshot)), snapshot)
  for (const input of [
    ' ',
    '[]',
    '[false]',
    'null',
    '3',
    '{"x":1}\n[2]',
    '{"rows":{},"options":{}}',
    '{"rows":[],"options":null}',
    '{"x":"redacted-input"}\n{"private-secret":BROKEN}',
  ]) {
    assert.throws(
      () => decode(input),
      (e) => !/redacted-input|private-secret/.test(e.message),
    )
  }
})

test('CSV handles the BOM, double quotes, delimiters, CRLF, empty values and quoted newlines', () => {
  const raw =
    '\ufeffevent_id,time,key,trace_id,note\r\n"001",0,"A, ""blue""",,"two\r\nlines"\r\n\r\n007,8,red,trace7,'
  const { rows } = decode(raw)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].note, 'two\r\nlines')
  assert.deepEqual(normalize(rows, { stage: 'sink' }), [
    { stage: 'sink', eventId: '001', time: 0, key: 'A, "blue"' },
    { stage: 'sink', eventId: '007', time: 8, key: 'red', traceId: 'trace7' },
  ])
})

test('CSV preserves literal whitespace in identifiers even on the final row', () => {
  const data = read('stage,time,event_id\nsink,1,sku\nsink,2,sku \n')
  assert.deepEqual(
    data.map((r) => r.eventId),
    ['sku', 'sku '],
  )
})

test('malformed CSV is rejected at record boundaries without exposing field contents', () => {
  for (const csv of [
    'time,stage,stage\n0,source,secret',
    'time,,stage\n0,secret,source',
    'time,id\n0,"secret',
    'time,id\n0,"secret"oops',
    'time,id\n0,se"cret',
    'time,id\n0,secret,source',
    'time,id\nsecret',
    'time,id\n',
    Array.from({ length: 129 }, (_, i) => 'col' + i).join(',') + '\n',
  ])
    assert.throws(
      () => decode(csv),
      (e) => !e.message.includes('secret'),
    )
})

test('timestamp conversion accepts explicit zones, Mongo dates and epoch zero, rejecting rollovers', () => {
  const equivalents = [
    instant,
    String(instant),
    start,
    '2026-06-03T14:30:00.123+05:30',
    '2026-06-03T09:00:00.123999999Z',
    { $date: start },
    { $date: { $numberLong: String(instant) } },
  ]
  for (const value of equivalents) assert.equal(timeMs(value), instant)
  assert.equal(timeMs(0), 0)
  assert.equal(timeMs('2024-02-29T00:00:00Z'), Date.UTC(2024, 1, 29))
  for (const value of [
    '2026-02-29T01:02:03Z',
    '2026-06-31T01:02:03Z',
    '2026-06-03T09:00:00',
    '2026-06-03T24:00:00Z',
    '2026-06-03T09:00:00+25:30',
    '1969-12-31T23:59:59Z',
    '2026-06-03',
    '-1',
    1.5,
    true,
    null,
    {},
    undefined,
    NaN,
    -1,
    8640000000000001,
  ]) {
    assert.throws(() => timeMs(value))
  }
})

test('MongoDB identifiers, nested fields, explicit aliases and disabled optional mappings', () => {
  const record = {
    _id: { $oid: '65ac79180876ac026fd02013' },
    created: { $date: start },
    purchase: { order: { id: 514 }, rev: '0' },
    value: { hash: 'new' },
    eventId: 'wrong-default',
    key: 'wrong-default',
    trace_id: 'ignored',
  }
  const result = read(record, {
    stage: 'source',
    fields: {
      eventId: '_id',
      time: 'created',
      key: 'purchase.order.id',
      version: 'purchase.rev',
      digest: 'value.hash',
      traceId: '',
    },
  })
  assert.deepEqual(result, [
    { stage: 'source', eventId: record._id.$oid, time: instant, key: '514', version: 0, digest: 'new' },
  ])
  assert.throws(() => read(record, { stage: 'source', fields: { eventId: 'missing', time: 'created' } }))
})

test('nested service names and literal dotted fields normalize without traversing inherited values', () => {
  const record = { 'event.id': 'literal', event: { id: 'nested' }, time: 0, service: { name: 'orders' } }
  assert.deepEqual(read(record, { stage: 'sink' }), [
    { stage: 'sink', eventId: 'literal', time: 0, service: 'orders' },
  ])
  assert.throws(() => read(row, { fields: { eventId: 'constructor.name' } }))
  assert.throws(() => read(row, { fields: { eventId: '__proto__.name' } }))
  assert.equal(Object.hasOwn(Object.prototype, 'eventId'), false)
})

test('Debezium after images and kcat header pairs keep their IDs and 64-bit offsets intact', () => {
  const after = { event_id: 'change', aggregateid: 'order', entity_version: 0, state_digest: 'fp' }
  const captured = read({ payload: { after, ts_ms: instant } }, { stage: 'cdc' })
  assert.deepEqual(captured, [
    { stage: 'cdc', eventId: 'change', time: instant, key: 'order', version: 0, digest: 'fp' },
  ])
  const message = {
    headers: ['id', 'from-header', 'type', 'created'],
    topic: 'orders',
    partition: 0,
    offset: '9007199254740993',
    ts: instant,
    key: 'order',
    payload: JSON.stringify({ revision: '0', data: { digest: 'fingerprint' } }),
  }
  const [broker] = read(message, {
    stage: 'kafka',
    fields: { version: 'payload.revision', digest: 'payload.data.digest' },
  })
  assert.deepEqual(broker, {
    stage: 'kafka',
    eventId: 'from-header',
    time: instant,
    topic: 'orders',
    partition: 0,
    key: 'order',
    version: 0,
    digest: 'fingerprint',
    offset: '9007199254740993',
  })
  for (const headers of [['id'], ['id', 'first', 'id', 'second'], [5, 'id']]) {
    assert.throws(() => read({ ...message, headers }, { stage: 'kafka' }))
  }
  assert.throws(() => read({ ...message, offset: Number.MAX_SAFE_INTEGER + 1 }, { stage: 'kafka' }))
})

test('Loki log streams retain nanosecond precision up to the millisecond boundary and include metadata', () => {
  const envelope = {
    status: 'success',
    data: {
      resultType: 'streams',
      result: [
        {
          stream: { service_name: 'warehouse', stage: 'sink' },
          values: [
            [nanos, '{"event_id":"a","effect_id":"receipt-1"}', { trace_id: 'span-a' }],
            [String(BigInt(nanos) + 1n), 'committed', { event_id: 'b', effect_id: 'receipt-2' }],
          ],
        },
      ],
    },
  }
  assert.deepEqual(read(envelope), [
    {
      stage: 'sink',
      service: 'warehouse',
      time: instant,
      eventId: 'a',
      traceId: 'span-a',
      effectId: 'receipt-1',
    },
    { stage: 'sink', service: 'warehouse', time: instant + 1, eventId: 'b', effectId: 'receipt-2' },
  ])
  assert.throws(() => read({ ...envelope, status: 'error' }))
  for (const bad of [null, [1, 'body'], ['-1', 'body'], [nanos, {}], ['no time', 'secret']]) {
    assert.throws(() => read({ ...envelope, data: { ...envelope.data, result: [{ values: [bad] }] } }))
  }
})

test('OTLP logs and spans preserve resource identity, attributes, embedded body and trace IDs', () => {
  const resource = { attributes: [attr('service.name', 'capture')] }
  const entry = {
    timeUnixNano: nanos,
    traceId: 'trace-a',
    body: { stringValue: '{"event_id":"body-id","aggregate_id":"a"}' },
    attributes: [attr('afterspan.stage', 'cdc'), { key: 'entity_version', value: { intValue: '1' } }],
  }
  const scope = { logRecords: [entry] }
  const logs = { resourceLogs: [{ resource, scopeLogs: [scope] }] }
  const spans = {
    resourceSpans: [
      {
        resource,
        scopeSpans: [
          {
            spans: [
              {
                startTimeUnixNano: nanos,
                traceId: 'trace-b',
                attributes: [attr('event.id', 'b'), attr('afterspan.stage', 'consumer')],
              },
            ],
          },
        ],
      },
    ],
  }
  assert.deepEqual(read([logs, spans]), [
    {
      stage: 'cdc',
      eventId: 'body-id',
      key: 'a',
      version: 1,
      traceId: 'trace-a',
      service: 'capture',
      time: instant,
    },
    { stage: 'consumer', eventId: 'b', traceId: 'trace-b', service: 'capture', time: instant },
  ])
  entry.attributes.push(attr('afterspan.stage', 'source'))
  assert.throws(() => read(logs))
  for (const input of [
    { resourceLogs: [{}] },
    { resourceSpans: {} },
    { resourceLogs: [{ scopeLogs: [{}] }] },
  ]) {
    assert.throws(() => read(input))
  }
})

test('VictoriaLogs JSONL merges structured messages without copying unrelated fields', () => {
  const exported = { _time: start, _msg: '{"event_id":"invoice","stage":"outbox","private":"omit-me"}' }
  assert.deepEqual(read(exported), [{ stage: 'outbox', eventId: 'invoice', time: instant }])
  assert.throws(
    () => read({ ...exported, _msg: '{"private":"omit-me",bad}' }),
    (e) => !e.message.includes('omit-me'),
  )
})

test('the shared pipeline rejects malformed fields, unsupported mappings and observations after cutoff', () => {
  for (const config of [
    { fields: { arbitrary: 'foo' } },
    { fields: { key: 'x'.repeat(257) } },
    { fields: { key: 123 } },
    { stage: 'no-such-stage' },
    { fields: [] },
  ]) {
    assert.throws(() => read(row, config))
  }
  for (const patch of [
    { stage: null },
    { time: undefined },
    { eventId: {} },
    { eventId: '' },
    { version: -1 },
    { partition: 1.4 },
    { key: false },
    { time: 'bad' },
    { version: '1e3' },
    { digest: 'bad\u0000value' },
    { time: 101 },
    { stage: 'unknown' },
  ]) {
    assert.throws(() => audit(read({ ...row, ...patch }), { asOf: 100, sloMs: 0 }))
  }
})

test('the byte limit is measured in UTF-8 and unpacked row limits also apply to streams', () => {
  assert.throws(() => decode('語'.repeat(Math.floor(limits.bytes / 3) + 1)), /MiB/)
  assert.throws(() => decode(JSON.stringify(Array(limits.rows + 1).fill(row))), /many/i)
  assert.throws(() => decode('event_id,time,stage\n' + 'a,1,sink\n'.repeat(limits.rows + 1)), /many/i)
  const stream = {
    status: 'success',
    data: { resultType: 'streams', result: [{ values: Array(limits.rows + 1).fill([nanos, 'row']) }] },
  }
  assert.throws(() => read(stream), /many/i)
})
