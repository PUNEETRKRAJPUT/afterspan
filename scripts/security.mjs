import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { review, summary } from '../site/core/review.mjs'
import { limits } from '../site/core/evidence.mjs'

export function runSecurity(args) {
  const usage = 'afterspan security SNAPSHOT.json [--baseline EARLIER.json] [--details] [--strict]'
  if (!args.length || args.includes('--help')) {
    console.log(usage)
    return
  }
  const details = args.includes('--details'),
    strict = args.includes('--strict')
  args = args.filter((x) => x !== '--details' && x !== '--strict')
  if (
    !args.length ||
    args[0].startsWith('-') ||
    !(args.length === 1 || (args.length === 3 && args[1] === '--baseline'))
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
  const report = review(load(args[0]), args.length === 3 ? load(args[2]) : undefined)
  console.log(JSON.stringify(details ? report : summary(report), null, 2))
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
