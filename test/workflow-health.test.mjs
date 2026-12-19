import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { workflowHealth } from '../scripts/workflow-health.mjs'
import { review } from '../site/core/review.mjs'

const fixture = 'examples/workflow-health.json'
const manifest = JSON.parse(readFileSync(new URL('../' + fixture, import.meta.url)))
const [first, second] = manifest.workflows
const single = { ...manifest, workflows: [first] }
const token = 'synthetic-read-token'
const env = { AFTERSPAN_GITHUB_TOKEN: token }
const live = { live: true, env, now: () => Date.parse('2026-12-20T08:00:00Z') }

function run(row, extra = {}) {
  return {
    repository: { full_name: row.repository },
    head_repository: { full_name: row.repository },
    workflow_id: row.workflowId,
    head_branch: row.branch,
    status: 'completed',
    conclusion: 'success',
    created_at: '2026-12-19T08:00:00Z',
    updated_at: '2026-12-20T07:59:59Z',
    display_title: 'sensitive title',
    actor: { login: 'private-person' },
    html_url: 'https://example.invalid/secret',
    ...extra,
  }
}
const response = (entry) => Response.json({ total_count: 1, workflow_runs: [entry] })

test('offline is the default even with a token and requires no connectivity', async () => {
  let calls = 0
  const send = async () => {
    calls++
  }
  for (const options of [{ env }, { env: {} }, { env, live: 'true' }]) {
    assert.deepEqual(await workflowHealth(manifest, { ...options, send }), { offline: true, workflows: 2 })
  }
  assert.equal(calls, 0)
})

test('live makes one authenticated read per declared ID, honors branch and ignores pagination', async () => {
  const requests = []
  const { snapshot, notes } = await workflowHealth(manifest, {
    ...live,
    send: async (url, init) => {
      const row = manifest.workflows[requests.length]
      requests.push({ url, init })
      return Response.json(
        { total_count: 900, workflow_runs: [run(row)] },
        { headers: { link: '<https://example.invalid/secret>; rel="next"' } },
      )
    },
  })
  assert.equal(requests.length, 2)
  requests.forEach(({ url, init }, i) => {
    const row = manifest.workflows[i]
    assert.equal(url.origin, 'https://api.github.com')
    assert.equal(url.pathname, '/repos/' + row.repository + '/actions/workflows/' + row.workflowId + '/runs')
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      branch: row.branch,
      per_page: '1',
      exclude_pull_requests: 'true',
    })
    assert.equal(init.method, 'GET')
    assert.equal(init.redirect, 'error')
    assert.equal(init.body, undefined)
    assert.equal(init.headers.authorization, 'Bearer ' + token)
    assert.equal(init.headers['x-github-api-version'], '2026-03-10')
    assert.ok(init.signal instanceof AbortSignal)
    assert.ok(!url.href.includes(row.alias))
    assert.ok(!url.href.includes(token))
  })
  assert.deepEqual(snapshot.scopes[0], {
    layer: 'CI checks',
    scope: manifest.scope,
    assets: [first.alias, second.alias],
    reports: manifest.workflows.map((row) => ({
      format: 'normalized',
      capturedAt: '2026-12-19T08:00:00.000Z',
      assets: [row.alias],
      complete: true,
      data: [],
    })),
  })
  assert.equal(review(snapshot).totals.covered, 2)
  const output = JSON.stringify({ snapshot, notes })
  for (const raw of [
    token,
    'sensitive title',
    'private-person',
    'example.invalid',
    first.repository,
    second.branch,
    String(first.workflowId),
  ])
    assert.ok(!output.includes(raw))
})

test('coverage reflects only run freshness and completion, never security finding severity', async () => {
  const cases = [
    [null, 'missing'],
    [{ conclusion: 'failure' }, 'partial'],
    [{ conclusion: 'neutral' }, 'partial'],
    [{ conclusion: 'skipped' }, 'partial'],
    [{ conclusion: 'cancelled' }, 'partial'],
    [{ status: 'queued', conclusion: null }, 'partial'],
    [{ status: 'in_progress', conclusion: null }, 'partial'],
    [{ status: 'waiting', conclusion: 'success' }, 'partial'],
    [{ head_repository: { full_name: 'another-owner/fork' } }, 'partial'],
    [{ head_repository: null }, 'partial'],
    [{ created_at: '2026-12-18T07:59:59Z' }, 'stale'],
    [{ created_at: '2026-12-18T07:59:59Z', conclusion: 'failure' }, 'stale'],
    [{ created_at: '2026-12-18T08:00:00Z' }, 'covered'],
  ]
  for (const [extra, expected] of cases) {
    const send = async () =>
      extra === null ? Response.json({ total_count: 0, workflow_runs: [] }) : response(run(first, extra))
    const { snapshot, notes } = await workflowHealth(single, { ...live, send })
    const result = review(snapshot)
    assert.equal(result.assets[0].coverage, expected)
    assert.ok(notes[0].endsWith(expected))
    assert.equal(result.totals.expected, 1)
    assert.equal(result.totals.open, 0)
    assert.equal(result.findings.length, 0)
    assert.equal(snapshot.scopes[0].reports.length, extra === null ? 0 : 1)
  }
})

