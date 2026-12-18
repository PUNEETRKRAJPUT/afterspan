export default {
  id: 'last-workers',
  title: 'The last few workers',
  topic: 'Databases',
  summary: 'A worker rollout stalls while queries on existing sessions stay fast.',
  events: [
    [0, 'postgres', 'info', '100 connections allowed, 3 reserved, 17 already in use', 'pool-7'],
    [2, 'scheduler', 'deploy', 'Start 10 additional workers', 'scale-11'],
    [3, 'worker', 'info', 'Pool minimum 10 connections per worker', 'scale-11'],
    [5, 'postgres', 'warn', '97 client sessions open, 84 idle', 'pool-8'],
    [6, 'postgres', 'error', 'SQLSTATE 53300 remaining connection slots are reserved', 'boot-9'],
    [7, 'worker', 'error', 'Readiness check failed while connecting', 'boot-9'],
    [9, 'worker', 'info', 'Query on existing session finished in 4 ms', 'run-6'],
    [26, 'scheduler', 'deploy', 'Roll workers gradually with pools capped at 6', 'scale-12'],
    [41, 'postgres', 'info', '77 sessions open at peak', 'pool-9'],
    [42, 'worker', 'recovery', 'All 10 new workers ready', 'scale-12']
  ],
  pause: 7,
  question: 'Which change fits the new workers inside the database budget?',
  choices: ['Increase the pool minimum to 12', 'Lengthen query timeouts', 'Cap each new pool at 6 connections'],
  answer: 2,
  explanation: 'The database has 80 ordinary slots left before the rollout. Ten pools asking for ten sessions each need 100 slots, even when idle. A cap of six leaves room for other clients.',
  signal: 'PostgreSQL refused connections at its session limit',
  check: 'Count sessions by application and compare total pool capacity during a rollout with the ordinary slots available.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:SQLSTATE[ :=]{1,4}53300|remaining connection slots are reserved|sorry, too many clients already)\b/i.test(r.message))
  }
}
