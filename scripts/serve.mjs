import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
const root = resolve('site')
const types = {
  '.mjs': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.csv': 'text/csv',
  '.png': 'image/png',
  '.jsonl': 'text/plain',
}
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''))
    if (!file.startsWith(root + sep)) throw Error()
    const body = await readFile(file)
    res
      .writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain', 'Cache-Control': 'no-store' })
      .end(body)
  } catch {
    res.writeHead(404).end('Not found')
  }
}).listen(4178, '127.0.0.1', () => console.log('Afterspan at http://127.0.0.1:4178'))
