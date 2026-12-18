export default {
  id: 'contract-bundle',
  title: 'Only the signed bundle fails',
  topic: 'API',
  summary: 'Single-page documents reach the archive. A combined contract never appears.',
  events: [
    [0, 'edge', 'info', 'POST /archive 201 request_bytes=238041', 'bundle-a'],
    [5, 'portal', 'info', 'Combined 17 pages into 6312014 bytes', 'bundle-b'],
    [5.2, 'edge', 'error', 'client intended to send too large body 6312014 bytes', 'bundle-b'],
    [5.3, 'edge', 'warn', 'POST /archive 413 Content Too Large upstream=none', 'bundle-b'],
    [5.5, 'portal', 'error', 'Signed contract waiting for archive receipt', 'bundle-b'],
    [16, 'edge', 'info', 'Route body limit 5242880 bytes, archive allows 8388608', 'bundle-c'],
    [42, 'edge', 'deploy', 'Aligned /archive limit with the approved 8 MiB contract', 'bundle-d'],
    [47, 'archive', 'info', 'Stored 6312014 bytes, checksum verified', 'bundle-e'],
    [47.3, 'portal', 'recovery', 'Archive receipt linked to all 17 pages', 'bundle-e']
  ],
  pause: 5,
  question: 'Where should you look for the first effective size limit?',
  choices: ['The PDF renderer', 'The archive storage quota', 'The edge route handling the POST'],
  answer: 2,
  explanation: 'The edge recorded 413 with no upstream selected. Compare the request length against the specific route limit and the agreed archive limit before changing either one.',
  signal: 'Request body exceeds an HTTP intake limit',
  check: 'Compare the byte count with each gateway and application limit on the upload route.',
  detect(rows) {
    return rows.find(({ message }) => /\b(?:client intended to send too large body|413 (?:content too large|payload too large|request entity too large)|request body too large)\b/i.test(message))
  }
}
