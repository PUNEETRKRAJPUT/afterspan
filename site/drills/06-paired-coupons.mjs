export default {
  id: 'paired-coupons',
  title: 'Coupons that only work alone',
  topic: 'Caching',
  summary: 'A coupon and a basket load separately, but applying a discount fails on a new Redis cluster.',
  events: [
    [0, 'checkout', 'deploy', 'Enable the clustered discount store for new baskets', 'roll-8'],
    [1, 'redis', 'info', 'GET basket-77 succeeded', 'promo-6'],
    [1.1, 'redis', 'info', 'GET coupon-77 succeeded', 'promo-6'],
    [2, 'checkout', 'info', 'Run atomic script over basket-77 and coupon-77', 'promo-6'],
    [2.1, 'redis', 'error', 'CROSSSLOT Keys in request do not hash to the same slot', 'promo-6'],
    [2.2, 'checkout', 'error', 'Discount rejected before script execution', 'promo-6'],
    [7, 'checkout', 'info', 'Single key probe succeeds on both shards', 'probe-3'],
    [23, 'checkout', 'deploy', 'Use basket-{78} and coupon-{78} for new basket 78', 'promo-7'],
    [24, 'redis', 'recovery', 'Script applied the new basket discount atomically', 'promo-7']
  ],
  pause: 7,
  question: 'Which key design keeps the check and update atomic for one basket?',
  choices: ['Give both keys the same basket-specific hash tag', 'Give the keys identical expiration times', 'Route each key to a different replica'],
  answer: 0,
  explanation: 'The script spans two hash slots even though both individual reads succeed. A shared tag such as {78} places the pair together while other basket IDs can spread across the cluster.',
  signal: 'Redis Cluster rejected a command spanning multiple slots',
  check: 'Compare CLUSTER KEYSLOT for every key supplied to the failing script, including any client-added prefixes.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\bCROSSSLOT\s{1,4}Keys in request (?:do not|don['’]t) hash to the same slot\b/i.test(r.message))
  }
}
