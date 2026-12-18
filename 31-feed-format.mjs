export default {
  id: 'feed-format',
  title: 'A partner feed goes quiet',
  topic: 'API',
  summary: 'The same stock update works in a staging client and fails from a store terminal.',
  events: [
    [0, 'intake', 'info', 'POST /stock 202 content-type=application/json', 'feed-a'],
    [2, 'store', 'deploy', 'Installed export adapter 4 on terminal 8', 'feed-b'],
    [4, 'store', 'info', 'POST /stock 642 bytes content-type=text/plain', 'feed-c'],
    [4.1, 'intake', 'warn', 'POST /stock 415 Unsupported Media Type', 'feed-c'],
    [4.2, 'store', 'error', 'No update receipt for batch 620', 'feed-c'],
    [11, 'intake', 'info', 'JSON parser skipped for text/plain', 'feed-c'],
    [33, 'store', 'deploy', 'Send serialized JSON with application/json header', 'feed-d'],
    [36, 'intake', 'recovery', 'POST /stock 202 batch 620 persisted', 'feed-e'],
    [37, 'store', 'info', 'Receipt recorded for batch 620', 'feed-e']
  ],
  pause: 5,
  question: 'What should you compare first between the two clients?',
  choices: ['The update batch size', 'The request media type and serialized body', 'The polling interval for receipts'],
  answer: 1,
  explanation: 'The server rejects the request before it can issue a receipt. The successful request declares JSON while the failed one declares plain text. Check both the bytes and their declared format before changing the adapter.',
  signal: 'HTTP 415 rejects a request format',
  check: 'Inspect Content-Type and Content-Encoding alongside the endpoint contract for the failed request.',
  detect(rows) {
    return rows.find(({ message }) => /\b415\s+unsupported media type\b/i.test(message) || /\b(?:http(?:\/[\d.]+)?\s+|status(?:_code)?[= ]+)415\b/i.test(message))
  }
}
