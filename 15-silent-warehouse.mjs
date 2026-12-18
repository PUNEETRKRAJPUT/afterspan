export default {
  id: 'silent-warehouse',
  title: 'A quiet warehouse on a busy day',
  topic: 'Queues',
  summary: 'Orders reach the database, but the warehouse sees no new picking tasks.',
  events: [
    [0, 'orders', 'info', 'Order 839 and outbox event P15 committed in one transaction', 'order-839'],
    [2, 'relay', 'warn', 'Publisher paused for a configuration reload', 'reload-8'],
    [9, 'broker', 'info', 'Warehouse topic accepted a test event', 'probe-1'],
    [10, 'warehouse', 'info', 'Test event consumed, consumer lag 0', 'probe-1'],
    [43, 'relay', 'warn', 'Outbox pending=27 oldest_age_s=43', 'backlog-1'],
    [84, 'relay', 'error', 'Outbox pending=61 oldest_age_s=84', 'backlog-2'],
    [86, 'warehouse', 'warn', 'Missing task for paid order 839', 'order-839'],
    [91, 'relay', 'info', 'Resume publisher from unsent records with original event IDs', 'reload-8'],
    [92, 'broker', 'info', 'Acknowledged event P15', 'order-839'],
    [94, 'warehouse', 'recovery', 'Picking task for order 839 created once', 'order-839'],
    [99, 'relay', 'recovery', 'Outbox pending=0 oldest_age_s=0', 'backlog-3']
  ],
  pause: 7,
  question: 'Where should you look first for the missing picking tasks?',
  choices: ['The consumer offset reset policy', 'The database transaction for a second copy of the order', 'The relay between committed outbox rows and the broker'],
  answer: 2,
  explanation: 'A broker probe reaches the warehouse while the age and count of unsent records grow. Consumer lag only measures work already in the broker. Check the paused relay before replaying events with their original IDs.',
  signal: 'An outbox has pending events older than 60 seconds',
  check: 'Inspect the oldest unsent row and compare the relay’s last successful publish and broker acknowledgement times.',
  detect(rows) {
    return rows.find(r => {
      if (r.level === 'recovery') return false
      if (!/\boutbox\b/i.test(r.message)) return false
      const count = /\bpending=(\d{1,12})(?=\s|$)/i.exec(r.message)
      const age = /\boldest_age_s=(\d{1,12}(?:\.\d{1,3})?)(?=\s|$)/i.exec(r.message)
      return count && age && Number(count[1]) > 0 && Number(age[1]) > 60
    })
  }
}
