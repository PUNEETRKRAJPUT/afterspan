import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { modelInput, draftQuestions } from '../scripts/briefing.mjs'
import { review } from '../site/core/review.mjs'
import { triage } from '../site/core/triage.mjs'
import { sample, baseline } from '../site/security/sample.mjs'
const report = review(sample, baseline)
const input = modelInput(report, triage(report).totals)
const env = { AFTERSPAN_MODEL: 'fixture-model', OPENAI_API_KEY: 'fake_private_key' }
const answer = (content) => Response.json({ choices: [{ message: { content } }] })

test('AI preview is offline, bounded to numeric aggregate fields and omits source identifiers', () => {
  assert.equal(input.flaggedPositions.review, 7)
  assert.equal(input.positions.expected, 9)
  assert.equal(input.changes.inconclusive, 3)
  assert.ok(Object.values(input).every((group) => Object.values(group).every(Number.isSafeInteger)))
  assert.equal(modelInput(review(sample), triage(review(sample)).totals).changes, undefined)
  assert.throws(() =>
    modelInput({ ...report, totals: { ...report.totals, open: 'secret' } }, triage(report).totals),
  )
  const result = command('--preview-ai')
  assert.equal(result.status, 0)
  assert.deepEqual(JSON.parse(result.stdout), input)
})
test('local draft uses fixed loopback endpoint and never forwards a hosted API key', async () => {
  let calls = 0
  const output = await draftQuestions(input, 'local', false, env, async (url, config) => {
    calls++
    assert.equal(url, 'http://127.0.0.1:11434/v1/chat/completions')
    assert.equal(config.redirect, 'error')
    assert.ok(!JSON.stringify(config).includes(env.OPENAI_API_KEY))
    assert.deepEqual(JSON.parse(JSON.parse(config.body).messages[1].content), input)
    return answer('Which team owns the report?\n# untrusted output')
  })
  assert.match(output, /\n    # untrusted/)
  assert.equal(calls, 1)
})
test('a model and a key alone never enable a hosted call', async () => {
  let calls = 0
  const reject = () => {
    calls++
    throw Error()
  }
  await assert.rejects(draftQuestions(input, 'openai', false, env, reject))
  await assert.rejects(draftQuestions(input, 'local', true, env, reject))
  await assert.rejects(draftQuestions(input, 'openai', true, { ...env, OPENAI_API_KEY: '' }, reject))
  await assert.rejects(
    draftQuestions(input, 'local', false, { ...env, AFTERSPAN_MODEL: 'model:cloud' }, reject),
  )
  await assert.rejects(
    draftQuestions(input, 'openai', true, { ...env, NODE_TLS_REJECT_UNAUTHORIZED: '0' }, reject),
  )
  await assert.rejects(draftQuestions(input, 'external', true, env, reject))
  assert.equal(calls, 0)
})
test('explicit hosted draft sends exactly the preview, no paths, rules or raw findings', async () => {
  await draftQuestions(input, 'openai', true, env, async (url, config) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions')
    assert.equal(config.redirect, 'error')
    const data = JSON.parse(config.body)
    assert.equal(data.store, false)
    assert.equal(config.headers.authorization, 'Bearer ' + env.OPENAI_API_KEY)
    assert.deepEqual(JSON.parse(data.messages[1].content), input)
    assert.doesNotMatch(config.body, /order-api|aws-live|GHSA|invoice-worker|Checkout|fake_private/)
    return answer('How many owners need to follow up?')
  })
})
test('provider failures, control characters, links and large or malformed outputs are withheld', async () => {
  for (const fn of [
    () => {
      throw Error('fake_private')
    },
    () => new Response('fake_private', { status: 403 }),
    () => answer(env.OPENAI_API_KEY),
    () => answer('\x1b[31m'),
    () => answer('https://example.test'),
    () => answer('x'.repeat(70000)),
    () => answer({}),
    () => answer(null),
  ])
    await assert.rejects(
      draftQuestions(input, 'openai', true, env, fn),
      /^Error: Could not obtain a usable AI draft/,
    )
})
function command(...extra) {
  return spawnSync(
    process.execPath,
    [
      'cli.mjs',
      'security',
      'site/security/sample.json',
      '--baseline',
      'site/security/baseline.json',
      ...extra,
    ],
    { encoding: 'utf8', env: {} },
  )
}
test('offline brief honors privacy and strict gating, rejects ambiguous AI flags', () => {
  const brief = command('--brief', '--strict')
  assert.equal(brief.status, 2)
  assert.match(brief.stdout, /case-1/)
  assert.doesNotMatch(brief.stdout, /order-api|aws-live|GHSA/)
  assert.match(command('--brief', '--details').stdout, /order-api/)
  for (const args of [
    ['--brief', '--ai', 'openai'],
    ['--brief', '--send-counts'],
    ['--details', '--preview-ai'],
    ['--brief', '--details', '--ai', 'local'],
    ['--strict', '--strict'],
  ]) {
    const r = command(...args)
    assert.equal(r.status, 1)
    assert.equal(r.stdout, '')
  }
})
