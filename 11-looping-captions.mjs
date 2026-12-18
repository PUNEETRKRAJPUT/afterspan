export default {
  id: 'looping-captions',
  title: 'The captions start over',
  topic: 'Kafka',
  summary: 'Caption workers repeatedly pick up the same batch despite healthy broker connections.',
  events: [
    [0, 'captions', 'info', 'Polled 20 clips, partition 3, first offset 710', 'batch-710'],
    [0.1, 'captions', 'info', 'Processing sequentially, estimated 2 seconds per clip', 'batch-710'],
    [20, 'kafka', 'info', 'Consumer heartbeat acknowledged', 'group-8'],
    [30.2, 'captions', 'warn', 'Consumer poll timeout has expired, max.poll.interval.ms=30000', 'batch-710'],
    [31, 'kafka', 'warn', 'Partition 3 reassigned to worker 2 at offset 710', 'group-9'],
    [40, 'captions', 'error', 'CommitFailedException after processing all 20 clips', 'batch-710'],
    [61, 'captions', 'deploy', 'Set max.poll.records to 5 and track the interval between polls', 'tune-3'],
    [64, 'captions', 'info', 'Polled 5 clips at offset 710 after group stabilized', 'batch-711'],
    [74, 'kafka', 'recovery', 'Committed next offset 715, partition 3 still assigned', 'batch-711']
  ],
  pause: 6,
  question: 'Which adjustment gives this worker time to poll again before the deadline?',
  choices: ['Fetch only five clips per poll', 'Reduce the heartbeat interval', 'Increase the number of records per batch'],
  answer: 0,
  explanation: 'Twenty clips need about 40 seconds on one worker, beyond the 30-second poll budget. Heartbeats alone cannot keep a consumer that stops polling in the group. Five clips should take about ten seconds.',
  signal: 'A Kafka consumer exceeded the interval between polls',
  check: 'Compare the slowest batch processing time with max.poll.interval.ms and inspect rebalances around commit failures.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:consumer poll timeout has expired|max\.poll\.interval\.ms\s{1,4}(?:was )?exceeded|maximum poll interval.{0,70}exceeded)\b/i.test(r.message))
  }
}
