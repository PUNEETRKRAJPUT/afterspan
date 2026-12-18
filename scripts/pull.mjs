#!/usr/bin/env node
import { pathToFileURL } from 'node:url'
import { maxBytes, maxRows } from '../site/core/records.mjs'

const usage = 'node scripts/pull.mjs loki|cubeapm|datadog --query EXPR --start TIME --end TIME [--limit ROWS]'
const invalid = 'Invalid log response. Check the provider and use a log query instead of an aggregation.'
const tooLarge = 'Snapshot exceeds 8 MiB. Narrow the query or time range.'
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const hasText = (value) => typeof value === 'string' && value.trim().length > 0

// Only these fixed diagnostics may cross the CLI boundary.
class InputError extends Error {}
function requireInput(condition, reason = invalid) {
  if (!condition) throw new InputError(reason)
}

function time(value) {
  if (typeof value !== 'string') return NaN
  const match = /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.exec(
    value,
  )
  if (!match || !Number.isFinite(Date.parse(value))) return NaN
  if (new Date(match[1]).toISOString().slice(0, 10) !== match[1]) return NaN
  return Date.parse(value)
}

// No default region, custom host, arbitrary URL, or provider-supplied pagination URL.
const datadogSites = new Set([
  'datadoghq.com',
  'us3.datadoghq.com',
  'us5.datadoghq.com',
  'datadoghq.eu',
  'ap1.datadoghq.com',
  'ap2.datadoghq.com',
  'uk1.datadoghq.com',
  'ddog-gov.com',
  'us2.ddog-gov.com',
])

function datadogRequest(env, query, start, end, limit) {
  const { AFTERSPAN_DD_SITE: site, AFTERSPAN_DD_API_KEY: api, AFTERSPAN_DD_APP_KEY: app } = env
  requireInput(datadogSites.has(site), 'Set AFTERSPAN_DD_SITE to a supported Datadog site parameter.')
  const secrets = [api, app]
  requireInput(
    secrets.every((key) => hasText(key) && /^[a-zA-Z0-9._-]+$/.test(key) && !query.includes(key)),
    'Set AFTERSPAN_DD_API_KEY and AFTERSPAN_DD_APP_KEY separately from the query.',
  )
  return {
    url: new URL('https://api.' + site + '/api/v2/logs/events/search'),
    init: {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'DD-API-KEY': api,
        'DD-APPLICATION-KEY': app,
      },
      body: JSON.stringify({ filter: { query, from: start, to: end }, sort: 'timestamp', page: { limit } }),
    },
    datadog: true,
    limit,
    secrets,
  }
}

// Datadog data[].id identifies a log entry, not a business event.
function datadogRow(entry) {
  const a = entry?.attributes
  requireInput(isObject(a) && time(a.timestamp) >= 0 && hasText(a.message))
  const fields = a.attributes ?? {}
  requireInput(isObject(fields))
  const raw = String(a.status ?? '').toLowerCase()
  const level = ['emergency', 'alert', 'critical', 'error', 'err'].includes(raw)
    ? 'error'
    : ['warning', 'warn'].includes(raw)
      ? 'warn'
      : 'info'
  const row = {
    time: a.timestamp,
    service: hasText(a.service) ? a.service : 'unknown',
    level,
    message: a.message,
  }
  const allow = {
    eventId: fields.eventId ?? fields.event_id ?? fields['event.id'] ?? fields.event?.id,
    traceId: fields.traceId ?? fields.trace_id ?? fields['dd.trace_id'] ?? fields.dd?.trace_id,
    stage: fields.stage ?? fields['afterspan.stage'] ?? fields.afterspan?.stage,
    key: fields.key ?? fields.aggregateid ?? fields.aggregate_id,
    version: fields.version ?? fields.entity_version,
    effectId: fields.effectId ?? fields.effect_id,
    digest: fields.digest ?? fields.state_digest,
    topic: fields.topic,
    partition: fields.partition,
    offset: fields.offset,
  }
  for (const [key, value] of Object.entries(allow)) {
    if (value === undefined || value === null || value === '') continue
    requireInput(
      hasText(value) || Number.isSafeInteger(value),
      'Use text or safe integers for Datadog identifiers and evidence fields.',
    )
    row[key] = String(value)
  }
  return JSON.stringify(row)
}

