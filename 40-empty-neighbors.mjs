export default {
  id: 'empty-neighbors',
  title: 'The related articles drawer is empty',
  topic: 'AI',
  summary: 'Keyword search still finds new articles, but similarity search fails after a model rollout.',
  events: [
    [0, 'search', 'info', 'Similarity query returned 6 neighbors from articles-v1', 'near-a'],
    [8, 'encoder', 'deploy', 'Query encoder switched to model B', 'near-b'],
    [10, 'encoder', 'info', 'Query embedding produced 768 values', 'near-c'],
    [10.1, 'vectors', 'error', 'Vector dimension 768 does not match index dimension 1536', 'near-c'],
    [10.2, 'search', 'warn', 'Related articles unavailable, keyword results intact', 'near-c'],
    [18, 'vectors', 'info', 'Index articles-v1 was built with model A', 'near-d'],
    [29, 'encoder', 'deploy', 'Restored query model A for articles-v1', 'near-e'],
    [32, 'search', 'recovery', 'Control article returned its 6 expected neighbors', 'near-f']
  ],
  pause: 5,
  question: 'Which mitigation restores compatible similarity comparisons?',
  choices: ['Pad every vector with zeros', 'Raise the nearest-neighbor result limit', 'Pair this index with the encoder that built it'],
  answer: 2,
  explanation: 'The query has 768 components and the active index expects 1536. Padding would change the shape without aligning the model spaces. Restore the matching encoder while a separate index is built and evaluated for the new model.',
  signal: 'A query vector has incompatible dimensions for its index',
  check: 'Compare embedding model identity and dimensions on query and ingestion paths with the active index metadata.',
  detect(rows) {
    return rows.find(({ message }) =>
      /\b(?:vector dimension \d+ does not match (?:the )?(?:dimension of the index|index dimension) \d+|different vector dimensions \d+ and \d+)\b/i.test(message))
  }
}
