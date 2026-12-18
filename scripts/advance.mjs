import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
export function nextDay(plan, state, day) {
  if (!Number.isInteger(state.count) || state.count < 0 || state.count > plan.items.length)
    throw Error('Invalid release cursor')
  if (state.count === plan.items.length || day < plan.start || day > plan.end || day <= state.last)
    return null
  return plan.items[state.count]
}
export function advance(day) {
  const plan = read('season.json')
  const state = read('released.json')
  const entry = nextDay(plan, state, day)
  if (!entry) return { changed: 'no', publish: state.last === day ? 'yes' : 'no' }
  if (!/^\d\d-[a-z0-9-]+\.mjs$/.test(entry.name) || !/^[a-f0-9]{40}$/.test(plan.source))
    throw Error('Invalid queue manifest')
  const file = 'site/drills/' + entry.name
  if (existsSync(file)) throw Error('Refusing to replace ' + file)
  const bytes = execFileSync('git', ['show', plan.source + ':' + entry.name])
  if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256)
    throw Error('Queue integrity failure')
  writeFileSync(file, bytes, { flag: 'wx' })
  execFileSync(process.execPath, ['scripts/index.mjs'])
  writeFileSync('released.json', JSON.stringify({ count: state.count + 1, last: day }, null, 2) + '\n')
  return { changed: 'yes', publish: 'yes', file, name: entry.name }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = advance(new Date().toISOString().slice(0, 10))
  console.log(result)
  if (process.env.GITHUB_OUTPUT)
    for (const [key, v] of Object.entries(result))
      appendFileSync(process.env.GITHUB_OUTPUT, key + '=' + v + '\n')
}
