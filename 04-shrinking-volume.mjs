export default {
  id: 'shrinking-volume',
  title: 'The shrinking volume',
  topic: 'Databases',
  summary: 'A database volume loses free space while table sizes and request volume stay flat.',
  events: [
    [0, 'storage', 'info', 'Table size stable at 340 GiB, disk free 32 GiB', 'disk-1'],
    [4, 'changefeed', 'error', 'Export reader stopped after an invalid configuration', 'feed-4'],
    [18, 'postgres', 'info', 'WAL generation 42 MiB per second, archive current', 'wal-8'],
    [67, 'postgres', 'warn', 'Replication slot export inactive, retained WAL 2600 MiB', 'feed-4'],
    [98, 'postgres', 'warn', 'Replication slot export inactive, retained WAL 3900 MiB', 'feed-4'],
    [100, 'storage', 'warn', 'Remaining space 28 GiB, growth concentrated in pg_wal', 'disk-2'],
    [111, 'changefeed', 'deploy', 'Restore reader configuration and resume from saved offset', 'feed-4'],
    [181, 'postgres', 'info', 'Replication slot export active, retained WAL 24 MiB', 'feed-4'],
    [221, 'storage', 'recovery', 'WAL directory stopped growing after checkpoint', 'disk-3']
  ],
  pause: 6,
  question: 'Which check best explains the extra disk use?',
  choices: ['Compare table index sizes', 'Measure free space in the application cache', 'Check the export slot’s restart LSN and reader state'],
  answer: 2,
  explanation: 'A stopped consumer can leave a replication slot holding old write-ahead log segments. The rising retained bytes track the disk loss. Restoring the reader lets the slot advance without discarding changes.',
  signal: 'An inactive replication slot retains at least 1 GiB of WAL',
  check: 'Compare restart_lsn with the current WAL position in pg_replication_slots and confirm which consumer owns the slot.',
  detect(rows) {
    return rows.find(r => {
      if (r.level === 'recovery') return false
      if (!/\breplication slot\b.{0,80}\b(?:inactive|active=false)\b/i.test(r.message)) return false
      const m = /\bretained WAL[ :=]{1,4}(\d{1,12}(?:\.\d{1,3})?)\s?(MiB|GiB)\b/i.exec(r.message)
      return m && Number(m[1]) * (m[2].toLowerCase() === 'gib' ? 1024 : 1) >= 1024
    })
  }
}
