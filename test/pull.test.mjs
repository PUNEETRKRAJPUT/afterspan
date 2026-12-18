import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pull } from '../scripts/pull.mjs'
import { maxBytes } from '../site/core/records.mjs'
import { decode, normalize } from '../site/core/evidence.mjs'

const query = '{service_name="orders"} |= "queued & sent"'
const start = '2026-01-01T14:32:00Z'
const end = '2026-01-01T14:33:00.456Z'
const args = (provider = 'loki') => [provider, '--query', query, '--start', start, '--end', end]
const env = { AFTERSPAN_URL: 'https://logs.example.invalid/team/', AFTERSPAN_TOKEN: 'sample-redacted-token' }
const loki = {
  status: 'success',
  data: {
    resultType: 'streams',
    result: [
      {
        stream: { service_name: 'orders', level: 'warn' },
        values: [['1767277925000000000', 'Order queued', { trace_id: 'local-trace' }]],
      },
    ],
  },
}
const cube = {
  _time: '2026-01-01T14:32:05.123456789Z',
  _msg: 'Queued',
  'service.name': 'orders',
  trace_id: 't-1',
}
const ndjson = JSON.stringify(cube) + '\n'
const mockLoki = async () => Response.json(loki)

test('Loki uses a range GET with bounded forward results and optional Cloud Basic credentials', async () => {
  let sent
  const result = await pull(
    [...args(), '--limit', '1'],
    { ...env, AFTERSPAN_USER: '123' },
    async (url, init) => {
      sent = { url, init }
      return mockLoki()
    },
  )
  assert.equal(sent.url.pathname, '/team/loki/api/v1/query_range')
  assert.deepEqual(Object.fromEntries(sent.url.searchParams), {
    query,
    start,
    end,
    limit: '1',
    direction: 'forward',
  })
  assert.equal(sent.init.method, 'GET')
  assert.equal(sent.init.redirect, 'error')
  assert.ok(sent.init.signal instanceof AbortSignal)
  assert.equal(
    sent.init.headers.authorization,
    'Basic ' + Buffer.from('123:' + env.AFTERSPAN_TOKEN).toString('base64'),
  )
  assert.deepEqual(JSON.parse(result.output), loki)
  assert.equal(result.capped, true)
})

test('CubeAPM sends form data to its query API, with optional gateway Bearer auth', async () => {
  let sent
  const result = await pull(args('cubeapm'), env, async (url, init) => {
    sent = { url, init }
    return new Response(ndjson + '\r\n' + ndjson)
  })
  assert.equal(sent.url.href, 'https://logs.example.invalid/team/api/logs/select/logsql/query')
  assert.equal(sent.init.method, 'POST')
  assert.equal(sent.init.redirect, 'error')
  assert.equal(sent.init.headers.authorization, 'Bearer ' + env.AFTERSPAN_TOKEN)
  assert.equal(sent.init.headers['content-type'], 'application/x-www-form-urlencoded')
  assert.deepEqual(Object.fromEntries(new URLSearchParams(sent.init.body)), {
    query,
    start,
    end,
    limit: '1000',
  })
  assert.deepEqual(result, { output: ndjson + ndjson, capped: false })
})

test('invalid input, unsafe transports and ambiguous credentials fail before any request', async () => {
  let calls = 0
  const send = async () => {
    calls++
    return mockLoki()
  }
  for (const base of [
    'http://logs.invalid',
    'http://127.0.0.1',
    'https://name:pass@example.invalid',
    'file:///tmp',
    'https://example.invalid?q=abc',
    'https://example.invalid/#frag',
    'bad',
    '',
  ]) {
    await assert.rejects(pull(args(), { ...env, AFTERSPAN_URL: base }, send))
  }
  for (const argv of [
    args('unknown'),
    args().slice(0, -2),
    [...args(), '--limit', '0'],
    [...args(), '--limit', '10001'],
    [...args(), '--extra', 'private-marker'],
    [...args(), '--query', query],
    args().map((v) => (v === start ? end : v)),
    args().map((v) => (v === start ? '2025-02-30T12:00:00Z' : v)),
    args().map((v) => (v === query ? env.AFTERSPAN_TOKEN : v)),
  ]) {
    await assert.rejects(pull(argv, env, send))
  }
  await assert.rejects(pull(args(), { ...env, NODE_TLS_REJECT_UNAUTHORIZED: '0' }, send))
  await assert.rejects(pull(args('cubeapm'), { ...env, AFTERSPAN_USER: 'x' }, send))
  await assert.rejects(pull(args(), { ...env, AFTERSPAN_TOKEN: 'a\nb' }, send))
  assert.equal(calls, 0)
})

