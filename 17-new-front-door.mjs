export default {
  id: 'new-front-door',
  title: 'The new front door',
  topic: 'Certificates',
  summary: 'A second checkout hostname reaches the edge but never reaches the application.',
  events: [
    [0, 'checkout', 'info', 'Original host completed a payment preview', 'pay-8'],
    [3, 'edge', 'deploy', 'Added the checkout alias to the public listener', 'alias-1'],
    [4, 'client', 'info', 'Alias resolved to the same listener as the original host', 'pay-9'],
    [4.04, 'edge', 'info', 'Presented certificate serial 72 for checkout alias', 'pay-9'],
    [4.06, 'client', 'error', 'ERR_TLS_CERT_ALTNAME_INVALID during payment preview', 'pay-9'],
    [9, 'client', 'info', 'Original host verified successfully with serial 72', 'pay-10'],
    [48, 'edge', 'deploy', 'Bound certificate serial 81 covering both names to the listener', 'alias-2'],
    [51, 'client', 'recovery', 'Alias verified and payment preview completed', 'pay-11']
  ],
  pause: 6,
  question: 'What would confirm why only the alias fails?',
  choices: ['Compare the alias with the certificate names returned for its SNI', 'Inspect the checkout route permissions', 'Compare the certificate expiration date on both requests'],
  answer: 0,
  explanation: 'The same certificate works for the original host. Inspect the subject alternative names on the certificate selected for the alias, since a valid chain can still identify a different host.',
  signal: 'TLS rejected the requested host name',
  check: 'Inspect the certificate served with the failing server name and verify that its subject alternative names cover the requested host.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:ERR_TLS_CERT_ALTNAME_INVALID|hostname\/IP does not match certificate|certificate (?:subject name|hostname) mismatch|no alternative certificate subject name matches)\b/i.test(r.message))
  }
}
