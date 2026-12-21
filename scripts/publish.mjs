import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { advance, nextDay } from './advance.mjs'
import { incidentFiles } from './incidents.mjs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const maintainer = 'Puneet Kumar <128739405+PUNEETRKRAJPUT@users.noreply.github.com>'

function clean() {
  if (git('status', '--porcelain', '--untracked-files=all')) throw Error('Expected a clean checkout')
}

function queue(pin) {
  if (!/^[a-f0-9]{40}$/.test(pin.source) || !/^[a-f0-9]{64}$/.test(pin.sha256))
    throw Error('Invalid example manifest')
  const data = execFileSync('git', ['show', pin.source + ':cases.json'])
  if (createHash('sha256').update(data).digest('hex') !== pin.sha256)
    throw Error('Example queue integrity failure')
  return JSON.parse(data)
}

// The first window ships a complete exercise. Extra regression cases follow
// in later windows. Use the actual runner time so delayed jobs catch up.
export function dueCases(total, hour) {
  if (!Number.isInteger(total) || total < 2 || total > 7 || !Number.isInteger(hour) || hour < 0 || hour > 23)
    throw Error('Invalid number of cases or hour')
  if (hour < 6) return 2
  if (hour < 10) return 2 + Math.ceil((total - 2) / 2)
  return total
}

function commit(subject, paths) {
  git('add', '--', ...paths)
  git('diff', '--cached', '--check')
  git(
    'commit',
    '--author=' + maintainer,
    '-m',
    subject,
    '-m',
    'Scheduled publication of prepared Afterspan work. Committed by GitHub Actions from the pinned drill and practice queues.',
  )
}

function addFiles(files, subject) {
  for (const { path, content } of files) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content, { flag: 'wx' })
  }
  commit(
    subject,
    files.map((f) => f.path),
  )
}

function missing(files) {
  // Existing examples can be improved by contributors. Never replace them.
  // Missing core files indicate a broken release, not a pending second batch.
  if (files.slice(0, 4).some((f) => !existsSync(f.path))) throw Error('Incomplete published exercise')
  return files.slice(4).filter((f) => !existsSync(f.path))
}

// A fresh checkout prepares real commits locally. Only the Actions workflow
// pushes, once, after testing the final tree. A rejected push is never forced.
export async function publish(now = new Date()) {
  clean()
  const base = git('rev-parse', 'HEAD')
  const day = now.toISOString().slice(0, 10)
  const plan = read('season.json'),
    state = read('released.json'),
    pin = read('practice.json')
  const entry = nextDay(plan, state, day)
  const sameDay = day === state.last && day >= plan.start && day <= plan.end
  const idle = { commits: 0, changed: 'no', publish: sameDay && now.getUTCHours() >= 12 ? 'yes' : 'no' }
  if (!entry && (!sameDay || state.count < pin.first)) return idle
  if (!Number.isInteger(pin.first) || pin.first < 1 || state.count + 1 < pin.first)
    throw Error('Check the exercise queue start')
  const specs = queue(pin)
  const count = state.count + Number(Boolean(entry))
  const staged = entry && advance(day)
  const { default: detectors } = await import('../site/drills.mjs?published=' + count)
  function exercise(number) {
    const id = plan.items[number - 1].name.slice(3, -4)
    const drill = detectors.find((d) => d.id === id)
    if (!drill || !Object.hasOwn(specs, id)) throw Error('Missing queued exercise for ' + id)
    return incidentFiles(drill, specs[id], detectors)
  }
  const files = exercise(count)
  const extras = entry ? files.slice(4) : missing(files)
  const backlog = entry && state.count >= pin.first ? missing(exercise(state.count)) : []
  if (entry) {
    if (backlog.length) addFiles(backlog, 'Complete the previous incident’s pending detector examples')
    for (const f of files.slice(0, 4)) addFiles([f], f.subject)
    commit('Release drill and detector for ' + entry.name.slice(0, -4), [
      staged.file,
      'site/drills.mjs',
      'released.json',
    ])
  }
  // On recovery or the final day, finish all examples now. When yesterday's
  // catch-up needs a commit, group the final two related cases to keep the cap.
  const finish = backlog.length || count === plan.items.length || day === plan.end
  const due = dueCases(files.length - 2, now.getUTCHours()) - 2
  const ready = finish ? extras : extras.filter((file) => files.slice(4, 4 + due).includes(file))
  if (backlog.length && ready.length === 5) {
    const pair = ready.splice(-2)
    addFiles(pair, 'Cover additional edge cases for ' + entry.name.slice(3, -4))
  }
  for (const f of ready) addFiles([f], f.subject)
  clean()
  const commits = Number(git('rev-list', '--count', base + '..HEAD'))
  if (commits > 10 || (entry && commits < 5)) throw Error('Unexpected release size')
  return { commits, changed: commits ? 'yes' : 'no', publish: entry ? 'yes' : idle.publish }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await publish()
  console.log(result)
  if (process.env.GITHUB_OUTPUT)
    for (const [key, value] of Object.entries(result))
      appendFileSync(process.env.GITHUB_OUTPUT, key + '=' + value + '\n')
}
