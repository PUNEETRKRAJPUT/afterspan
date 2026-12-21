export default {
  id: 'last-ticket',
  title: 'The last ticket',
  topic: 'Databases',
  summary: 'Two shoppers see one ticket left. The second gets a server error instead of a sold-out message.',
  events: [
    [0, 'checkout', 'info', 'Request 41 begins at serializable isolation', 'hold-41'],
    [0.1, 'checkout', 'info', 'Request 42 begins at serializable isolation', 'hold-42'],
    [0.2, 'inventory', 'info', 'Available tickets 1', 'hold-41'],
    [0.3, 'inventory', 'info', 'Available tickets 1', 'hold-42'],
    [0.5, 'postgres', 'info', 'Decrement committed for request 41', 'hold-41'],
    [0.6, 'postgres', 'error', 'SQLSTATE 40001 could not serialize access due to concurrent update', 'hold-42'],
    [0.7, 'checkout', 'error', 'Reservation returned HTTP 500 before charging', 'hold-42'],
    [9, 'checkout', 'info', 'Retry from transaction start with the same request ID', 'hold-42'],
    [9.1, 'inventory', 'info', 'Available tickets 0', 'hold-42'],
    [9.2, 'checkout', 'recovery', 'Sold out response returned, no charge attempted', 'hold-42']
  ],
  pause: 7,
  question: 'How should checkout handle this failure within a bounded retry budget?',
  choices: ['Start a fresh transaction and repeat the availability check', 'Replay only the final decrement', 'Treat the failed commit as a completed booking'],
  answer: 0,
  explanation: 'Both decisions used a snapshot with one ticket available. PostgreSQL rejected one update to preserve isolation. A fresh transaction can see zero tickets and return the correct result.',
  signal: 'A transaction reported a serialization failure',
  check: 'Trace the retry boundary and verify that all reads and writes repeat together before any external side effects.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:SQLSTATE[ :=]{1,4}40001|could not serialize access due to (?:concurrent update|read\/write dependencies))\b/i.test(r.message))
  }
}
