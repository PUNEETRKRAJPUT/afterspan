export default {
  id: 'slow-read',
  title: 'Scores on hold',
  topic: 'Latency',
  summary:
    'The live scoreboard stalls after a new statistics panel launches. Unrelated Redis reads slow down too.',
  events: [
    [0, 'scoreboard', 'info', 'GET /scores 200 · 18 ms', 'match1'],
    [3, 'stats', 'deploy', 'Enabled live fan leaderboard', 'rel'],
    [4, 'redis', 'warn', 'SLOWLOG KEYS fans:* took 840 ms', 'board1'],
    [5, 'scoreboard', 'error', 'Redis command GET timeout after 500 ms', 'match2'],
    [7, 'redis', 'warn', 'SLOWLOG KEYS fans:* took 1220 ms', 'board2'],
    [9, 'sessions', 'error', 'Redis command GET timeout after 500 ms', 'session1'],
    [12, 'stats', 'info', 'Disabled on-demand key enumeration', 'rel'],
    [16, 'redis', 'recovery', 'GET p99 below 4 ms', 'match3'],
    [17, 'scoreboard', 'recovery', 'GET /scores 200 · 22 ms', 'match3'],
  ],
  pause: 6,
  question: 'What would you isolate first?',
  choices: ['Increase the score TTL', 'Restart the sessions API', 'Disable live key enumeration'],
  answer: 2,
  explanation:
    'Slow keyspace walks block other commands on the same instance. Even sessions fail while KEYS runs. Removing those scans buys time to build a dedicated leaderboard index.',
  signal: 'KEYS in Redis slow log',
  check:
    'Identify callers of KEYS and assess whether an incremental scan or a maintained index would work.',
  detect(rows) {
    return rows.find((r) => /\bslowlog\b.{0,50}\bkeys\s+/i.test(r.message))
  },
}
