export default {
  id: 'one-late-kiosk',
  title: 'One stranded kiosk',
  topic: 'Certificates',
  summary: 'A single station stops validating tickets while a neighboring kiosk keeps working.',
  events: [
    [0, 'station', 'info', 'Kiosk 4 resumed after maintenance', 'boot-4'],
    [1, 'clock', 'warn', 'Kiosk 4 time sync unavailable after restart', 'boot-4'],
    [4, 'validator', 'info', 'Kiosk 3 accepted certificate serial 17', 'pass-1'],
    [5, 'validator', 'error', 'CERT_HAS_EXPIRED while verifying serial 17 on kiosk 4', 'pass-2'],
    [5.1, 'station', 'warn', 'Ticket validation paused on kiosk 4', 'pass-2'],
    [8, 'validator', 'info', 'Kiosk 3 verified the same chain again', 'pass-3'],
    [24, 'clock', 'warn', 'Kiosk 4 clock ahead by 43 days, certificate expires in 18 days', 'boot-4'],
    [38, 'clock', 'info', 'Time synchronized on kiosk 4', 'boot-4'],
    [40, 'validator', 'recovery', 'Kiosk 4 accepted serial 17 and validated the ticket', 'pass-4']
  ],
  pause: 6,
  question: 'What should you compare before replacing the certificate everywhere?',
  choices: ['The station DNS search domains', 'Each client clock and the validity dates of the chain', 'The ticket scanner firmware versions'],
  answer: 1,
  explanation: 'One device validates the same chain just a second earlier, and the failing device missed time synchronization. Compare its local time with a trusted clock and the validity window of every certificate in the chain.',
  signal: 'A client reported certificate expiration',
  check: 'Compare the failing client clock with the validity dates of the leaf and intermediate certificates it actually received.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:CERT_HAS_EXPIRED|certificate has expired|certificate expired|ERR_CERT_EXPIRED)\b/i.test(r.message) &&
      !/\bexpired or is not yet valid\b/i.test(r.message))
  }
}
