export default {
  id: 'after-the-move',
  title: 'After the warehouse move',
  topic: 'Networking',
  summary: 'Only the east warehouse loses parcel quotes after a configuration change.',
  events: [
    [0, 'shipping', 'info', 'East quote returned in 38 ms', 'box-1'],
    [8, 'release', 'deploy', 'East shipping profile switched to rates-v2', 'roll-7'],
    [9, 'shipping', 'info', 'Looking up rates-v2 in the east zone', 'box-2'],
    [9.01, 'resolver', 'warn', 'DNS query A rates-v2 returned NXDOMAIN with negative TTL 30 s', 'box-2'],
    [9.02, 'shipping', 'error', 'Quote unavailable before connection attempt', 'box-2'],
    [10, 'resolver', 'info', 'DNS query A rates-v1 returned NOERROR with one answer', 'box-3'],
    [22, 'release', 'deploy', 'Restored east profile to rates-v1', 'roll-8'],
    [24, 'shipping', 'recovery', 'East quote returned in 41 ms through rates-v1', 'box-3']
  ],
  pause: 6,
  question: 'Which check isolates the change before touching the quote server?',
  choices: ['Inspect the quote server connection backlog', 'Measure the east route packet loss', 'Compare both names in the east DNS zone'],
  answer: 2,
  explanation: 'The resolver returned a negative answer for the new name and resolved the old one. Check the name and its zone from the affected workload, then account for the negative cache lifetime when retesting.',
  signal: 'A DNS lookup returned NXDOMAIN',
  check: 'Query the exact name through the affected resolver and compare its response and negative cache lifetime with the authoritative zone.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\bNXDOMAIN\b/i.test(r.message) &&
      /\b(?:DNS|query|lookup|rcode|status|IN (?:A|AAAA|SRV|CNAME))\b/i.test(r.message) &&
      !/\bNXDOMAIN[ :=]{1,3}0\b/i.test(r.message))
  }
}
