export default {
  id: 'missing-drafts',
  title: 'Old drafts still open',
  topic: 'Caching',
  summary: 'Writers can read yesterday’s drafts, but saving a new one fails.',
  events: [
    [0, 'editor', 'info', 'Loaded draft 82 from the database', 'read-82'],
    [2, 'preview', 'deploy', 'Store full preview images alongside draft metadata', 'build-9'],
    [28, 'redis', 'warn', 'Memory 1027 MiB, maxmemory 1024 MiB, policy noeviction', 'mem-1'],
    [29, 'redis', 'error', 'OOM command not allowed when used memory > maxmemory', 'save-83'],
    [30, 'editor', 'error', 'Unable to stage draft 83 for review', 'save-83'],
    [31, 'redis', 'info', 'GET preview-82 succeeded, evicted_keys 0', 'read-82'],
    [38, 'preview', 'deploy', 'Stop writing images and keep references to durable originals', 'build-10'],
    [57, 'redis', 'info', 'Expired temporary previews, memory 810 MiB', 'mem-2'],
    [58, 'editor', 'recovery', 'Draft 83 staged successfully after retry', 'save-83']
  ],
  pause: 6,
  question: 'Why can a read succeed while a write fails?',
  choices: ['The replica is still catching up', 'The memory cap blocks growth and eviction is disabled', 'The draft key has already expired'],
  answer: 1,
  explanation: 'The deployment adds large values to a store already above its memory limit. With noeviction, Redis can continue serving existing data while rejecting writes that need memory.',
  signal: 'Redis rejected a write at the configured memory limit',
  check: 'Compare memory usage and maxmemory, inspect the eviction policy and sample the sizes and lifetimes of newly added keys.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\bOOM command not allowed when used memory > ['"]?maxmemory\b/i.test(r.message))
  }
}
