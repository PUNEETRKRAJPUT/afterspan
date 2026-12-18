export default {
  id: 'halftime-cut',
  title: 'A freeze at the halftime cut',
  topic: 'Media',
  summary: 'Both highlight clips play alone. The combined stream stalls exactly where the second clip begins.',
  events: [
    [0, 'stitcher', 'info', 'Joining two clips with time base 1/90000', 'cut-a'],
    [1, 'muxer', 'info', 'Last packet in clip A stream=0 dts=896400', 'cut-a'],
    [1.1, 'stitcher', 'info', 'First packet in clip B stream=0 dts=0', 'cut-a'],
    [1.2, 'muxer', 'warn', 'Non-monotonous DTS in output stream 0, previous 896400, current 0', 'cut-a'],
    [1.4, 'player', 'error', 'Playback stalled at clip boundary', 'cut-b'],
    [6, 'stitcher', 'info', 'Clip B was encoded with a fresh timeline', 'cut-c'],
    [36, 'stitcher', 'deploy', 'Offset decode and presentation timestamps by the first clip duration', 'cut-d'],
    [40, 'muxer', 'info', 'First packet from clip B now at dts=900000', 'cut-e'],
    [50, 'player', 'recovery', 'Playback crossed the join without a stall', 'cut-f']
  ],
  pause: 5,
  question: 'Which check best explains why playback fails only at the join?',
  choices: ['Compare adjacent decode timestamps in the same stream and time base', 'Compare each clip’s thumbnail dimensions', 'Measure the average bitrate of the entire match'],
  answer: 0,
  explanation: 'The first packet in clip B starts at zero after the previous stream reached 896400 ticks. Check the final packet duration and time base before applying an offset to the next clip. Preserve the relationship between presentation and decode timestamps.',
  signal: 'The muxer reported non-monotonic decode timestamps',
  check: 'Inspect successive DTS values per stream around each splice after converting them to a common time base.',
  detect(rows) {
    return rows.find(({ message }) =>
      /\bnon[- ]monoton(?:ous|ic|ically increasing) (?:dts|decode timestamps?)\b/i.test(message))
  }
}
