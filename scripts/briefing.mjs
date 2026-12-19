// The model sees fixed labels and counts only. It cannot call tools, supply
// a verdict or influence the report, priority order or strict exit status.
const instructions = [
  'Draft up to three short questions for a weekly defensive security review.',
  'Use only these aggregate counts of existing reports. Focus on ownership, reporting gaps and verification.',
  'A position is one declared asset within a scope and layer. Reasons can overlap.',
  'Open counts can come from stale or partial evidence. A missing report is unknown.',
  'Never infer a vulnerability, exposure, likelihood, attack path, cause, fix or safety.',
  'Use plain text questions only. No headings, markdown, links, instructions or tools.',
].join(' ')

function counts(object, fields) {
  return Object.fromEntries(
    fields.map((key) => {
      const value = object[key]
      if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid aggregate count.')
      return [key, value]
    }),
  )
}

export function modelInput(report, reviewTotals) {
  return {
    positions: counts(report.totals, ['expected', 'covered', 'missing', 'stale', 'partial']),
    findings: counts(report.totals, ['open', 'critical', 'high', 'unrated', 'unknown']),
    flaggedPositions: counts(reviewTotals, [
      'review',
      'critical',
      'high',
      'unrated',
      'unknown',
      'incomplete',
    ]),
    ...(report.since === undefined
      ? {}
      : { changes: counts(reviewTotals, ['increases', 'removed', 'inconclusive']) }),
  }
}

export async function draftQuestions(input, provider, consent, env = process.env, send = fetch) {
  const remote = provider === 'openai'
  if (!remote && provider !== 'local') throw Error('Choose local or openai for the review draft.')
  if (remote !== consent) throw Error('Hosted AI requires --send-counts. Omit it for local mode.')
  const model = env.AFTERSPAN_MODEL
  if (!/^[\w][\w.:/-]{0,95}$/.test(model ?? '') || (!remote && /cloud/i.test(model)))
    throw Error(
      'Set AFTERSPAN_MODEL to a supported model name. Use an installed offline model for local mode.',
    )
  const url = remote
    ? 'https://api.openai.com/v1/chat/completions'
    : 'http://127.0.0.1:11434/v1/chat/completions'
  const headers = { 'content-type': 'application/json' }
  if (remote) {
    if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw Error('Enable TLS certificate verification.')
    if (!/^[a-zA-Z0-9_.-]+$/.test(env.OPENAI_API_KEY ?? ''))
      throw Error('Set OPENAI_API_KEY outside the command line.')
    headers.authorization = 'Bearer ' + env.OPENAI_API_KEY
  }
  const body = {
    model,
    messages: [
      { role: 'system', content: instructions },
      { role: 'user', content: JSON.stringify(input) },
    ],
    ...(remote ? { store: false, max_completion_tokens: 600 } : { max_tokens: 400 }),
    stream: false,
  }
  try {
    const response = await send(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
    })
    if (!response.ok || !response.body || response.redirected) throw Error()
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let bytes = 0,
      text = ''
    for await (const chunk of response.body) {
      if ((bytes += chunk.byteLength) > 65536) throw Error()
      text += decoder.decode(chunk, { stream: true })
    }
    const answer = JSON.parse(text + decoder.decode())?.choices?.[0]?.message?.content
    if (
      typeof answer !== 'string' ||
      !answer.trim() ||
      answer.length > 2000 ||
      /[\p{Cf}\p{Cs}\p{Zl}\p{Zp}\x00-\x09\x0b-\x1f\x7f-\x9f]|https?:\/\//iu.test(answer) ||
      (remote && answer.includes(env.OPENAI_API_KEY))
    )
      throw Error()
    // Indent every line so model text stays literal in the Markdown brief.
    return (
      '\n## AI draft · Verify these questions against the reports\n\n' +
      answer
        .trim()
        .split('\n')
        .map((s) => '    ' + s)
        .join('\n') +
      '\n'
    )
  } catch {
    throw Error('Could not obtain a usable AI draft. Check the model or omit --ai for the offline brief.')
  }
}
