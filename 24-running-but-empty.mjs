export default {
  id: 'running-but-empty',
  title: 'Running with no traffic',
  topic: 'Deployments',
  summary: 'New catalog pods are running, yet every product lookup still reaches the old release.',
  events: [
    [0, 'catalog', 'info', 'Revision 8 serves lookups on port 8080', 'roll-8'],
    [4, 'rollout', 'deploy', 'Revision 9 moves its health routes under /internal', 'roll-9'],
    [9, 'catalog', 'info', 'Revision 9 listening on port 8080', 'roll-9'],
    [12, 'kubelet', 'warn', 'Readiness probe failed for /ready with HTTP status code 404', 'probe-9'],
    [17, 'kubelet', 'warn', 'Readiness probe failed for /ready with HTTP status code 404', 'probe-9'],
    [18, 'rollout', 'error', 'Revision 9 has zero ready endpoints and zero restarts', 'roll-9'],
    [23, 'catalog', 'info', 'Direct check of /internal/ready returned 200', 'probe-9'],
    [38, 'rollout', 'deploy', 'Updated readiness path to /internal/ready', 'roll-10'],
    [54, 'catalog', 'recovery', 'First product lookup served by revision 9', 'lookup-5']
  ],
  pause: 6,
  question: 'What should you compare with the route served by revision 9?',
  choices: ['The pod restart backoff', 'The readiness probe path in the deployed pod spec', 'The service load-balancing algorithm'],
  answer: 1,
  explanation: 'The application accepts the probe connection and returns a missing-route response. A readiness check pointed at the old path keeps the pod out of service even while its process runs.',
  signal: 'A readiness probe received HTTP 404',
  check: 'Compare the configured probe path and port with the routes served by the running revision from inside the cluster.',
  detect(rows) {
    return rows.find(r => r.level !== 'recovery' &&
      /\breadiness probe failed\b/i.test(r.message) &&
      /\b(?:HTTP(?:\/[\d.]{1,5})?|status(?:\s+code)?)[ :=]{1,4}404\b/i.test(r.message))
  }
}
