const next = {
  committed: 'Exclude this event from the retry list. A receipt already exists.',
  missing: 'Check in-flight writes, outstanding retries and receiver deduplication before repair.',
  pending: 'Wait for the delivery window to close and check again.',
  unknown: 'Get complete source and receipt history for the same scope and cutoff.',
  conflict: 'Compare source state and receipt ownership before taking action.',
  recovered: 'A receipt appeared after the first cutoff. Exclude this event from the retry list.',
  regressed: 'Pause recovery and investigate the change in evidence.',
}

// Only project counts and engine-defined codes by default. Keep raw records
// private even when the operator explicitly requests event and receipt IDs.
export function replayReport({ items, totals, blocked }, includeIds = false) {
  function snapshot({ receipts, attempts, findings }) {
    return {
      receiptCount: receipts.length,
      attempts,
      findings: [...findings],
      ...(includeIds === true ? { receipts: [...receipts] } : {}),
    }
  }
  return {
    schema: 1,
    total: items.length,
    totals: Object.fromEntries(Object.keys(next).map((key) => [key, totals[key]])),
    blocked,
    items: items.map(({ eventId, verdict, reasons, before, after }, i) => ({
      ref: 'case-' + (i + 1),
      ...(includeIds === true ? { eventId } : {}),
      verdict,
      reasons: [...reasons],
      before: snapshot(before),
      ...(after ? { after: snapshot(after) } : {}),
    })),
  }
}

export function replayNotes(result) {
  const { items, total, totals, blocked } = replayReport(result)
  function counts({ attempts, receiptCount, findings }) {
    return [
      `${receiptCount} distinct receipt ID${receiptCount === 1 ? '' : 's'}`,
      `${attempts} consumer observation${attempts === 1 ? '' : 's'}`,
      ...findings.map((code) => '`' + code + '`'),
    ].join(' · ')
  }
  return [
    '# Afterspan · Replay review',
    '',
    `${total} requested · ${blocked ? 'Review required' : 'Each requested event has one recorded receipt'}`,
    '',
    Object.entries(totals)
      .map(([name, n]) => `${n} ${name}`)
      .join(' · '),
    '',
    'Cases follow the input list. Counts cover the snapshots only. This review never authorizes a replay.',
    '',
    ...items.flatMap(({ ref, verdict, reasons, before, after }) => [
      `## ${ref} · ${verdict}`,
      '',
      next[verdict],
      '',
      '- Before · ' + counts(before),
      ...(after ? ['- After · ' + counts(after)] : []),
      '- Evidence · ' + reasons.map((code) => '`' + code + '`').join(', '),
      '',
    ]),
  ].join('\n')
}
