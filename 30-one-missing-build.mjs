export default {
  id: 'one-missing-build',
  title: 'One build goes missing',
  topic: 'CI',
  summary: 'Both operating systems finish compiling, yet only one archive reaches the release job.',
  events: [
    [0, 'matrix', 'info', 'Started Linux and macOS jobs in workflow run 72', 'run-72'],
    [32, 'linux', 'info', 'Linux archive built and verified', 'linux-72'],
    [36, 'macos', 'info', 'macOS archive built and verified', 'mac-72'],
    [37, 'linux', 'info', 'Uploaded artifact named binary to run 72', 'linux-72'],
    [38, 'macos', 'error', 'Artifact upload rejected with 409 Conflict, an artifact with this name already exists on the workflow run', 'mac-72'],
    [39, 'matrix', 'warn', 'Release job blocked with only one artifact available', 'run-72'],
    [67, 'matrix', 'deploy', 'Include the operating system in each uploaded artifact name', 'run-73'],
    [103, 'linux', 'info', 'Uploaded binary-linux', 'run-73'],
    [106, 'macos', 'info', 'Uploaded binary-macos', 'run-73'],
    [109, 'matrix', 'recovery', 'Release job verified both archives', 'run-73']
  ],
  pause: 6,
  question: 'What keeps both builds available regardless of which job finishes first?',
  choices: ['Run the macOS job after Linux with the same upload name', 'Give each matrix job a distinct artifact name and collect both', 'Increase the retention period for the first upload'],
  answer: 1,
  explanation: 'Both compilations succeed and the upload conflict appears only after the first archive lands. A name derived from the matrix dimensions lets the release job retrieve both outputs without overwriting either one.',
  signal: 'A workflow rejected a duplicate artifact name',
  check: 'Compare the resolved artifact names across jobs in this run, including matrix dimensions and any repeated upload steps.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:409|conflict)\b/i.test(r.message) &&
      /\bartifact with (?:this|the same) name already exists\b/i.test(r.message))
  }
}