test('malformed, partial and oversize responses cannot emit a partial file or secrets', async () => {
  for (const response of [
    Response.json({ status: 'success', data: { resultType: 'matrix', result: [] } }),
    Response.json({ ...loki, warnings: ['private-marker'] }),
    Response.json({ status: 'error', error: 'private-marker' }),
    Response.json({ status: 'success', data: { resultType: 'streams', result: [] } }),
    new Response('private-marker', { status: 401 }),
    new Response(JSON.stringify(loki), { status: 206 }),
    new Response(JSON.stringify(loki).replace('Order queued', env.AFTERSPAN_TOKEN)),
    new Response('x'.repeat(maxBytes + 1)),
    new Response('private-marker'),
    new Response(new Uint8Array([255])),
  ]) {
    await assert.rejects(
      pull(args(), env, async () => response),
      (error) => !/private-marker|sample-redacted-token/.test(error.message),
    )
  }
  for (const text of [ndjson + 'invalid', ndjson + ndjson, '', '{}', '{"_time":"x","_msg":"ok"}']) {
    await assert.rejects(pull([...args('cubeapm'), '--limit', '1'], env, async () => new Response(text)))
  }
  await assert.rejects(
    pull(args(), env, async () => {
      throw new Error('private-marker')
    }),
    (error) => !error.message.includes('private-marker'),
  )
})

