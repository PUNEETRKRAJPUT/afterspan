export default {
  id: 'pickup-window',
  title: 'The pickup slots vanish',
  topic: 'API',
  summary: 'An older kiosk can still list delivery windows but can no longer reserve one.',
  events: [
    [0, 'kiosk', 'info', 'GET /slots 200 available=12', 'slot-a'],
    [3, 'booking', 'deploy', 'Activated v3 reservation validation', 'slot-b'],
    [8, 'kiosk', 'info', 'POST /reserve keys=[slotId,locationId]', 'slot-c'],
    [8.1, 'booking', 'error', 'validation failed missing required field pickupZone', 'slot-c'],
    [8.2, 'kiosk', 'warn', 'POST /reserve 422 reservation rejected', 'slot-c'],
    [9, 'booking', 'info', 'Write count for rejected reservation 0', 'slot-c'],
    [17, 'booking', 'info', 'v2 request fixture has locationId without pickupZone', 'slot-d'],
    [39, 'booking', 'deploy', 'Restored v2 adapter for clients sending locationId', 'slot-e'],
    [44, 'kiosk', 'recovery', 'POST /reserve 201 pickup confirmed', 'slot-f']
  ],
  pause: 5,
  question: 'Which experiment isolates the regression?',
  choices: ['Replay a saved kiosk payload against both validators', 'Check whether all twelve slots sold out', 'Increase the reservation transaction timeout'],
  answer: 0,
  explanation: 'The logged payload lacks the field named by the new validator. Running the same fixture through both versions reveals a breaking requirement independently of the available inventory.',
  signal: 'Request validation reports a missing required field',
  check: 'Compare a redacted payload with the required properties of the schema version that handled it.',
  detect(rows) {
    return rows.find(({ message, level }) =>
      ['error', 'warn'].includes(level) &&
      /\b(?:missing required (?:field|property|parameter)|must have required property|field required)\b/i.test(message))
  }
}
