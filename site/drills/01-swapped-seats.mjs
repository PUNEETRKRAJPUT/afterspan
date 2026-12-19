export default {
  id: 'swapped-seats',
  title: 'Two seats, one cancellation',
  topic: 'Databases',
  summary: 'Two seat swaps start together. Only one reaches the confirmation page.',
  events: [
    [0, 'booking', 'info', 'Swap A4 for B9 requested', 'swap-82'],
    [0.1, 'booking', 'info', 'Swap B9 for A4 requested', 'swap-83'],
    [0.2, 'postgres', 'info', 'Locked A4, waiting for B9', 'swap-82'],
    [0.3, 'postgres', 'info', 'Locked B9, waiting for A4', 'swap-83'],
    [1.3, 'postgres', 'error', 'SQLSTATE 40P01 deadlock detected', 'swap-83'],
    [1.4, 'booking', 'warn', 'Transaction rolled back', 'swap-83'],
    [1.6, 'booking', 'info', 'Swap committed', 'swap-82'],
    [43, 'booking', 'deploy', 'Both swap paths lock seats in ascending ID order', 'fix-23'],
    [46, 'postgres', 'recovery', 'Concurrent swap test completed without a lock cycle', 'test-27']
  ],
  pause: 6,
  question: 'What prevents this specific cycle on the next pair of requests?',
  choices: ['Raise the lock wait limit', 'Lock both seats in a consistent order', 'Add a connection for each swap'],
  answer: 1,
  explanation: 'Each transaction holds the seat the other one needs. If both paths lock the lower seat ID first, the second request waits before it can hold the other seat.',
  signal: 'A database transaction was chosen as a deadlock victim',
  check: 'Compare the lock order of both statements in the deadlock report, including writes made by triggers.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      !/\bno deadlock detected\b/i.test(r.message) && /\b(?:SQLSTATE[ :=]{1,4}40P01|deadlock detected|deadlock found when trying to get lock)\b/i.test(r.message))
  }
}
