export default {
  id: 'silent-charts',
  title: 'Gaps in the charts',
  topic: 'Networking',
  summary: 'Small counters arrive on time, but detailed samples vanish on the new tunnel.',
  events: [
    [0, 'collector', 'info', 'Received 1400 byte sample batch', 'stat-1'],
    [4, 'network', 'deploy', 'Metrics traffic moved to a tunnel with path MTU 1280', 'path-2'],
    [6, 'sender', 'info', 'UDP IPv4 counter payload 220 bytes', 'stat-2'],
    [6.1, 'collector', 'info', 'Counter arrived', 'stat-2'],
    [7, 'sender', 'error', 'UDP sendmsg failed with EMSGSIZE for 1400 byte payload', 'stat-3'],
    [9, 'collector', 'warn', 'Missing detailed sample batch 3', 'stat-3'],
    [24, 'sender', 'deploy', 'Split batches into UDP payloads of at most 1200 bytes', 'path-3'],
    [25, 'sender', 'info', 'Sent two datagrams for batch 4', 'stat-4'],
    [25.1, 'collector', 'recovery', 'Received all detailed samples for batch 4', 'stat-4']
  ],
  pause: 6,
  question: 'Which change directly tests the size boundary while keeping the tunnel?',
  choices: ['Retry the same packet after a delay', 'Increase the collector receive queue', 'Split the batch below the path MTU with room for headers'],
  answer: 2,
  explanation: 'The sender rejects a large datagram locally while a small counter crosses the same route. Budget for IP and UDP headers and reduce each payload below the resulting limit.',
  signal: 'A datagram send failed because the message was too large',
  check: 'Compare UDP payload size plus protocol headers with the path MTU from the sending workload.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:UDP|datagram|sendto|sendmsg)\b/i.test(r.message) &&
      /\b(?:EMSGSIZE|message too long)\b/i.test(r.message))
  }
}
