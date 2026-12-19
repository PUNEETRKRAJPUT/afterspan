import { statSync, readFileSync } from 'node:fs'
import { limits } from '../site/core/evidence.mjs'
import { review } from '../site/core/replay.mjs'
import { replayDemo } from '../site/core/replay-demo.mjs'
import { replayNotes, replayReport } from '../site/core/replay-report.mjs'
import { load } from './reconcile.mjs'

const usage = [
  'afterspan replay --demo [--after-demo] [--json [--include-ids]] [--strict]',
  'afterspan replay ( BEFORE.json | --config MANIFEST ) --ids FILE [--after AFTER.json | --after-config MANIFEST] [--json [--include-ids]] [--strict]',
  'Supply one unique event ID per line, up to 25,000 IDs and 8 MiB. Keep whitespace exact.',
  'Use the same stages and target at a later cutoff. Set the same scope in both manifests or bundle options.',
  'Only --json --include-ids exposes event and receipt IDs. Keep that output private.',
  'Strict mode exits 2 if any requested event still needs review. A zero exit never authorizes replay.',
].join('\n')

function readIds(path) {
  const file = statSync(path)
  if (!file.isFile() || file.size > limits.bytes) throw Error('Choose a regular ID file up to 8 MiB.')
  const data = readFileSync(path)
  if (data.length > limits.bytes) throw Error('Choose an ID file up to 8 MiB.')
  const text = new TextDecoder('utf-8', { fatal: true }).decode(data)
  // Bound the array even when a tiny file contains millions of empty lines.
  const ids = text.split(/\r?\n/, limits.rows + 2)
  if (ids.at(-1) === '') ids.pop()
  if (ids.length > limits.rows) throw Error('Choose at most 25,000 event IDs.')
  return ids
}

function parse(args) {
  const flags = new Set(['--demo', '--after-demo', '--json', '--include-ids', '--strict'])
  const paths = new Set(['--ids', '--config', '--after', '--after-config'])
  const options = Object.create(null)
  for (let i = 0; i < args.length; i++) {
    const key = args[i]
    if (key.startsWith('-')) {
      if (key in options) throw Error(usage)
      if (flags.has(key)) options[key] = true
      else if (paths.has(key) && args[i + 1] && !args[i + 1].startsWith('-')) options[key] = args[++i]
      else throw Error(usage)
    } else if (key && !options.before) options.before = key
    else throw Error(usage)
  }
  if (options['--include-ids'] && !options['--json']) throw Error(usage)
  if (options['--demo']) {
    if (options.before || [...paths].some((p) => options[p])) throw Error(usage)
  } else if (
    options['--after-demo'] ||
    !options['--ids'] ||
    Boolean(options.before) === Boolean(options['--config']) ||
    (options['--after'] && options['--after-config'])
  )
    throw Error(usage)
  return options
}

export function runReplay(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage)
    return
  }
  const options = parse(args)
  let result
  if (options['--demo']) {
    const { before, ids, after } = replayDemo()
    result = review(before, ids, options['--after-demo'] ? after : undefined)
  } else {
    const ids = readIds(options['--ids'])
    const before = load(options.before ?? options['--config'], Boolean(options['--config']))
    const path = options['--after'] ?? options['--after-config']
    const after = path ? load(path, Boolean(options['--after-config'])) : undefined
    result = review(before, ids, after)
  }
  process.stdout.write(
    options['--json']
      ? JSON.stringify(replayReport(result, options['--include-ids']), null, 2) + '\n'
      : replayNotes(result),
  )
  if (options['--strict'] && result.blocked) process.exitCode = 2
}
