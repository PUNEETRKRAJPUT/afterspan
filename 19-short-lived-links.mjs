export default {
  id: 'short-lived-links',
  title: 'The ten-second burst',
  topic: 'Networking',
  summary: 'A payout worker loses outbound connections even though its partner reports spare capacity.',
  events: [
    [0, 'payout', 'info', 'Connection pool reused 97 percent of sockets', 'run-1'],
    [3, 'release', 'deploy', 'Batch client now creates a fresh transport per payout', 'roll-66'],
    [10, 'host', 'warn', '27960 sockets in TIME_WAIT for the same upstream', 'run-2'],
    [12, 'payout', 'error', 'connect EADDRNOTAVAIL opening an outbound TCP socket', 'run-2'],
    [13, 'host', 'info', 'Source address still assigned, ephemeral port range contains 28232 ports', 'run-2'],
    [14, 'payout', 'warn', 'Batch paused before any bytes reached the partner', 'run-2'],
    [36, 'release', 'deploy', 'Restored the shared connection pool', 'roll-67'],
    [81, 'host', 'info', 'TIME_WAIT count fell to 1240', 'run-3'],
    [83, 'payout', 'recovery', 'Batch completed with 28 reused connections', 'run-3']
  ],
  pause: 6,
  question: 'Which measurement would test whether connection churn exhausted a local resource?',
  choices: ['Count source ports in use for this destination against the local range', 'Compare the partner response size before and after release', 'Measure the partner accept queue depth'],
  answer: 0,
  explanation: 'The local connect call fails before the partner receives data. A burst of short connections to one endpoint can occupy most available source ports, so compare the port range with live and recently closed sockets.',
  signal: 'An outbound connection could not obtain a local address',
  check: 'Check source address assignment, bind settings and available local ports for the failing destination.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:connect|dial tcp)\b/i.test(r.message) &&
      /\b(?:EADDRNOTAVAIL|cannot assign requested address)\b/i.test(r.message))
  }
}
