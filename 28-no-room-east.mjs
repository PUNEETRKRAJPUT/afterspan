export default {
  id: 'no-room-east',
  title: 'Only one zone scales',
  topic: 'Cloud',
  summary: 'The autoscaler requests identical workers in two zones, but the east group never grows.',
  events: [
    [0, 'queue', 'warn', 'Image backlog passed 400 jobs', 'scale-6'],
    [2, 'autoscaler', 'info', 'Requested three workers in each of two zones', 'scale-6'],
    [7, 'compute', 'info', 'West launch accepted for three instances', 'west-6'],
    [7.1, 'compute', 'error', 'East RunInstances failed with InsufficientFreeAddressesInSubnet', 'east-6'],
    [9, 'autoscaler', 'warn', 'East group remains three instances below target', 'east-6'],
    [15, 'network', 'info', 'East worker subnet has one free private address, secondary subnet has 24', 'east-6'],
    [45, 'autoscaler', 'deploy', 'Selected the approved secondary worker subnet in the east zone', 'east-7'],
    [82, 'compute', 'recovery', 'All three east workers registered and accepted jobs', 'east-7']
  ],
  pause: 5,
  question: 'Which inventory is most useful before requesting more compute quota?',
  choices: ['The number of active workers per machine image', 'The regional vCPU quota history', 'Free private addresses in each eligible east subnet'],
  answer: 2,
  explanation: 'Instance creation fails while allocating addresses in the selected subnet. Compare its free address count with the new network interfaces required, including any secondary addresses.',
  signal: 'A cloud subnet could not allocate the requested private addresses',
  check: 'Check the target subnet’s available address count and the number of private addresses needed by the requested network interfaces.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' && /\bInsufficientFreeAddressesInSubnet\b/i.test(r.message))
  }
}
