export default {
  id: 'long-brief',
  title: 'The longer brief never starts',
  topic: 'AI',
  summary: 'A report generator returns a short recap but rejects a request with the full evidence pack.',
  events: [
    [0, 'reports', 'info', 'Short recap completed with 3 source excerpts', 'brief-a'],
    [2, 'retrieval', 'deploy', 'Full report now attaches up to 24 excerpts', 'brief-b'],
    [6, 'reports', 'info', 'input_tokens=7780 reserved_output=1024 context_limit=8192', 'brief-c'],
    [6.1, 'model', 'error', 'Request rejected code=context_length_exceeded', 'brief-c'],
    [6.2, 'reports', 'warn', 'Generation never started, output_tokens=0', 'brief-c'],
    [13, 'retrieval', 'info', 'Four excerpts duplicate paragraphs from the same source', 'brief-c'],
    [35, 'reports', 'deploy', 'Deduplicate evidence and bound input after reserving response space', 'brief-d'],
    [41, 'reports', 'info', 'input_tokens=6980 reserved_output=1024 context_limit=8192', 'brief-e'],
    [46, 'model', 'recovery', 'Report completed with 812 generated tokens', 'brief-e']
  ],
  pause: 5,
  question: 'Which change fits the request without sacrificing its response allowance?',
  choices: ['Raise the request timeout', 'Limit the assembled input to 7168 tokens', 'Allow 8192 input tokens before adding the instructions'],
  answer: 1,
  explanation: 'The input and reserved output add up to 8804 tokens against a limit of 8192. Reserving 1024 leaves 7168 for the entire input, including instructions. Trim redundant excerpts before discarding useful evidence.',
  signal: 'The model rejected a request for exceeding its context window',
  check: 'Count the complete input with the target tokenizer and include the reserved completion budget.',
  detect(rows) {
    return rows.find(({ message, level }) => level !== 'recovery' &&
      /\b(?:context_length_exceeded|context window exceeded|prompt is too long|exceeds the maximum context length)\b/i.test(message))
  }
}
