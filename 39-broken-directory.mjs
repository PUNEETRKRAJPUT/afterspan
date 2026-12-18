export default {
  id: 'broken-directory',
  title: 'The directory stops on row 18',
  topic: 'Integration',
  summary: 'A partner file imports its first seventeen records before the parser rejects a company name.',
  events: [
    [0, 'partner', 'deploy', 'Exported directory with a new text writer', 'dir-a'],
    [3, 'importer', 'info', 'CSV header fields [id,name,city,team]', 'dir-b'],
    [4, 'importer', 'info', 'Validated records 1 through 17', 'dir-b'],
    [4.1, 'importer', 'error', 'CSV record 18 expected 4 fields, saw 5', 'dir-b'],
    [4.2, 'partner', 'info', 'Record 18 company name contains a comma', 'dir-b'],
    [5, 'importer', 'warn', 'Rejected file before directory replacement', 'dir-b'],
    [35, 'partner', 'deploy', 'Use CSV writer with quoted fields and escaped quotes', 'dir-c'],
    [44, 'importer', 'recovery', 'Validated all 82 rows and switched directory snapshot', 'dir-d']
  ],
  pause: 5,
  question: 'Which inspection would explain the extra field?',
  choices: ['Compare raw record 18 with the configured quoting rules', 'Count the number of records in the file', 'Increase the maximum length of a company name'],
  answer: 0,
  explanation: 'The parser sees an extra column on a row whose company name contains the delimiter. Inspect the raw record to confirm whether the writer escaped it correctly. Changing the schema to accept five columns could silently shift the city and team.',
  signal: 'A CSV parser reports a different field count than expected',
  check: 'Inspect the rejected record with the configured delimiter, quote and escape settings before accepting the file.',
  detect(rows) {
    return rows.find(({ message }) => {
      const count = /\bexpected (\d+) fields?[, ]{1,3}(?:saw|got|found) (\d+)\b/i.exec(message)
      return count && count[1] !== count[2] && /\b(?:csv|record|line|parser)\b/i.test(message)
    })
  }
}
