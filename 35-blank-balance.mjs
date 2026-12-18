export default {
  id: 'blank-balance',
  title: 'A balance disappears behind a 200',
  topic: 'API',
  summary: 'The profile page loads names and photos while every balance shows a dash.',
  events: [
    [0, 'web', 'info', 'Requested AccountOverview with profile and balance', 'view-a'],
    [0.2, 'profile', 'info', 'Profile lookup completed in 21 ms', 'view-a'],
    [0.3, 'graph', 'warn', 'GraphQL response http=200 errors=1 path=account.balance', 'view-a'],
    [0.4, 'web', 'info', 'AccountOverview 200 profile rendered', 'view-a'],
    [0.5, 'web', 'warn', 'No value for account.balance', 'view-a'],
    [6, 'graph', 'error', 'Balance resolver called retired ledger operation', 'view-a'],
    [24, 'graph', 'deploy', 'Moved balance resolver to current ledger operation', 'view-b'],
    [26, 'graph', 'info', 'GraphQL response http=200 errors=0', 'view-c'],
    [26.2, 'web', 'recovery', 'Profile and balance rendered together', 'view-c']
  ],
  pause: 5,
  question: 'Which evidence narrows the problem to a particular field?',
  choices: ['The profile lookup duration', 'The HTTP success rate', 'The GraphQL error path and resolver logs'],
  answer: 2,
  explanation: 'The transport succeeded while the GraphQL response recorded an error at account.balance. Trace the resolver for that path and retain the successful fields while the missing one is repaired.',
  signal: 'GraphQL returned HTTP 200 with at least one field error',
  check: 'Inspect the errors array and trace the resolver named by its path for the same request.',
  detect(rows) {
    return rows.find(({ message }) =>
      /\bgraphql\b/i.test(message) && /\b(?:http|status)(?:[= ]|\/\d(?:\.\d)? )200\b/i.test(message) &&
      Number(/\berrors?=(\d+)\b/i.exec(message)?.[1]) > 0)
  }
}
