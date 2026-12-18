export default {
  id: 'cut-short',
  title: 'The unfinished contact sheet',
  topic: 'Containers',
  summary: 'A photo worker vanishes halfway through a large album and immediately starts over.',
  events: [
    [0, 'processor', 'info', 'Album 26 finished with two decoders active', 'album-26'],
    [7, 'release', 'deploy', 'Raised decoder concurrency from two to eight', 'images-3'],
    [10, 'processor', 'info', 'Album 27 opened eight full-resolution images', 'album-27'],
    [12, 'runtime', 'warn', 'Worker memory at 510 MiB of 512 MiB, node has 6 GiB free', 'album-27'],
    [13, 'runtime', 'error', 'Container terminated reason OOMKilled exit code 137', 'album-27'],
    [19, 'processor', 'warn', 'Worker restarted and reclaimed album 27', 'album-27'],
    [21, 'release', 'deploy', 'Restored two concurrent decoders', 'images-4'],
    [54, 'processor', 'recovery', 'Album 27 completed with peak memory of 246 MiB', 'album-27']
  ],
  pause: 6,
  question: 'Which change best tests whether parallel decoding caused this restart?',
  choices: ['Extend the worker lease', 'Return to two decoders and measure peak memory on album 27', 'Move the worker to a node with more free RAM'],
  answer: 1,
  explanation: 'The runtime reports an out-of-memory termination as the worker approaches its own limit. Replaying the same album with fewer simultaneous images isolates the change in memory demand.',
  signal: 'A container reported an out-of-memory termination',
  check: 'Compare the last termination reason and memory peak with the container limit, node pressure and concurrency at the time.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\bOOMKilled\b/i.test(r.message) &&
      !/\bOOMKilled["']?[ :=]{1,4}(?:false|0)\b/i.test(r.message))
  }
}
