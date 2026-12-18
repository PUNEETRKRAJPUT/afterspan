export default {
  id: 'vanishing-sizes',
  title: 'The vanishing shoe sizes',
  topic: 'Caching',
  summary: 'Only products refreshed by the latest importer lose their size filters.',
  events: [
    [0, 'catalog', 'info', 'HGET sizes-52 returned 6 available pairs', 'view-52'],
    [1, 'importer', 'deploy', 'Enable compact JSON output for new inventory snapshots', 'batch-2'],
    [4, 'importer', 'info', 'SET sizes-52 with a serialized JSON string', 'batch-2'],
    [5, 'catalog', 'info', 'HGET sizes-52 requested by product page', 'view-53'],
    [5.1, 'redis', 'error', 'WRONGTYPE Operation against a key holding the wrong kind of value', 'view-53'],
    [5.2, 'catalog', 'warn', 'Falling back to a product page without sizes', 'view-53'],
    [7, 'redis', 'info', 'TYPE sizes-52 returned string', 'view-53'],
    [14, 'importer', 'deploy', 'Write JSON to a separate versioned namespace and rebuild old hashes', 'batch-3'],
    [18, 'catalog', 'recovery', 'HGET sizes-52 returned 6 available pairs', 'view-54']
  ],
  pause: 6,
  question: 'Which test most directly confirms the suspected incompatibility?',
  choices: ['Inspect TYPE on an affected key and compare it with the reader command', 'Measure replication lag on the importer', 'Check the age of the product page'],
  answer: 0,
  explanation: 'SET replaced a hash with a string, while HGET still expects a hash. Checking TYPE confirms the mismatch without modifying data. Separate key versions let the two formats coexist during migration.',
  signal: 'A Redis command rejected the stored value type',
  check: 'Run TYPE on an affected key and compare its most recent writer with the reader’s expected data structure.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\bWRONGTYPE\s{1,4}Operation against a key holding the wrong kind of value\b/i.test(r.message))
  }
}
