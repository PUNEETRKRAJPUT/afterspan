import { simulate, readFiles } from '../site/core/records.mjs'
import { signals } from '../site/core/analysis.mjs'
import { checks } from '../site/runbooks/checks.mjs'

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const jsonl = (rows) => rows.map((row) => JSON.stringify(row)).join('\n') + '\n'
const plain = (value) => typeof value === 'string' && value.trim() && !/[\r\n\x00-\x1f]/.test(value)

function guide(drill, distinction, match, quiet) {
  const dir = 'examples/incidents/' + drill.id
  return [
    '# ' + drill.title,
    '',
    drill.summary,
    '',
    '## Try the incident',
    '',
    'The [synthetic log](incident.jsonl) stops before the decision. From the repository root, run the CLI and note the first observation that changes your diagnosis.',
    '',
    '```sh',
    'node cli.mjs ' + dir + '/incident.jsonl',
    '```',
    '',
    drill.question,
    '',
    ...drill.choices.map((choice) => '- ' + choice),
    '',
    '## Distinguish similar symptoms',
    '',
    distinction,
    '',
    'Compare these independent examples with the same command.',
    '',
    '- [Expected match](' + match.file + ') · ' + match.description,
    '- [No match expected](' + quiet.file + ') · ' + quiet.description,
    '',
    'Run each file separately. The `match-` examples should trigger this detector on their last record. The `quiet-` examples exercise similar symptoms that should stay outside the rule. Silence does not establish that the system is healthy.',
    '',
    '## Investigation and recovery',
    '',
    '- [ ] ' + drill.check,
    '- [ ] ' + checks[drill.id],
    '',
    '[Practice in the lab](https://puneetkumar.in/afterspan/lab.html?drill=' +
      drill.id +
      '#studio) · ' +
      '[Open the runbook](https://puneetkumar.in/afterspan/runbooks/?drill=' +
      drill.id +
      ')',
    '',
  ].join('\n')
}

// The data queue never supplies a path, a command, or executable code. Exercise
// every example through the real reader before committing the first file.
export function incidentFiles(drill, spec, detectors) {
  const { id } = drill
  if (
    !slug.test(id) ||
    !Object.hasOwn(checks, id) ||
    !plain(spec?.distinction) ||
    !Array.isArray(spec.cases) ||
    spec.cases.length < 2 ||
    spec.cases.length > 7 ||
    spec.cases[0].type !== 'match' ||
    spec.cases[1].type !== 'quiet'
  )
    throw Error('Invalid exercise for ' + id)
  const samples = spec.cases.map(({ name, type, description, rows }) => {
    if (
      !['match', 'quiet'].includes(type) ||
      !slug.test(name) ||
      !plain(description) ||
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length > 20
    )
      throw Error('Invalid regression example')
    const content = jsonl(
      rows.map(({ message, service, level }, i) => {
        if (!plain(message) || !plain(service) || !['warn', 'error', 'info'].includes(level))
          throw Error('Invalid synthetic row')
        return { time: 1700000000000 + i * 1000, service, level, trace: 'demo', message }
      }),
    )
    const hits = signals(readFiles([content]), detectors)
    if (
      type === 'match'
        ? hits.length !== 1 || hits[0].id !== id || hits[0].index !== rows.length - 1
        : hits.length
    )
      throw Error('Unexpected detector result for ' + id + '/' + name)
    return {
      file: type + '-' + name + '.jsonl',
      content,
      description,
      subject: 'Test ' + id + ' · ' + description,
    }
  })
  if (
    new Set(samples.map((s) => s.file)).size !== samples.length ||
    new Set(samples.map((s) => s.content)).size !== samples.length
  )
    throw Error('Repeated regression example for ' + id)
  const blind = simulate(drill)
    .slice(0, drill.pause)
    .map(({ duration, ...record }) => record)
  return [
    { file: 'incident.jsonl', content: jsonl(blind), subject: 'Add a pre-decision log for ' + drill.title },
    samples[0],
    samples[1],
    {
      file: 'README.md',
      content: guide(drill, spec.distinction, samples[0], samples[1]),
      subject: 'Document how to diagnose and verify ' + drill.title,
    },
    ...samples.slice(2),
  ].map(({ file, ...fields }) => ({ ...fields, path: 'examples/incidents/' + id + '/' + file }))
}
