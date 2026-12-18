export default {
  id: 'long-pause',
  title: 'A report that never prints',
  topic: 'Runtime',
  summary: 'A Java report worker spends a full minute on the last few pages of an export.',
  events: [
    [0, 'worker', 'info', 'Export 12 started with a 1 GiB Java heap', 'print-12'],
    [20, 'renderer', 'info', '8200 rendered pages retained for the final merge', 'print-12'],
    [32, 'jvm', 'warn', 'Full GC reduced heap from 1019 MiB to 1015 MiB', 'print-12'],
    [45, 'jvm', 'warn', 'Full GC reduced heap from 1020 MiB to 1018 MiB', 'print-12'],
    [82, 'jvm', 'error', 'java.lang.OutOfMemoryError GC overhead limit exceeded', 'print-12'],
    [83, 'worker', 'error', 'Export failed before the output file closed', 'print-12'],
    [141, 'renderer', 'deploy', 'Stream completed pages to the writer in batches of 50', 'render-5'],
    [194, 'jvm', 'info', 'Heap after collection stable at 186 MiB', 'print-13'],
    [208, 'worker', 'recovery', 'Same report exported with all 8450 pages', 'print-13']
  ],
  pause: 6,
  question: 'Which evidence would distinguish retained pages from short-lived allocations?',
  choices: ['Compare the file writer request timeout', 'Inspect the CPU quota on the report queue', 'Inspect live objects after full collections and their retaining references'],
  answer: 2,
  explanation: 'Two full collections reclaim only a few MiB while thousands of pages remain referenced. Compare retained objects with the renderer’s batch size to see whether completed pages can be released earlier.',
  signal: 'The JVM exceeded its garbage collection overhead limit',
  check: 'Inspect post-collection heap usage, live-object counts and retaining references around the failing workload.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' && /\bGC overhead limit exceeded\b/i.test(r.message))
  }
}
