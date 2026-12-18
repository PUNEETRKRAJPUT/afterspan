export default {
  id: 'missing-parcel',
  title: 'A parcel without a tracking update',
  topic: 'Kafka',
  summary: 'Tracking events arrive until a driver attaches a delivery photo.',
  events: [
    [0, 'tracking', 'info', 'Parcel 47 event published, payload 840 bytes', 'parcel-47'],
    [3, 'scanner', 'deploy', 'Attach inline delivery photos to tracking events', 'scan-3'],
    [6, 'tracking', 'info', 'Serialized parcel 48 event, payload 1843021 bytes', 'parcel-48'],
    [6.1, 'producer', 'error', 'RecordTooLargeException serialized size exceeds max.request.size of 1048576 bytes', 'parcel-48'],
    [6.2, 'tracking', 'warn', 'Parcel 48 remains in the local publish queue', 'parcel-48'],
    [8, 'producer', 'info', 'Parcel 49 acknowledged by partition 2, payload 822 bytes', 'parcel-49'],
    [22, 'scanner', 'deploy', 'Store photos separately and send the object reference', 'scan-4'],
    [25, 'producer', 'recovery', 'Parcel 48 acknowledged by partition 2, payload 926 bytes', 'parcel-48']
  ],
  pause: 6,
  question: 'Which change keeps large photos out of the Kafka request budget?',
  choices: ['Lower the consumer batch size', 'Store the photo separately and publish a reference', 'Increase the producer acknowledgement timeout'],
  answer: 1,
  explanation: 'The serialized event exceeds the producer limit before it can reach a broker. Small events still get through. Persisting the photo first and publishing its reference keeps event sizes predictable.',
  signal: 'A Kafka producer rejected an oversized serialized record',
  check: 'Measure serialized payloads before sending and compare them with max.request.size and the topic’s batch size limit.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\bRecordTooLargeException\b/i.test(r.message) && /\bmax\.request\.size\b/i.test(r.message))
  }
}
