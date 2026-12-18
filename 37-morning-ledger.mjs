export default {
  id: 'morning-ledger',
  title: 'The first shift looks empty',
  topic: 'App logic',
  summary: 'An overnight report puts the opening sales into the previous business day.',
  events: [
    [0, 'till', 'info', 'Sale A12 captured local=2026-06-02T00:15:00+05:30', 'shift-a'],
    [0.1, 'ledger', 'info', 'Sale A12 stored at 2026-06-01T18:45:00Z', 'shift-a'],
    [2, 'report', 'deploy', 'Daily rollup moved to a UTC worker', 'shift-b'],
    [7, 'report', 'warn', 'Sale A12 business_date=2026-06-02 bucket_date=2026-06-01', 'shift-c'],
    [8, 'report', 'error', 'Opening shift total 0 with 14 receipts', 'shift-c'],
    [13, 'ledger', 'info', 'All 14 sales stored, timestamps match till instants', 'shift-c'],
    [54, 'report', 'deploy', 'Derive day boundaries in the store timezone before grouping', 'shift-d'],
    [61, 'report', 'recovery', 'Rebuilt both dates, opening shift now contains all 14 receipts', 'shift-e']
  ],
  pause: 5,
  question: 'How would you distinguish a grouping error from lost sales?',
  choices: ['Look for delayed till acknowledgements', 'Count records that lack a receipt number', 'Trace a midnight sale through both date buckets'],
  answer: 2,
  explanation: 'The till and ledger timestamps represent the same instant on different calendar dates. A rollup using the worker timezone can assign a valid sale to the wrong day. Compare both buckets before replaying any sales.',
  signal: 'The business date differs from the reporting bucket date',
  check: 'Check the timezone and cutoff used to derive both dates for the same record near local midnight.',
  detect(rows) {
    return rows.find(({ message }) => {
      const business = /\bbusiness_date=(\d{4}-\d{2}-\d{2})\b/i.exec(message)?.[1]
      const bucket = /\bbucket_date=(\d{4}-\d{2}-\d{2})\b/i.exec(message)?.[1]
      return business && bucket && business !== bucket
    })
  }
}
