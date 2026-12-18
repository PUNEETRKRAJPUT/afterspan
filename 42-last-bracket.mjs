export default {
  id: 'last-bracket',
  title: 'The last bracket is missing',
  topic: 'AI',
  summary: 'Extracting a list of parts works on small manuals. Longer ones produce a broken JSON document.',
  events: [
    [0, 'extractor', 'info', 'Requested a parts list from 16 pages', 'parts-a'],
    [0.2, 'model', 'info', 'Accepted request with max_output_tokens=512', 'parts-a'],
    [5, 'model', 'info', 'completion_tokens=512 finish_reason=length', 'parts-a'],
    [5.1, 'extractor', 'error', 'JSON parse failed at end of array', 'parts-a'],
    [5.2, 'catalog', 'warn', 'Import held pending a complete document', 'parts-a'],
    [12, 'extractor', 'info', 'Last returned item ends inside a quoted part name', 'parts-a'],
    [37, 'extractor', 'deploy', 'Split manuals by section and require complete validated arrays', 'parts-b'],
    [44, 'model', 'info', 'Last section completion_tokens=244 finish_reason=stop', 'parts-c'],
    [45, 'catalog', 'recovery', 'All sections validated, published 91 parts', 'parts-c']
  ],
  pause: 5,
  question: 'What should the extractor verify before handing the response to the parser?',
  choices: ['Whether generation stopped at its token cap', 'Whether the catalog already has parts', 'Whether the JSON parser supports indentation'],
  answer: 0,
  explanation: 'The model returned exactly the allowed token count and reported a length stop. A partial array may be missing entire records as well as closing punctuation. Split the work into smaller sections and validate completeness before publication.',
  signal: 'Generation stopped at a length or output token limit',
  check: 'Inspect the finish reason and generated token count before parsing or publishing a structured response.',
  detect(rows) {
    return rows.find(({ message }) =>
      /\b(?:finish_reason|stop_reason)["']?\s*[:=]\s*["']?(?:length|max_tokens|max_output_tokens)\b/i.test(message))
  }
}