function request([provider, ...args], env) {
  const loki = provider === 'loki'
  requireInput(loki || provider === 'cubeapm' || provider === 'datadog', usage)
  const options = new Map()
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i]
    requireInput(['--start', '--end', '--query', '--limit'].includes(flag) && !options.has(flag), usage)
    requireInput(hasText(args[i + 1]), usage)
    options.set(flag, args[i + 1])
  }
  const query = options.get('--query')
  requireInput(query, usage)
  const start = options.get('--start')
  const end = options.get('--end')
  requireInput(
    time(start) >= 0 && time(start) < time(end),
    'Use RFC 3339 timestamps including a timezone, with start before end by at least one millisecond.',
  )
  const limit = options.get('--limit') ?? '1000'
  requireInput(
    /^[1-9]\d{0,4}$/.test(limit) && Number(limit) <= maxRows,
    'Limit must be an integer from 1 to 10000.',
  )

  requireInput(env.NODE_TLS_REJECT_UNAUTHORIZED !== '0', 'Enable TLS certificate verification.')
  if (provider === 'datadog') return datadogRequest(env, query, start, end, Number(limit))
  const { AFTERSPAN_URL: base, AFTERSPAN_TOKEN: token, AFTERSPAN_USER: user } = env
  const unsafe = 'Set AFTERSPAN_URL to a trusted HTTPS base URL without credentials, query or fragment.'
  requireInput(
    hasText(base) && /^https?:\/\/[^/]/i.test(base) && URL.canParse(base) && !/[?#@\\\s]/.test(base),
    unsafe,
  )
  const url = new URL(base)
  const loopback = url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname)
  requireInput(url.protocol === 'https:' || (loopback && !user && !token), unsafe)
  requireInput(
    !user || (loki && token && /^[\x21-\x39\x3b-\x7e]+$/.test(user)),
    'AFTERSPAN_USER requires Loki and an access token.',
  )
  const headers = { accept: loki ? 'application/json' : 'application/x-ndjson, application/json, text/plain' }
  const secrets = []
  if (token) {
    requireInput(
      /^[A-Za-z0-9._~+\/=\-]+$/.test(token) && !query.includes(token) && !base.includes(token),
      'Check the token and keep credentials out of the URL and query.',
    )
    const encoded = user ? Buffer.from(user + ':' + token).toString('base64') : token
    headers.authorization = (user ? 'Basic ' : 'Bearer ') + encoded
    secrets.push(token, encoded)
  }

  url.pathname =
    url.pathname.replace(/\/+$/, '') + (loki ? '/loki/api/v1/query_range' : '/api/logs/select/logsql/query')
  const params = new URLSearchParams({ query, start, end, limit })
  const init = {
    method: loki ? 'GET' : 'POST',
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  }
  if (loki) {
    params.set('direction', 'forward')
    url.search = params.toString()
  } else {
    headers['content-type'] = 'application/x-www-form-urlencoded'
    init.body = params.toString()
  }
  return { url, init, loki, limit: Number(limit), secrets }
}

async function readBody(response) {
  if (response.status !== 200) {
    await response.body?.cancel()
    throw new InputError('Log query failed with HTTP ' + response.status + '. Check access and the query.')
  }
  requireInput(response.body, 'No results. Check the query and time range.')
  const chunks = []
  let size = 0
  // Content-Length can be missing or refer to the compressed transfer size.
  for await (const chunk of response.body) {
    size += chunk.byteLength
    requireInput(size <= maxBytes, tooLarge)
    chunks.push(chunk)
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
}

function snapshot(text, { loki, datadog, limit, secrets }) {
  let count = 0
  const countRow = () =>
    requireInput(++count <= limit, 'Provider exceeded the requested row limit. Narrow the query.')
  let result
  let more = false
  if (datadog) {
    const { data, meta, links, errors } = JSON.parse(text)
    requireInput(Array.isArray(data) && !errors?.length)
    requireInput(
      !meta?.warnings?.length && (meta?.status === undefined || meta.status === 'done'),
      'Datadog reported an incomplete query or warning. Narrow the query and retry.',
    )
    more = Boolean(meta?.page?.after || links?.next)
    result =
      data
        .map((entry) => {
          countRow()
          return datadogRow(entry)
        })
        .join('\n') + '\n'
  } else if (loki) {
    const { status, data, warnings } = JSON.parse(text)
    requireInput(status === 'success' && data?.resultType === 'streams' && Array.isArray(data.result))
    requireInput(
      !warnings?.length,
      'Loki returned warnings. Review the query in your provider before retrying.',
    )
    for (const series of data.result) {
      requireInput(isObject(series?.stream) && Array.isArray(series.values))
      for (const row of series.values) {
        countRow()
        requireInput(Array.isArray(row) && (row.length === 2 || (row.length === 3 && isObject(row[2]))))
        requireInput(typeof row[0] === 'string' && /^\d{1,20}$/.test(row[0]) && hasText(row[1]))
      }
    }
    result = JSON.stringify({ status, data: { resultType: 'streams', result: data.result } }) + '\n'
  } else {
    const lines = []
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      countRow()
      const row = JSON.parse(line)
      requireInput(isObject(row) && time(row._time) >= 0 && hasText(row._msg))
      lines.push(JSON.stringify(row))
    }
    result = lines.join('\n') + '\n'
  }
  requireInput(count, 'No results. Check the query and time range.')
  requireInput(Buffer.byteLength(result) <= maxBytes, tooLarge)
  requireInput(
    !secrets.some((secret) => result.includes(secret)),
    'Response contains the configured credential. Output withheld.',
  )
  return { output: result, capped: more || count === limit }
}

export async function pull(argv, env, fetcher = fetch) {
  try {
    const spec = request(argv, env)
    const body = await readBody(await fetcher(spec.url, spec.init))
    try {
      return snapshot(body, spec)
    } catch (error) {
      if (error instanceof InputError) throw error
      throw new InputError(invalid)
    }
  } catch (error) {
    if (error instanceof InputError) throw error
    throw new InputError('Could not read the log endpoint. Check connectivity, TLS, timeout and redirects.')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage)
  } else {
    try {
      const { output, capped } = await pull(args, process.env)
      if (capped) console.error('Page or row limit reached. The snapshot may be incomplete.')
      process.stdout.write(output)
    } catch (error) {
      console.error(error.message)
      process.exitCode = 1
    }
  }
}
