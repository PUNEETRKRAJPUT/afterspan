import drills from '../drills.mjs'
import { simulate } from '../core/records.mjs'
import { checks } from './checks.mjs'

const scheduled = Object.keys(checks)

function observation(row, start) {
  const { service, trace, message } = row
  return { elapsed: '+' + (row.time - start) / 1000 + 's', service, trace, message }
}

export function buildLibrary(modules = drills) {
  return modules
    .filter(({ id }) => Object.hasOwn(checks, id))
    .map((drill) => {
      const { id, title, topic, summary, signal, check, explanation } = drill
      const rows = simulate(drill)
      const hit = drill.detect(rows.slice(0, drill.pause))
      const recovery = rows.slice(drill.pause).find((row) => row.level === 'recovery')
      if (!hit || !recovery) throw new Error('Missing runbook evidence for ' + id)
      const first = observation(hit, rows[0].time)
      const marker = observation(recovery, rows[0].time)
      const number = String(scheduled.indexOf(id) + 1).padStart(2, '0')
      return {
        id,
        number,
        title,
        topic,
        summary,
        signal,
        check,
        explanation,
        first,
        marker,
        verify: checks[id],
        href: '?drill=' + id,
        examples: 'https://github.com/PUNEETRKRAJPUT/afterspan/tree/main/examples/incidents/' + id,
        practice: '../lab.html?drill=' + id + '#studio',
        keywords: [
          id,
          number,
          title,
          topic,
          summary,
          signal,
          check,
          explanation,
          checks[id],
          ...rows.flatMap((row) => [row.service, row.trace, row.message]),
        ]
          .join(' ')
          .toLowerCase(),
      }
    })
    .sort((a, b) => b.number - a.number)
}

export function search(library, query) {
  const words = query.toLowerCase().trim().split(/\s+/)
  return library.filter((item) => words.every((word) => item.keywords.includes(word)))
}

export const caution =
  'These simulated logs illustrate a symptom. Check your own evidence before drawing conclusions or replaying events.'

export function markdown(item, page) {
  const line = (row) => [row.elapsed, row.service, row.trace, row.message].join('  ')
  return [
    '# ' + item.signal,
    '',
    'Afterspan runbook ' + item.number + ' · ' + item.topic + ' · ' + item.title,
    '',
    item.summary,
    '',
    caution,
    '',
    '## First detector match in the drill',
    '',
    '    ' + line(item.first),
    '',
    '## Investigation',
    '',
    '- [ ] ' + item.check,
    '',
    item.explanation,
    '',
    '## Recovery marker in the drill',
    '',
    '    ' + line(item.marker),
    '',
    '## Verify recovery',
    '',
    '- [ ] ' + item.verify,
    '',
    '## On-call handoff',
    '',
    '- Owner and next update time (UTC)',
    '- Environment, impact and affected time window (UTC)',
    '- Evidence links and unresolved questions',
    '- Changes made and verification results',
    '- Remaining risks and next action',
    '',
    '[Open this runbook](' +
      new URL(item.href, page).href +
      ') · [Practice in the lab](' +
      new URL(item.practice, page).href +
      ')',
    '',
  ].join('\n')
}
