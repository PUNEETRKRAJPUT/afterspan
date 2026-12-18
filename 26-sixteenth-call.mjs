export default {
  id: 'sixteenth-call',
  title: 'The sixteenth call',
  topic: 'Cloud',
  summary: 'A batch of invoice previews stalls even with hundreds of free execution slots in the account.',
  events: [
    [0, 'preview', 'info', 'Lambda function has reserved concurrency of 15', 'run-41'],
    [2, 'dispatcher', 'deploy', 'Raised preview fan-out from 10 to 30 requests per batch', 'pool-2'],
    [5, 'preview', 'info', 'Fifteen invocations in progress', 'run-42'],
    [5.1, 'dispatcher', 'error', 'Lambda invoke 429 ReservedFunctionConcurrentInvocationLimitExceeded', 'run-42'],
    [5.2, 'account', 'info', 'Regional unreserved concurrency available for 320 more executions', 'run-42'],
    [6, 'dispatcher', 'warn', 'Fifteen invoices still waiting for a preview', 'run-42'],
    [20, 'dispatcher', 'deploy', 'Bound the shared worker pool to 12 concurrent invocations', 'pool-3'],
    [36, 'preview', 'recovery', 'All 30 invoices rendered with no throttled calls', 'run-43']
  ],
  pause: 6,
  question: 'What change tests the limiting resource while leaving quotas intact?',
  choices: ['Cap total in-flight calls below the function reservation', 'Increase the response timeout for each invocation', 'Double the number of dispatchers'],
  answer: 0,
  explanation: 'The rejection names the function reservation, and the sixteenth request arrives while all 15 slots are busy. A shared bound on concurrent calls lets the remaining work wait for capacity.',
  signal: 'Lambda refused an invocation at the function concurrency limit',
  check: 'Compare the function’s reserved concurrency with peak simultaneous invocations from all event sources and callers.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' && /\bReservedFunctionConcurrentInvocationLimitExceeded\b/i.test(r.message))
  }
}
