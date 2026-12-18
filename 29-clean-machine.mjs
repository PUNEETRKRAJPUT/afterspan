export default {
  id: 'clean-machine',
  title: 'Works on the old runner',
  topic: 'CI',
  summary: 'Local tests pass after a dependency update, but a clean release job stops before compilation.',
  events: [
    [0, 'review', 'info', 'Change adds a formatter dependency to package.json', 'change-91'],
    [1, 'developer', 'info', 'Unit tests passed with existing dependencies', 'change-91'],
    [6, 'runner', 'info', 'Fresh checkout completed for the release build', 'build-91'],
    [8, 'runner', 'info', 'Running npm ci in the project root', 'build-91'],
    [9, 'runner', 'error', 'npm ci can only install packages when package.json and package-lock.json are in sync', 'build-91'],
    [9.1, 'runner', 'error', 'Missing formatter from lock file', 'build-91'],
    [50, 'review', 'info', 'Regenerated the lockfile with the project npm settings and reviewed the diff', 'change-92'],
    [61, 'runner', 'info', 'Clean npm ci completed from the updated checkout', 'build-92'],
    [78, 'runner', 'recovery', 'Compilation and unit tests passed on the fresh runner', 'build-92']
  ],
  pause: 6,
  question: 'Which repair preserves the reproducibility of clean builds?',
  choices: ['Commit the reviewed lockfile update with the manifest change', 'Restore the developer dependency directory on the runner', 'Increase the package download retry count'],
  answer: 0,
  explanation: 'The clean install checks the manifest against locked dependencies before compiling. Regenerate the lockfile with the same npm settings used by CI, review the resulting versions and repeat the clean install.',
  signal: 'npm ci rejected a manifest and lockfile mismatch',
  check: 'Compare the manifest and lockfile at the failing commit, including workspace entries and npm resolution settings.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\bnpm ci\b/i.test(r.message) &&
      /\bpackage\.json\b/i.test(r.message) &&
      /\b(?:package-lock|npm-shrinkwrap)\.json\b/i.test(r.message) &&
      /\b(?:can only install|out of sync|does not match|not in sync)\b/i.test(r.message))
  }
}
