export default {
  id: 'double-points',
  title: 'A lesson worth twice as much',
  topic: 'Queues',
  summary: 'One completed lesson awards two sets of points when a worker restarts.',
  events: [
    [0, 'lessons', 'info', 'Lesson 17 completed, emitted event E316', 'lesson-17'],
    [0.1, 'queue', 'info', 'Worker A received event E316', 'award-41'],
    [0.3, 'rewards', 'info', 'Points credited event_id=E316 entry_id=R71', 'award-41'],
    [0.4, 'queue', 'warn', 'Worker A disconnected before acknowledgement', 'award-41'],
    [5, 'queue', 'info', 'Worker B received event E316 again', 'award-42'],
    [5.2, 'rewards', 'info', 'Points credited event_id=E316 entry_id=R72', 'award-42'],
    [7, 'lessons', 'warn', 'Lesson 17 shows 20 points instead of 10', 'lesson-17'],
    [55, 'rewards', 'deploy', 'Reconcile the extra entry and enforce a unique award per event', 'fix-6'],
    [59, 'rewards', 'recovery', 'Replay of E316 returned R71, lesson balance 10', 'award-43']
  ],
  pause: 7,
  question: 'What prevents the extra award if a worker crashes right after the write?',
  choices: ['Generate a new event ID on each retry', 'Acknowledge the event before writing', 'Enforce a unique event ID in the award transaction'],
  answer: 2,
  explanation: 'The event ID is stable across attempts but the two ledger entry IDs differ. The first award survived the crash. A uniqueness constraint in the same transaction makes another delivery harmless.',
  signal: 'Two distinct points entries share an event ID in one service',
  check: 'Group award records by event ID and confirm the deduplication record is committed atomically with the award.',
  detect(rows) {
    const entries = new Map()
    for (const row of rows) {
      if (row.level === 'recovery') continue
      const m = /\bpoints credited event_id=([\w.-]{1,128}) entry_id=([\w.-]{1,128})(?=\s|$)/i.exec(row.message)
      if (!m) continue
      const key = JSON.stringify([row.service, m[1]])
      if (entries.has(key) && entries.get(key) !== m[2]) return row
      entries.set(key, m[2])
    }
  }
}
