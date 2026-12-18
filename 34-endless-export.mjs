export default {
  id: 'endless-export',
  title: 'The export that never finishes',
  topic: 'Integration',
  summary: 'The order exporter keeps downloading full pages but adds no new rows.',
  events: [
    [0, 'exporter', 'info', 'Started order export page_size=100', 'page-a'],
    [1, 'partner', 'info', 'GET /orders 200 cursor=start next_cursor=k71 rows=100', 'page-a'],
    [3, 'exporter', 'info', 'Added 100 unique order IDs', 'page-a'],
    [4, 'partner', 'info', 'GET /orders 200 cursor=k71 next_cursor=k92 rows=100', 'page-a'],
    [5, 'partner', 'info', 'GET /orders 200 cursor=k92 next_cursor=k92 rows=100', 'page-a'],
    [6, 'exporter', 'warn', 'Page 3 added 0 unique order IDs', 'page-a'],
    [7, 'exporter', 'error', 'Stopped run at last verified checkpoint', 'page-a'],
    [31, 'partner', 'deploy', 'Use last emitted order key when constructing continuation', 'page-b'],
    [35, 'partner', 'info', 'GET /orders 200 cursor=k92 next_cursor=end rows=27', 'page-c'],
    [40, 'exporter', 'recovery', 'Reached end of feed, 227 distinct rows saved', 'page-c']
  ],
  pause: 6,
  question: 'Which condition should stop the exporter before its next request?',
  choices: ['A page contains fewer than 100 rows', 'The continuation equals the cursor just consumed', 'A page takes longer than the previous one'],
  answer: 1,
  explanation: 'A successful page can still point back to itself. The same cursor appears on both sides of the third response and the exporter reports no progress. Stop at the last verified position before requesting the same page again.',
  signal: 'A response repeats its input pagination cursor',
  check: 'Compare the input cursor and continuation for the same response and check for repeated record IDs.',
  detect(rows) {
    return rows.find(({ message }) => {
      const current = /\bcursor=([^\s,]+)/i.exec(message)?.[1]
      const next = /\bnext_cursor=([^\s,]+)/i.exec(message)?.[1]
      return current && !/^(?:null|none|-)$/i.test(current) && next === current
    })
  }
}
