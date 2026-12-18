export default {
  id: 'drain-on-hold',
  title: 'The last pod on the node',
  topic: 'Deployments',
  summary: 'A maintenance drain finishes every workload except one search replica.',
  events: [
    [0, 'maintenance', 'info', 'Node 6 cordoned for replacement', 'drain-6'],
    [5, 'search', 'warn', 'One of three replicas is still warming on node 8', 'warm-8'],
    [9, 'controller', 'info', 'Search minimum available 2, currently healthy 2, disruptions allowed 0', 'drain-6'],
    [10, 'maintenance', 'error', 'Cannot evict pod as it would violate the pod disruption budget', 'drain-6'],
    [16, 'maintenance', 'warn', 'Drain waiting on the healthy search pod on node 6', 'drain-6'],
    [48, 'search', 'info', 'Node 8 finished loading the search index and passed readiness', 'warm-8'],
    [49, 'controller', 'info', 'Search currently healthy 3, disruptions allowed 1', 'drain-6'],
    [52, 'maintenance', 'recovery', 'Eviction accepted and node 6 drained', 'drain-6']
  ],
  pause: 5,
  question: 'What should happen before retrying the eviction while preserving availability?',
  choices: ['Extend the termination grace period on node 6', 'Wait for the third replica to pass readiness and verify the allowance', 'Restart the healthy search process on node 6'],
  answer: 1,
  explanation: 'The two available replicas already equal the minimum. Once the warming replica is ready, the controller can allow one voluntary disruption while keeping two serving replicas.',
  signal: 'A pod disruption budget blocked eviction',
  check: 'Compare current healthy pods, desired healthy pods and allowed disruptions for the budget selecting the blocked pod.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\b(?:evict|eviction|evicting)\b/i.test(r.message) &&
      /\b(?:pod ?disruption ?budget|PDB)\b/i.test(r.message) &&
      /\b(?:violate|violates|denied|blocked|cannot evict)\b/i.test(r.message))
  }
}
