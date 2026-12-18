export default {
  id: 'last-song',
  title: 'The playlist stops growing',
  topic: 'Runtime',
  summary: 'Imports work after every restart and stall again near the thousandth track.',
  events: [
    [0, 'importer', 'info', 'New process started with 24 open descriptors and a soft limit of 1024', 'job-8'],
    [16, 'reader', 'warn', '500 tracks scanned, 498 source streams still open', 'job-8'],
    [34, 'reader', 'warn', '999 tracks scanned, 998 source streams still open', 'job-8'],
    [35, 'importer', 'error', 'EMFILE too many open files while opening track 1001', 'job-8'],
    [36, 'importer', 'error', 'EMFILE while creating a status socket', 'job-8'],
    [46, 'reader', 'info', 'File handles remain open after metadata extraction', 'job-8'],
    [91, 'reader', 'deploy', 'Close each stream on completion, failure and cancellation', 'reader-2'],
    [136, 'importer', 'recovery', '2000 tracks scanned with at most 32 open descriptors', 'job-9']
  ],
  pause: 5,
  question: 'What would explain both a file open and a socket failing in the same process?',
  choices: ['The process has consumed its file descriptor allowance', 'The audio volume has run out of inodes', 'The file parser rejects a codec used on track 1001'],
  answer: 0,
  explanation: 'Files and sockets share the process descriptor table. The count of open streams rises with each track, so inspect whether the reader releases handles on every exit path.',
  signal: 'A process reached its file descriptor limit',
  check: 'Compare open descriptor counts by type with the process soft limit and inspect which files or sockets accumulate over time.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:EMFILE|too many open files \(os error 24\))(?=\W|$)/i.test(r.message))
  }
}
