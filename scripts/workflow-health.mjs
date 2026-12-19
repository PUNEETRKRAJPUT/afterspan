#!/usr/bin/env node
import { readFileSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { timeMs } from '../site/core/evidence.mjs'
import { posture } from '../site/core/posture.mjs'

const usage = 'node scripts/workflow-health.mjs [--live] MANIFEST.json'
const limit = 10
const bytes = 512 * 1024
const text = (x) => typeof x === 'string'
const fields = (value, keys) =>
  value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key))

function validate(manifest) {
  if (
    !fields(manifest, ['scope', 'maxAgeMs', 'workflows']) ||
    !Array.isArray(manifest.workflows) ||
    !manifest.workflows.length ||
    manifest.workflows.length > limit
  )
    throw Error('Provide scope, maxAgeMs and 1–10 workflow entries.')
  const targets = new Set()
  for (const [index, row] of manifest.workflows.entries()) {
    const invalid = Error(
      'Check repository, numeric workflowId, branch and alias in row ' + (index + 1) + '.',
    )
    if (!fields(row, ['repository', 'workflowId', 'branch', 'alias'])) throw invalid
    const { repository, workflowId, branch } = row
    if (
      !text(repository) ||
      !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(repository) ||
      /\/(?:\.|\.\.)$|\.git$/i.test(repository) ||
      !Number.isSafeInteger(workflowId) ||
      workflowId <= 0 ||
      !text(branch) ||
      branch.length > 200 ||
      branch.startsWith('refs/') ||
      branch.includes('..') ||
      !branch
        .split('/')
        .every((part) => /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(part) && !/\.$|\.lock$/.test(part))
    )
      throw invalid
    const target = [repository.toLowerCase(), workflowId, branch].join(':')
    if (targets.has(target)) throw Error('List each repository, workflow and branch only once.')
    targets.add(target)
  }
  const scope = {
    scope: manifest.scope,
    layer: 'CI checks',
    assets: manifest.workflows.map((row) => row.alias),
    reports: [],
  }
  // Apply the existing alias, uniqueness and age rules before the first request.
  posture({ asOf: 0, maxAgeMs: manifest.maxAgeMs, scopes: [scope] })
  return scope
}

async function readBody(response) {
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > bytes) throw Error()
    chunks.push(chunk)
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
}

async function latest(row, token, send, signal) {
  const { repository, workflowId, branch, alias } = row
  const url = new URL(
    'https://api.github.com/repos/' + repository + '/actions/workflows/' + workflowId + '/runs',
  )
  url.search = new URLSearchParams({ branch, per_page: '1', exclude_pull_requests: 'true' })
  const response = await send(url, {
    method: 'GET',
    redirect: 'error',
    signal,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: 'Bearer ' + token,
      'x-github-api-version': '2026-03-10',
      'user-agent': 'Afterspan-workflow-health',
    },
  })
  if (response.status !== 200 || response.redirected || (response.url && response.url !== url.href)) {
    await response.body?.cancel()
    throw Error()
  }
  const { total_count: count, workflow_runs: runs } = await readBody(response)
  if (!Array.isArray(runs) || !Number.isSafeInteger(count) || count < 0 || runs.length !== Math.min(1, count))
    throw Error()
  if (!runs.length) return { state: 'no run' }
  const run = runs[0]
  if (
    run.workflow_id !== workflowId ||
    run.head_branch !== branch ||
    run.repository?.full_name?.toLowerCase() !== repository.toLowerCase() ||
    !text(run.created_at) ||
    !/^\d{4}-\d\d-\d\dT/.test(run.created_at) ||
    !text(run.status) ||
    !run.status ||
    (run.conclusion !== null && !text(run.conclusion))
  )
    throw Error()

  // A branch name alone can also match a pull request from a fork.
  const sameHead = run.head_repository?.full_name?.toLowerCase() === repository.toLowerCase()
  const completed = run.status === 'completed'
  const success = sameHead && completed && run.conclusion === 'success'
  return {
    state: !sameHead
      ? 'unverified head repository'
      : !completed
        ? 'unfinished'
        : success
          ? 'success'
          : 'unsuccessful',
    report: {
      format: 'normalized',
      capturedAt: new Date(timeMs(run.created_at)).toISOString(),
      assets: [alias],
      complete: success,
      data: [],
    },
  }
}

// A connector run is explicit even when a token is already present in the environment.
export async function workflowHealth(
  manifest,
  { live = false, env = process.env, send = fetch, now = Date.now } = {},
) {
  const scope = validate(manifest)
  if (live !== true) return { offline: true, workflows: scope.assets.length }
  const token = env.AFTERSPAN_GITHUB_TOKEN
  if (!text(token) || !/^[A-Za-z0-9._-]{1,512}$/.test(token) || JSON.stringify(manifest).includes(token))
    throw Error('Set AFTERSPAN_GITHUB_TOKEN separately from the manifest.')
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw Error('Enable TLS certificate verification.')
  const deadline = AbortSignal.timeout(30000)
  const states = []
  for (const [index, row] of manifest.workflows.entries()) {
    try {
      deadline.throwIfAborted()
      const { report, state } = await latest(
        row,
        token,
        send,
        AbortSignal.any([deadline, AbortSignal.timeout(8000)]),
      )
      if (report) scope.reports.push(report)
      states.push(state)
    } catch {
      // Never reflect the URL, token, response or an underlying fetch error.
      throw Error(
        'Cannot verify workflow row ' + (index + 1) + '. Check access, identifiers and API availability.',
      )
    }
  }
  const snapshot = { asOf: new Date(now()).toISOString(), maxAgeMs: manifest.maxAgeMs, scopes: [scope] }
  const { scopes } = posture(snapshot)
  const notes = scopes[0].assets.map(
    ({ coverage }, i) => 'Row ' + (i + 1) + ' · ' + states[i] + ' · ' + coverage,
  )
  return { snapshot, notes }
}

function readManifest(path) {
  try {
    const file = statSync(path)
    if (file.isFile() && file.size <= 16384)
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)))
  } catch {}
  throw Error('Use a readable UTF-8 JSON manifest up to 16 KiB.')
}

async function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage + '\nOffline validation by default. See docs/workflow-health.md before using --live.')
    return
  }
  const live = args[0] === '--live'
  if (args.length !== (live ? 2 : 1) || args.at(-1).startsWith('-')) throw Error(usage)
  const result = await workflowHealth(readManifest(args.at(-1)), { live })
  if (result.offline) {
    console.log(
      'Validated ' + result.workflows + ' workflow entries offline. No requests sent or coverage measured.',
    )
    return
  }
  console.error('CI run freshness only. No findings or job results were read.')
  for (const note of result.notes) console.error(note)
  console.log(JSON.stringify(result.snapshot, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
