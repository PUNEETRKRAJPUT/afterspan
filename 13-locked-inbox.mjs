export default {
  id: 'locked-inbox',
  title: 'The inbox moves one message at a time',
  topic: 'Queues',
  summary: 'A burst of signups lands in one ordered queue. Welcome messages for one school stop arriving.',
  events: [
    [0, 'signups', 'deploy', 'Start sending version 3 welcome messages', 'push-3'],
    [0.5, 'queue', 'info', 'School 62 group received message W18 ahead of W19', 'msg-18'],
    [1, 'mailer', 'error', 'Schema validation failed message_id=W18 missing locale', 'msg-18'],
    [6, 'mailer', 'error', 'Schema validation failed message_id=W18 missing locale', 'attempt-2'],
    [9, 'mailer', 'info', 'School 14 group delivered welcome message W77', 'msg-77'],
    [11, 'mailer', 'error', 'Schema validation failed message_id=W18 missing locale', 'attempt-3'],
    [12, 'queue', 'warn', 'School 62 group still waiting on W18', 'msg-19'],
    [17, 'queue', 'info', 'Quarantined W18 for repair, school approved independent delivery', 'msg-18'],
    [18, 'mailer', 'recovery', 'W19 delivered successfully', 'msg-19'],
    [32, 'mailer', 'recovery', 'Corrected W18 validated and delivered once', 'msg-18']
  ],
  pause: 7,
  question: 'What should you verify before moving W18 out of this ordered group?',
  choices: ['Whether all groups share the same worker count', 'Whether later messages can safely run before W18', 'Whether more retries can increase queue throughput'],
  answer: 1,
  explanation: 'The same message fails the same validation on each delivery while another group progresses. Quarantining W18 can free the group but changes processing order. If later events depend on W18, repair it in place first.',
  signal: 'The same message failed schema validation at least three times',
  check: 'Inspect the rejected field and schema version, then confirm ordering requirements before quarantining a message.',
  detect(rows) {
    const failures = new Map()
    for (const row of rows) {
      if (row.level !== 'error') continue
      const m = /\bschema validation failed\b.{0,64}\bmessage_id=([\w.-]{1,128})(?=\s|$)/i.exec(row.message)
      if (!m) continue
      const key = JSON.stringify([row.service, m[1]])
      const count = (failures.get(key) || 0) + 1
      if (count >= 3) return row
      failures.set(key, count)
    }
  }
}
