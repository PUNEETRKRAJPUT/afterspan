import { readdirSync, writeFileSync } from 'node:fs'
const modules = readdirSync('site/drills').sort()
if (modules.some((name) => !/^\d\d-[a-z0-9-]+\.mjs$/.test(name))) throw Error('Invalid module name')
writeFileSync(
  'site/drills.mjs',
  modules.map((f, i) => `import d${i} from './drills/${f}'`).join('\n') +
    '\nexport default [' +
    modules.map((f, i) => 'd' + i).join(', ') +
    ']\n',
)
