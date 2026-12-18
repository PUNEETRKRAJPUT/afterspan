export default {
  id: 'parcel-detour',
  title: 'Delivered, then back on the van',
  topic: 'Integration',
  summary: 'Parcel tracking moves backwards minutes after a courier confirms delivery.',
  events: [
    [0, 'courier', 'info', 'Parcel P4 delivered at revision 83', 'parcel-a'],
    [0.4, 'tracking', 'info', 'Applied revision 83 to P4', 'parcel-a'],
    [28, 'courier', 'info', 'Delayed scan uploaded for P4, revision 82', 'parcel-b'],
    [28.2, 'tracking', 'warn', 'Applied update parcel=P4 previous_revision=83 incoming_revision=82', 'parcel-b'],
    [29, 'portal', 'error', 'Delivery confirmation missing, state now out_for_delivery', 'parcel-c'],
    [35, 'courier', 'info', 'Source of record still shows delivered at revision 83', 'parcel-d'],
    [71, 'tracking', 'deploy', 'Accept only newer revisions in the parcel update transaction', 'parcel-e'],
    [75, 'tracking', 'info', 'Reconciled P4 with courier revision 83', 'parcel-f'],
    [77, 'portal', 'recovery', 'Delivered state survives replay of the delayed scan', 'parcel-g']
  ],
  pause: 5,
  question: 'Which guard preserves the newest state when scans arrive out of order?',
  choices: ['Prefer the scan with the latest upload time', 'Compare revisions for this parcel in the update transaction', 'Refresh the tracking page more often'],
  answer: 1,
  explanation: 'The delayed scan arrived later but carried an older revision. A conditional write using the authoritative per-parcel revision prevents a late event from overwriting a newer state even when two consumers run together.',
  signal: 'An applied update has a lower revision than the previous state',
  check: 'Verify that revisions are monotonic for the same entity and the comparison occurs in the write transaction.',
  detect(rows) {
    return rows.find(({ message }) => {
      if (!/^applied update\b/i.test(message)) return false
      const before = /\bprevious_revision=(\d+)\b/i.exec(message)?.[1]
      const incoming = /\bincoming_revision=(\d+)\b/i.exec(message)?.[1]
      return Number(incoming) < Number(before)
    })
  }
}
