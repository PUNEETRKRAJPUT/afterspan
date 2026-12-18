export default {
  id: 'only-on-green',
  title: 'Only the green pool fails',
  topic: 'Containers',
  summary: 'A thumbnail service passes its build checks but cannot start on a new node pool.',
  events: [
    [0, 'builder', 'info', 'Built native thumbnail executable on linux/amd64', 'build-5'],
    [4, 'builder', 'deploy', 'Copied executable into both published platform images', 'build-5'],
    [13, 'blue', 'info', 'Started thumbnail service on linux/amd64', 'boot-1'],
    [15, 'green', 'info', 'Pulled linux/arm64 image on linux/arm64', 'boot-2'],
    [15.1, 'green', 'error', 'exec /app/thumbnail failed with exec format error', 'boot-2'],
    [16, 'green', 'warn', 'Container exited before the first application log', 'boot-2'],
    [29, 'builder', 'warn', 'Executable in arm64 image has x86-64 ELF header', 'build-5'],
    [95, 'builder', 'deploy', 'Rebuilt the executable for each target platform', 'build-6'],
    [107, 'green', 'recovery', 'Thumbnail service started and processed the sample photo', 'boot-3']
  ],
  pause: 6,
  question: 'What should you inspect inside the image selected for the green pool?',
  choices: ['The service readiness delay', 'The registry download timeout', 'The executable format and target architecture'],
  answer: 2,
  explanation: 'The runtime found the image and failed while executing its entry point. An image labeled for ARM can still contain a binary built for the builder’s x86 processor.',
  signal: 'The operating system rejected an executable format',
  check: 'Compare the executable header with the host architecture and check the interpreter line if the entry point is a script.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' && /\b(?:exec format error|ENOEXEC)\b/i.test(r.message))
  }
}
