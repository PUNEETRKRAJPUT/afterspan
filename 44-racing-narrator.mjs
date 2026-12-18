export default {
  id: 'racing-narrator',
  title: 'The narrator finishes early',
  topic: 'Media',
  summary: 'A minute of narration finishes five seconds before the captions on an exported clip.',
  events: [
    [0, 'recorder', 'info', 'Captured 2646000 mono samples at 44100 Hz', 'voice-a'],
    [1, 'packager', 'info', 'Copied PCM samples without resampling', 'voice-a'],
    [1.2, 'packager', 'warn', 'PCM source_rate_hz=44100 declared_rate_hz=48000 resampled=false', 'voice-a'],
    [2, 'player', 'info', 'Audio duration 55.125 seconds, captions end at 60 seconds', 'voice-b'],
    [3, 'player', 'error', 'A/V duration check failed on export', 'voice-b'],
    [7, 'recorder', 'info', 'Source and packaged PCM sample counts match', 'voice-c'],
    [20, 'packager', 'deploy', 'Preserve captured sample rate on PCM passthrough', 'voice-d'],
    [25, 'player', 'recovery', 'Audio and captions both end at 60 seconds', 'voice-e']
  ],
  pause: 5,
  question: 'Which calculation reproduces the playback duration?',
  choices: ['Divide 2646000 by the capture rate of 44100', 'Divide 2646000 by the declared rate of 48000', 'Multiply the caption duration by the frame rate'],
  answer: 1,
  explanation: 'The player consumes the original samples at the faster declared rate. Dividing the unchanged count by 48000 produces exactly 55.125 seconds. Preserve the original rate or resample the waveform before changing the declaration.',
  signal: 'PCM sample rate changed in metadata without resampling',
  check: 'Compare captured sample count, declared rate and actual resampling steps for the affected stream.',
  detect(rows) {
    return rows.find(({ message }) => {
      if (!/\bPCM\b/i.test(message) || !/\bresampled=false\b/i.test(message)) return false
      const source = Number(/\bsource_rate_hz=(\d+)\b/i.exec(message)?.[1])
      const declared = Number(/\bdeclared_rate_hz=(\d+)\b/i.exec(message)?.[1])
      return source > 0 && declared > 0 && source !== declared
    })
  }
}
