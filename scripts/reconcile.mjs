import { readFileSync, statSync, realpathSync } from 'node:fs'
import { dirname, resolve, relative, isAbsolute, sep } from 'node:path'
import { limits, decode, normalize } from '../site/core/evidence.mjs'
import { demo } from '../site/core/demo.mjs'
import { audit, brief, notes } from '../site/core/audit.mjs'

export function load(path, config) {
  let bytes = 0
  function read(file) {
    const s = statSync(file)
    if (!s.isFile() || (bytes += s.size) > limits.bytes) throw Error('Choose regular files up to 8 MiB total.')
    return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file))
  }
  const text = read(path)
  if (!config) {
    const { rows, options } = decode(text)
    if (!options) throw Error('Provide a bundle with options and rows, or use --config.')
    return { options, rows: normalize(rows) }
  }
  let spec
  try {
    spec = JSON.parse(text)
  } catch {
    throw Error('Invalid manifest JSON.')
  }
  if (!Array.isArray(spec?.files) || spec.files.length > limits.files)
    throw Error('Expected a files array up to 16 entries.')
  const rows = []
  const dir = realpathSync(dirname(resolve(path)))
  for (const [i, input] of spec.files.entries()) {
    if (
      !input ||
      typeof input.path !== 'string' ||
      isAbsolute(input.path) ||
      relative(dir, resolve(dir, input.path)).split(sep).includes('..')
    )
      throw Error('Use paths inside the manifest directory.')
    try {
      const candidate = realpathSync(resolve(dir, input.path))
      if (relative(dir, candidate).split(sep).includes('..'))
        throw Error('Use paths inside the manifest directory.')
      const part = decode(read(candidate))
      if (part.options) throw Error('Pass a snapshot bundle directly.')
      const records = normalize(part.rows, input)
      if (rows.length + records.length > limits.rows) throw Error('Too many observations.')
      rows.push(...records)
    } catch (e) {
      throw Error(`Input ${i + 1}. ${e.code ? 'Cannot read file.' : e.message}`)
    }
  }
  return { rows, options: spec }
}

export function run(args) {
  const usage =
    'afterspan reconcile ( BUNDLE | --demo orders|refunds | --config MANIFEST ) [--json [--include-ids]] [--fail-on issue|uncertain]'
  if (!args.length || args.includes('--help')) {
    console.log(usage)
    return
  }
  const json = args.includes('--json'),
    include = args.includes('--include-ids')
  args = args.filter((a) => !['--json', '--include-ids'].includes(a))
  const i = args.indexOf('--fail-on')
  const gate = i < 0 ? null : args.splice(i, 2)[1]
  if ((include && !json) || (i >= 0 && !['issue', 'uncertain'].includes(gate))) throw Error(usage)
  const [flag, value] = args
  let bundle
  if (args.length === 2 && flag === '--demo') bundle = demo(value)
  else if (args.length === 2 && flag === '--config') bundle = load(value, true)
  else if (args.length === 1 && !flag.startsWith('-')) bundle = load(flag, false)
  else throw Error(usage)
  const result = audit(bundle.rows, bundle.options)
  process.stdout.write(json ? JSON.stringify(brief(result, include), null, 2) + '\n' : notes(result))
  if (
    gate &&
    (result.totals.issue ||
      (gate === 'uncertain' &&
        (result.totals.unknown ||
          result.totals.pending ||
          result.options.stages.some((s) => !result.options.complete.includes(s)))))
  )
    process.exitCode = 2
}
