export default {
  id: 'portrait-reel',
  title: 'The portrait reel stays black',
  topic: 'Media',
  summary: 'A preview renders correctly, but the shareable video fails before its first frame.',
  events: [
    [0, 'editor', 'info', 'Crop saved at 719x1280', 'reel-a'],
    [0.5, 'preview', 'info', 'RGB still rendered at 719x1280', 'reel-a'],
    [2, 'encoder', 'info', 'Starting H.264 output with pixel format yuv420p', 'reel-b'],
    [2.1, 'encoder', 'error', 'width not divisible by 2 (719x1280)', 'reel-b'],
    [2.2, 'editor', 'warn', 'No video frames written', 'reel-b'],
    [16, 'encoder', 'info', 'Source decodes correctly before the crop', 'reel-c'],
    [39, 'editor', 'deploy', 'Pad odd crop edges to the next even size before encoding', 'reel-d'],
    [47, 'encoder', 'recovery', 'Encoded 240 frames at 720x1280 with original crop intact', 'reel-e']
  ],
  pause: 5,
  question: 'Which adjustment keeps every cropped pixel and satisfies this encoder?',
  choices: ['Lower the output frame rate', 'Remove the last image column', 'Pad one column before encoding'],
  answer: 2,
  explanation: 'The still renderer accepts 719 pixels, but this video encoder explicitly rejects odd width with the chosen pixel format. Padding to 720 preserves the selected crop and gives the encoder even dimensions.',
  signal: 'A video encoder rejected a dimension that is not divisible by two',
  check: 'Probe the final frame dimensions after all cropping and scaling and check the selected pixel format.',
  detect(rows) {
    return rows.find(({ message }) =>
      /\b(?:width|height) (?:is )?not divisible by 2\b/i.test(message) &&
      /(?:\b\d{2,5}x\d{2,5}\b|\b(?:encoder|libx26[45]|yuv420p)\b)/i.test(message))
  }
}
