import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { review, summary } from '../site/core/review.mjs'
import { limits } from '../site/core/evidence.mjs'

import { triage, triageNotes } from '../site/core/triage.mjs'
import { draftQuestions, modelInput } from './briefing.mjs'

export async function runSecurity(args) {
  const usage =
    'afterspan security SNAPSHOT.json [--baseline EARLIER.json] [--details] [--strict] [--brief [--ai local|openai [--send-counts]] | --preview-ai]'
  if (!args.length || args.includes('--help')) {
    console.log(usage)
    return
  }
  const flags = new Set(['--details', '--strict', '--brief', '--preview-ai', '--send-counts'])
  const argsByKey = new Map()
  let manifest
  while (args.length) {
    const flag = args.shift()
    if (!flag.startsWith('-') && !manifest && flag) {
      manifest = flag
      continue
    }
    if (argsByKey.has(flag)) throw Error(usage)
    if (flags.has(flag)) argsByKey.set(flag, true)
    else if (['--ai', '--baseline'].includes(flag) && args[0] && !args[0].startsWith('-'))
      argsByKey.set(flag, args.shift())
    else throw Error(usage)
  }
  if (!manifest) throw Error(usage)
  const details = argsByKey.has('--details'),
    strict = argsByKey.has('--strict')
  const baseline = argsByKey.get('--baseline'),
    brief = argsByKey.has('--brief')
  const preview = argsByKey.has('--preview-ai'),
    provider = argsByKey.get('--ai')
  const consent = argsByKey.has('--send-counts')
  if (
    (preview && (details || brief)) ||
    (provider && (!brief || details)) ||
    (consent && provider !== 'openai')
  )
    throw Error(usage)
  function load(path) {
    let bytes = 0,
      files = 0
    const root = realpathSync(dirname(resolve(path)))
    function parse(file) {
      const stat = statSync(file)
      if (!stat.isFile() || (bytes += stat.size) > limits.bytes || ++files > 256)
        throw Error('Use up to 256 regular files and 8 MiB per snapshot.')
      try {
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)))
      } catch {
        throw Error('Expected valid UTF-8 JSON.')
      }
    }
    const snapshot = parse(path)
    if (Array.isArray(snapshot?.scopes))
      for (const scope of snapshot.scopes) {
        if (!Array.isArray(scope?.reports)) continue
        for (const r of scope.reports)
          if (r?.path !== undefined) {
            if (typeof r.path !== 'string' || isAbsolute(r.path) || r.data !== undefined)
              throw Error('Use data or a relative path to one JSON export.')
            const file = realpathSync(resolve(root, r.path))
            if (relative(root, file).split(sep).includes('..'))
              throw Error('Keep exports inside the manifest directory.')
            r.data = parse(file)
          }
      }
    return snapshot
  }
  const report = review(load(manifest), baseline ? load(baseline) : undefined)
  if (preview || provider) {
    const input = modelInput(report, triage(report).totals)
    if (preview) console.log(JSON.stringify(input, null, 2))
    else {
      const questions = await draftQuestions(input, provider, consent)
      console.log(triageNotes(report) + questions)
    }
  } else if (brief) console.log(triageNotes(report, details))
  else console.log(JSON.stringify(details ? report : summary(report), null, 2))
  const t = report.totals
  if (
    strict &&
    (t.expected !== t.covered ||
      t.critical ||
      t.high ||
      t.unrated ||
      t.unknown ||
      report.assets.some((a) => a.change === null))
  )
    process.exitCode = 2
}
