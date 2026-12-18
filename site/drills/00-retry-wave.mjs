export default {
  id: 'retry-wave',
  title: 'The second wave',
  topic: 'Integrations',
  summary:
    'A brief payment limit turns into a sustained outage. Follow a single invoice through the worker pool.',
  events: [
    [0, 'invoices', 'info', 'Enqueued collection for invoice 44', 'i44'],
    [2, 'gateway', 'warn', 'HTTP 429 · Retry-After 20 s', 'i44'],
    [3, 'worker', 'warn', 'Retry attempt 1 after 1000 ms', 'i44'],
    [4, 'worker', 'warn', 'Retry attempt 2 after 1000 ms', 'i44'],
    [5, 'worker', 'error', 'Retry attempt 3 after 1000 ms', 'i44'],
    [7, 'gateway', 'error', 'HTTP 429 · 812 requests denied', 'i45'],
    [15, 'worker', 'info', 'Paused dispatch until the provider reset', 'i44'],
    [27, 'worker', 'info', 'Resumed with bounded concurrency and jitter', 'i44'],
    [32, 'gateway', 'recovery', 'HTTP 201 · collection confirmed', 'i44'],
  ],
  pause: 6,
  question: 'How should dispatch resume?',
  choices: [
    'Respect Retry-After and spread retries over time',
    'Restart every worker together',
    'Move retries to a faster queue',
  ],
  answer: 0,
  explanation:
    'The first retry arrives nineteen seconds too early. A shared cooldown respects the provider window. Jitter and a bounded retry budget keep the workers from all waking up together.',
  signal: 'Three rapid retries on a single trace',
  check: 'Compare the retry interval with the provider reset window and check for a shared backoff budget.',
  detect(rows) {
    const seen = new Map()
    return rows.find((r) => {
      if (!r.trace || !/\bretry attempt \d+/i.test(r.message)) return false
      const times = seen.get(r.trace) ?? []
      times.push(r.time)
      if (times.length > 3) times.shift()
      seen.set(r.trace, times)
      return times.length === 3 && r.time - times[0] <= 5000
    })
  },
}
