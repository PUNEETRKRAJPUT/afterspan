// Work only from review()'s normalized evidence. This queue ranks questions
// for a reviewer. It does not infer exposure from a finding or a missing file.
const key = ({ scope, layer, asset }) => JSON.stringify([scope, layer, asset])
const gaps = {
  missing: ['No report supplied', 'Who owns the missing report for this asset and cutoff?'],
  stale: ['Report outside the freshness window', 'Is a current export available for the same asset?'],
  partial: ['Incomplete report', 'Does the export include all pages and a completed run?'],
  removed: ['Only in the baseline', 'Does the inventory owner confirm this asset left the scope?'],
}

export function triage(report) {
  // Every total counts positions, including each reason at most once per
  // position. Keep keys constant so an aggregate export never includes names.
  const totals = {
    review: 0,
    critical: 0,
    high: 0,
    unknown: 0,
    unrated: 0,
    incomplete: 0,
    increases: 0,
    inconclusive: 0,
    removed: 0,
  }
  const groups = new Map()
  for (const finding of report.findings) {
    const id = key(finding)
    if (!groups.has(id)) groups.set(id, [])
    if (finding.status !== 'closed') groups.get(id).push(finding)
  }
  const items = []
  for (const asset of report.assets) {
    const { critical, high, unknown, change, coverage } = asset
    const findings = groups.get(key(asset)) ?? []
    const unrated = findings.filter((f) => f.status === 'open' && f.severity === 'unrated').length
    const reasons = [],
      evidence = [],
      questions = []
    function flag(reason, fact, question) {
      totals[reason]++
      reasons.push(reason)
      evidence.push(fact)
      if (question) questions.push(question)
    }
    if (critical) flag('critical', critical + ' open critical')
    if (high) flag('high', high + ' open high')
    if (critical || high)
      questions.push('Does the original report still list these findings as open? Who owns the review?')
    if (unknown)
      flag(
        'unknown',
        unknown + ' with unknown status',
        'What status does the provider show for each unresolved entry?',
      )
    if (unrated)
      flag(
        'unrated',
        unrated + ' open without a rating',
        'Does the provider supply a severity for each unrated finding?',
      )
    if (coverage !== 'covered') flag(coverage === 'removed' ? 'removed' : 'incomplete', ...gaps[coverage])
    if (change > 0)
      flag(
        'increases',
        'Open count up by ' + change,
        'Which entries account for the increase since the baseline?',
      )
    if (change === null)
      flag(
        'inconclusive',
        'No comparable baseline count',
        'Do both exports have complete coverage, matching formats, ordered capture times and known statuses?',
      )
    if (!reasons.length) continue
    totals.review++
    items.push({ ...asset, unrated, reasons, evidence, questions, findings })
  }
  // Leave equal-priority positions in inventory order for repeatable case numbers.
  items.sort(
    (a, b) =>
      b.critical - a.critical ||
      b.high - a.high ||
      b.unknown - a.unknown ||
      b.unrated - a.unrated ||
      Number(b.reasons.includes('incomplete')) - Number(a.reasons.includes('incomplete')) ||
      (b.change ?? 0) - (a.change ?? 0),
  )
  items.forEach((item, i) => {
    item.ref = 'case-' + (i + 1)
  })
  return { items, totals }
}

export function triageNotes(report, details = false) {
  const { items, totals } = triage(report)
  const t = report.totals
  const positions = (n) => n + (n === 1 ? ' position' : ' positions')
  const lines = [
    '# Afterspan · Security review',
    '',
    `${positions(totals.review)} to review · ${t.covered} of ${positions(t.expected)} covered`,
    `${t.critical} open critical · ${t.high} open high · ${t.unknown} unknown status · ${t.unrated} open unrated`,
    '',
    'Each position represents one asset in one scope and layer. Counts include findings in stale or partial reports. Missing reports leave coverage unknown.',
    details === true
      ? 'Private brief with aliases and report rule labels.'
      : 'Case numbers follow the local review list. Asset names, scopes, layers and rules are omitted.',
    '',
  ]
  if (report.since !== undefined)
    lines.push(
      `${positions(totals.increases)} with higher open counts · ${totals.inconclusive} inconclusive comparison${totals.inconclusive === 1 ? '' : 's'}`,
      '',
    )
  if (!items.length)
    lines.push(
      'No positions meet the review criteria in the supplied exports. Other findings may remain open.',
      '',
    )
  for (const item of items) {
    lines.push(
      '## ' +
        item.ref +
        (details === true ? ` · \`${item.scope}\` / \`${item.layer}\` / \`${item.asset}\`` : ''),
      '',
      ...item.evidence.map((fact) => '- ' + fact),
    )
    if (details === true) {
      for (const f of item.findings) lines.push(`- \`${f.rule}\` · ${f.format} · ${f.severity} · ${f.status}`)
    }
    lines.push('', '### Questions for the owner', '', ...item.questions.map((q) => '- ' + q), '')
  }
  return lines.join('\n')
}
