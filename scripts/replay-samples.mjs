import { writeFileSync } from 'node:fs'
import { replayDemo } from '../site/core/replay-demo.mjs'
const { before, ids, after } = replayDemo()
for (const [name, data] of Object.entries({ before, after }))
  writeFileSync('site/docs/replay-' + name + '.json', JSON.stringify(data, null, 2) + '\n')
writeFileSync('site/docs/retry-ids.txt', ids.join('\n') + '\n')
