#!/usr/bin/env node
import { runSecurity } from './scripts/security.mjs'
import { run } from './scripts/reconcile.mjs'
import { runReplay } from './scripts/replay.mjs'
import { statSync, readFileSync } from 'node:fs'
import { readFiles, maxBytes, simulate } from './site/core/records.mjs'
import { report, markdown } from './site/core/analysis.mjs'
import drills from './site/drills.mjs'
const args = process.argv.slice(2)
const paths = args.filter((a) => a !== '--json')
try {
  if (args[0] === 'reconcile') run(args.slice(1))
  else if (args[0] === 'replay') runReplay(args.slice(1))
  else if (args[0] === 'security') await runSecurity(args.slice(1))
  else if (!paths.length || args.includes('--help'))
    console.log(
      'afterspan [--json] FILE... | --demo ID | --list | replay --help | reconcile --help | security --help',
    )
  else if (paths[0] === '--list') console.log(drills.map((d) => d.id + '  ' + d.title).join('\n'))
  else {
    let rows
    if (paths[0] === '--demo') {
      const d = drills.find((d) => d.id === paths[1])
      if (!d) throw Error('Unknown drill. Use --list to see IDs.')
      rows = simulate(d)
    } else {
      let size = 0
      for (const path of paths) {
        const file = statSync(path)
        if (!file.isFile() || (size += file.size) > maxBytes)
          throw Error('Choose regular files up to 8 MiB in total.')
      }
      rows = readFiles(paths.map((path) => readFileSync(path, 'utf8')))
    }
    const data = report(rows, drills)
    process.stdout.write(args.includes('--json') ? JSON.stringify(data, null, 2) + '\n' : markdown(data))
  }
} catch (error) {
  console.error(error.code ? 'Cannot read input file.' : error.message)
  process.exitCode = 1
}
