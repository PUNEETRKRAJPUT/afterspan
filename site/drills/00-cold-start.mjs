export default {
  id: 'cold-start',
  title: 'Checkout under pressure',
  topic: 'Caching',
  summary:
    'A new pricing release goes live. Within seconds, customers start seeing empty checkout screens.',
  events: [
    [0, 'checkout', 'info', 'POST /quote 200 · 42 ms', 'q01'],
    [3, 'pricing', 'deploy', 'Release v2.14 · key prefix moved to prices:v2', 'rel'],
    [5, 'redis', 'warn', 'Cache miss rate 98% · prices:v2', 'q02'],
    [8, 'pricing', 'warn', '184 concurrent fills for key sku-421', 'q02'],
    [11, 'postgres', 'error', 'Connection pool wait exceeded 900 ms', 'q02'],
    [14, 'checkout', 'error', 'POST /quote 504 · upstream deadline', 'q02'],
    [16, 'checkout', 'error', 'POST /quote 504 · upstream deadline', 'q03'],
    [25, 'pricing', 'info', 'Coalescing reads per key · warmup capped at 8', 'rel'],
    [32, 'postgres', 'recovery', 'Pool wait p95 back to 12 ms', 'q04'],
    [39, 'checkout', 'recovery', 'POST /quote 200 · 55 ms', 'q04'],
  ],
  pause: 7,
  question: 'What would take pressure off the database first?',
  choices: [
    'Increase the checkout timeout',
    'Share one in-flight fill per cache key',
    'Retry every failed quote immediately',
  ],
  answer: 1,
  explanation:
    'The prefix change made the cache cold. Hundreds of workers fetch the same price independently. Sharing a single request per key cuts duplicate reads while the cache warms.',
  signal: 'Concurrent fills for one key',
  check:
    'Compare concurrent cache fills with unique keys and inspect the cache namespace around the rollout.',
  detect(rows) {
    return rows.find((r) => Number(/(\d+) concurrent fills for key/i.exec(r.message)?.[1]) > 1)
  },
}