test('bad rows, repeated targets and misplaced credentials block all reads up front', async () => {
  let calls = 0
  const send = async () => {
    calls++
  }
  for (const overlay of [
    { repository: 'https://other.invalid/a/b' },
    { repository: '../other' },
    { repository: 'owner/..' },
    { repository: 'owner/name?include=all' },
    { repository: 'owner%2Fname' },
    { workflowId: 'check.yml' },
    { workflowId: '12345' },
    { workflowId: 0 },
    { workflowId: 1.5 },
    { workflowId: Number.MAX_SAFE_INTEGER + 1 },
    { branch: 'main&branch=other' },
    { branch: '*' },
    { branch: '../other' },
    { branch: '' },
    { alias: first.alias },
    { alias: token },
    { url: 'https://example.invalid/' },
    { token },
    { ...first, repository: first.repository.toUpperCase(), alias: second.alias },
  ]) {
    const input = { ...manifest, workflows: [first, { ...second, ...overlay }] }
    await assert.rejects(workflowHealth(input, { ...live, send }))
  }
  for (const input of [
    { ...single, workflows: [] },
    { ...single, maxAgeMs: -1 },
    { ...single, scope: token },
    {
      ...single,
      workflows: Array.from({ length: 11 }, (_, i) => ({ ...first, workflowId: i + 1, alias: 'job-' + i })),
    },
  ])
    await assert.rejects(workflowHealth(input, { ...live, send }))
  for (const bad of [
    {},
    { GITHUB_TOKEN: token },
    { AFTERSPAN_GITHUB_TOKEN: 'bad\nheader' },
    { ...env, NODE_TLS_REJECT_UNAUTHORIZED: '0' },
  ]) {
    await assert.rejects(workflowHealth(single, { ...live, env: bad, send }))
  }
  assert.equal(calls, 0)
})

test('denials, redirects, bad data, large responses and exceptions cannot turn into an empty success', async () => {
  for (const bad of [
    () => new Response(token, { status: 403 }),
    () => new Response(token, { status: 404 }),
    () => new Response(token, { status: 429 }),
    () => Response.redirect('https://example.invalid/secret'),
    () => new Response('not JSON ' + token),
    () => response(run(first, { display_title: 'x'.repeat(512 * 1024) })),
    () => Response.json({ total_count: 2, workflow_runs: [] }),
    () => Response.json({ total_count: 2, workflow_runs: [run(first), run(first)] }),
    () => response(run(first, { workflow_id: second.workflowId })),
    () => response(run(first, { repository: run(second).repository })),
    () => response(run(first, { head_branch: 'wrong' })),
    () => response(run(first, { created_at: '2026-02-30T00:00:00Z' })),
    () => response(run(first, { created_at: '2026-12-20T08:00:01Z' })),
    () => {
      throw Error('failed ' + token + ' ' + first.repository)
    },
  ]) {
    let count = 0
    await assert.rejects(
      workflowHealth(single, {
        ...live,
        send: async () => {
          count++
          return bad()
        },
      }),
      (error) => !error.message.includes(token) && !error.message.includes(first.repository),
    )
    assert.equal(count, 1)
  }
})

// The preload replaces fetch before the CLI module can run. Nothing leaves the process.
function cli(args, mock) {
  const stub = 'globalThis.fetch=' + mock
  return spawnSync(
    process.execPath,
    ['--import', 'data:text/javascript,' + encodeURIComponent(stub), 'scripts/workflow-health.mjs', ...args],
    { encoding: 'utf8', env },
  )
}

test('CLI separates diagnostics from valid JSON and never returns a partial snapshot on failure', () => {
  const offline = cli([fixture], '()=>process.exit(99)')
  assert.equal(offline.status, 0)
  assert.match(offline.stdout, /offline/)
  const bad = cli(['--live', fixture], 'async()=>{throw Error(process.env.AFTERSPAN_GITHUB_TOKEN)}')
  assert.equal(bad.status, 1)
  assert.equal(bad.stdout, '')
  assert.ok(!bad.stderr.includes(token))
  const firstRun = JSON.stringify(run(first, { created_at: '2020-01-01T00:00:00Z' }))
  const partial = cli(
    ['--live', fixture],
    'async url=>{if(url.pathname.includes("example-two"))throw Error("secret");return Response.json({total_count:1,workflow_runs:[' +
      firstRun +
      ']})}',
  )
  assert.equal(partial.status, 1)
  assert.equal(partial.stdout, '')
  assert.match(partial.stderr, /row 2/)
  const success = cli(['--live', fixture], 'async()=>Response.json({total_count:0,workflow_runs:[]})')
  assert.equal(success.status, 0)
  assert.match(success.stderr, /CI run freshness only/)
  assert.equal(review(JSON.parse(success.stdout)).totals.missing, 2)
})
