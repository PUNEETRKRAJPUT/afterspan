export default {
  id: 'overlapping-exports',
  title: 'Two workers, one export',
  topic: 'Queues',
  summary: 'A large report starts rendering on a second worker before the first worker finishes.',
  events: [
    [0, 'queue', 'info', 'Worker A received job J18 with 30 seconds of visibility', 'export-18'],
    [1, 'renderer', 'info', 'Worker A started a 70-second render', 'export-18'],
    [21, 'renderer', 'info', 'Worker A completed page 20 of 70', 'export-18'],
    [30, 'queue', 'warn', 'Visibility timeout expired for message J18', 'export-18'],
    [31, 'queue', 'info', 'Worker B received job J18, delivery number 2', 'retry-18'],
    [32, 'renderer', 'warn', 'Worker A and worker B both rendering job J18', 'retry-18'],
    [35, 'renderer', 'info', 'Worker B found the active job record and skipped duplicate work', 'retry-18'],
    [71, 'renderer', 'info', 'Worker A stored one result under the unique job ID', 'export-18'],
    [83, 'renderer', 'deploy', 'Renew visibility every 15 seconds while a render makes progress', 'tune-5'],
    [157, 'queue', 'recovery', 'Next 70-second job completed and acknowledged after one delivery', 'export-19']
  ],
  pause: 6,
  question: 'How should workers handle reports with variable rendering time?',
  choices: ['Renew visibility while work progresses and make writes idempotent', 'Delete each message immediately after receiving it', 'Reduce the visibility window to speed up retries'],
  answer: 0,
  explanation: 'The original delivery became visible again after 30 seconds, well before the 70-second render finished. Renewing visibility reduces overlap. A unique result per job still protects against duplicate deliveries.',
  signal: 'A queue reported an expired message visibility timeout',
  check: 'Compare processing duration with the visibility window and inspect the worker’s renewal and acknowledgement history.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:message )?visibility timeout (?:has )?expired\b/i.test(r.message) && /\b(?:job|message|queue|sqs)\b/i.test(r.message))
  }
}
