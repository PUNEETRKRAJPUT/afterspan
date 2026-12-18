export default {
  id: 'stuck-score',
  title: 'A score frozen at halftime',
  topic: 'Caching',
  summary: 'The scoreboard still serves results after maintenance, but new goals never appear.',
  events: [
    [0, 'scoreboard', 'info', 'Goal 21 recorded through node A', 'goal-21'],
    [4, 'sentinel', 'info', 'Promoted node B, node A now follows B', 'switch-3'],
    [10, 'scoreboard', 'info', 'Pooled writer connected to node A', 'goal-22'],
    [10.1, 'redis', 'error', "READONLY You can't write against a read only replica.", 'goal-22'],
    [10.2, 'scoreboard', 'warn', 'Goal 22 pending in the event log', 'goal-22'],
    [11, 'redis', 'info', 'ZRANGE on node A returned the previous standings', 'view-9'],
    [15, 'scoreboard', 'info', 'Refresh primary address through Sentinel and replace stale writer', 'switch-3'],
    [16, 'redis', 'info', 'Node B accepted goal 22 using its unique event ID', 'goal-22'],
    [17, 'scoreboard', 'recovery', 'Updated standings visible to viewers', 'view-10']
  ],
  pause: 6,
  question: 'Where should the scoreboard send the pending update?',
  choices: ['To node A after waiting for replication', 'To both nodes at once', 'To the current primary after refreshing discovery'],
  answer: 2,
  explanation: 'The old writer is now connected to a replica. Replication can make reads look healthy even when the client is sending every write to the wrong server. Verify the new primary before replaying pending events.',
  signal: 'Redis refused a write on a read-only replica',
  check: 'Compare the role of the writer connection with the primary address returned by the discovery service.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\bREADONLY\b.{0,55}\bwrite against a read[- ]only (?:replica|slave)\b/i.test(r.message))
  }
}