test('CLI writes only data to stdout, warns on caps and refuses redirects on loopback', async (t) => {
  const paths = []
  const server = createServer((req, res) => {
    paths.push(req.url)
    if (req.url.startsWith('/redirect/')) {
      res.writeHead(307, { location: '/private-marker' })
      res.end()
    } else if (req.url.startsWith('/invalid/')) {
      res.end(ndjson + 'private-marker')
    } else res.end(ndjson)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const run = (path) =>
    promisify(execFile)(process.execPath, ['scripts/pull.mjs', ...args('cubeapm'), '--limit', '1'], {
      cwd: new URL('../', import.meta.url),
      env: { AFTERSPAN_URL: 'http://127.0.0.1:' + server.address().port + path },
      timeout: 10000,
    })
  const result = await run('')
  assert.equal(result.stdout, ndjson)
  assert.match(result.stderr, /limit reached/i)
  for (const path of ['/redirect', '/invalid']) {
    await assert.rejects(
      run(path),
      (error) =>
        error.code === 1 &&
        error.stdout === '' &&
        error.stderr &&
        !/private-marker|127\.0\.0\.1/.test(error.stderr),
    )
  }
  assert.equal(paths.length, 3)
})

test('captured provider records retain join keys and large offsets in the evidence reader', async () => {
  const line = JSON.stringify({ stage: 'consumer', event_id: 'evt-42', offset: '9007199254740993' })
  const payload = structuredClone(loki)
  payload.data.result[0].values[0][1] = line
  const a = await pull(args(), env, async () => Response.json(payload))
  const b = await pull(args('cubeapm'), env, async () => Response.json({ ...cube, _msg: line }))
  for (const result of [a, b]) {
    const [row] = normalize(decode(result.output).rows)
    assert.equal(row.stage, 'consumer')
    assert.equal(row.eventId, 'evt-42')
    assert.equal(row.offset, '9007199254740993')
    assert.equal(row.service, 'orders')
    assert.ok(Number.isSafeInteger(row.time))
  }
})

const ddEnv = {
  ...env, // A generic gateway and bearer must never override the Datadog origin or credentials.
  AFTERSPAN_DD_SITE: 'datadoghq.eu',
  AFTERSPAN_DD_API_KEY: 'demo-api-only',
  AFTERSPAN_DD_APP_KEY: 'demo-app-only',
}
const ddLog = {
  id: 'log-id-only',
  attributes: {
    timestamp: start,
    service: 'orders',
    status: 'warning',
    message: 'Order committed',
    attributes: {
      event_id: 'evt-18',
      stage: 'sink',
      effect_id: 'pick-17',
      dd: { trace_id: 'request-18' },
      offset: '9007199254740993',
      unrelated: 'omit-me',
    },
  },
}

test('Datadog uses the chosen site, omits unrelated fields and never follows a server-provided cursor URL', async () => {
  const calls = []
  const result = await pull(args('datadog'), ddEnv, async (url, init) => {
    calls.push({ url, init })
    return Response.json({
      data: [ddLog],
      meta: { status: 'done', page: { after: 'cursor' } },
      links: { next: 'https://unused.invalid/logs' },
    })
  })
  assert.equal(calls.length, 1)
  const { url, init } = calls[0]
  assert.equal(url.href, 'https://api.datadoghq.eu/api/v2/logs/events/search')
  assert.equal(init.method, 'POST')
  assert.equal(init.redirect, 'error')
  assert.equal(init.headers['DD-API-KEY'], ddEnv.AFTERSPAN_DD_API_KEY)
  assert.equal(init.headers['DD-APPLICATION-KEY'], ddEnv.AFTERSPAN_DD_APP_KEY)
  assert.equal(init.headers.authorization, undefined)
  assert.deepEqual(JSON.parse(init.body), {
    filter: { from: start, to: end, query },
    sort: 'timestamp',
    page: { limit: 1000 },
  })
  assert.equal(result.capped, true)
  const [row] = normalize(decode(result.output).rows)
  assert.deepEqual(row, {
    time: Date.parse(start),
    service: 'orders',
    stage: 'sink',
    eventId: 'evt-18',
    effectId: 'pick-17',
    traceId: 'request-18',
    offset: '9007199254740993',
  })
  assert.equal(JSON.parse(result.output).level, 'warn')
  assert.doesNotMatch(result.output, /omit-me|log-id-only|cursor|unused\.invalid/)
})

test('Datadog requires explicit region and separate keys before making a request', async () => {
  let calls = 0
  for (const invalid of [
    { AFTERSPAN_DD_SITE: undefined },
    { AFTERSPAN_DD_SITE: 'datadoghq.com.example.invalid' },
    { AFTERSPAN_DD_SITE: 'https://api.datadoghq.com' },
    { AFTERSPAN_DD_API_KEY: '' },
    { AFTERSPAN_DD_APP_KEY: 'header\ninjection' },
    { AFTERSPAN_DD_APP_KEY: 'orders' },
  ]) {
    await assert.rejects(
      pull(args('datadog'), { ...ddEnv, ...invalid }, async () => {
        calls++
      }),
    )
  }
  assert.equal(calls, 0)
})

test('Datadog refuses timeouts, warnings, unsafe integer IDs and reflected credentials', async () => {
  for (const body of [
    { meta: { status: 'timeout' } },
    { meta: { warnings: [{ detail: 'private-marker' }] } },
    { data: [{ attributes: { ...ddLog.attributes, attributes: { event_id: 9007199254740992 } } }] },
    { data: [{ attributes: { ...ddLog.attributes, message: ddEnv.AFTERSPAN_DD_APP_KEY } }] },
    { data: [{ attributes: { ...ddLog.attributes, message: ddEnv.AFTERSPAN_DD_API_KEY } }] },
  ]) {
    await assert.rejects(
      pull(args('datadog'), ddEnv, async () => Response.json({ data: [ddLog], ...body })),
      (e) => !/private-marker|demo-api-only|demo-app-only/.test(e.message),
    )
  }
  const result = await pull(args('datadog'), ddEnv, async () =>
    Response.json({ data: [{ id: 'log-id-only', attributes: { timestamp: start, message: 'health' } }] }),
  )
  assert.deepEqual(JSON.parse(result.output), {
    time: start,
    service: 'unknown',
    level: 'info',
    message: 'health',
  })
})
