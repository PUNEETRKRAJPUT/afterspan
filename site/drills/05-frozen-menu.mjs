export default {
  id: 'frozen-menu',
  title: 'The menu stops loading',
  topic: 'Databases',
  summary: 'A fast product lookup starts waiting behind a schema change during a long report.',
  events: [
    [0, 'reporter', 'info', 'Started a long read on products in session 26', 'report-7'],
    [2, 'catalog', 'info', 'Menu lookup completed in 8 ms', 'menu-1'],
    [4, 'migration', 'deploy', 'Session 53 submitted ALTER TABLE products ADD COLUMN label text', 'ddl-53'],
    [5, 'postgres', 'warn', 'Process 53 still waiting for AccessExclusiveLock on relation products after 1000 ms', 'ddl-53'],
    [6, 'postgres', 'warn', 'Session 53 blocked by 26, menu session 88 blocked by 53', 'menu-2'],
    [8, 'catalog', 'error', 'Menu request exceeded its deadline', 'menu-2'],
    [10, 'migration', 'info', 'Canceled waiting statement and rolled back session 53', 'ddl-53'],
    [11, 'catalog', 'recovery', 'Menu lookup completed in 9 ms while report continues', 'menu-3'],
    [87, 'migration', 'recovery', 'Retried after report with a short lock timeout, column added', 'ddl-54']
  ],
  pause: 6,
  question: 'How can you restore menu traffic while allowing the report to finish?',
  choices: ['Build another index on products', 'Cancel the waiting migration and retry it later', 'Run more report workers'],
  answer: 1,
  explanation: 'The report holds a read lock. The queued exclusive request blocks later readers even before the schema change runs. Withdrawing that request lets the compatible readers proceed.',
  signal: 'A PostgreSQL access-exclusive lock request is waiting',
  check: 'Use pg_blocking_pids to follow the wait chain from a slow read to the waiting statement and the original lock holder.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:still waiting for|waiting to acquire)\s{1,4}(?:AccessExclusiveLock|ACCESS EXCLUSIVE(?: LOCK)?)\b/i.test(r.message))
  }
}
