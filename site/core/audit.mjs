import { reconcile } from './reconcile.mjs'
import { limits, timeMs, stages } from './evidence.mjs'
const required = ['approvalId', 'actor', 'action', 'environment', 'key', 'digest']
const scope = ['approvalId', 'actor', 'action', 'environment']
const approvalPath = ['source', 'consumer', 'sink']
export const policies = { delivery: stages, approval: approvalPath }
const checks = {
  incomplete_scope: [
    'warning',
    'Approval evidence is incomplete',
    'Bind the actor, environment, approval ID, action, target and digest at every step. Include grant expiry and committed ledger IDs.',
    'Recover missing fields from independently recorded grant, tool and ledger histories.',
  ],
  conflicting_grants: [
    'error',
    'Inconsistent approval records',
    'The source grants disagree for one request. A reliable authorization baseline cannot be selected.',
    'Compare grant versions and the request ID in the approval system.',
  ],
  scope_mismatch: [
    'error',
    'Action differs from approval',
    'An observed approval ID, actor, action or environment differs from the recorded grant.',
    'Compare the exact tool arguments and execution identity with the original approval.',
  ],
  approval_reuse: [
    'error',
    'Single-use approval reused',
    'This grant ID is attached to multiple request IDs.',
    'Verify the grant is single-use and review all effects linked to it.',
  ],
  expired_grant: [
    'error',
    'Tool call outside grant lifetime',
    'A tool call occurred at or after the recorded approval expiry.',
    'Check time synchronization and the authorization decision at execution.',
  ],
  before_grant: [
    'error',
    'Action predates approval',
    'A call or effect predates the recorded approval.',
    'Compare clocks, grant history and tool authorization records.',
  ],
  invalid_grant: [
    'error',
    'Invalid approval lifetime',
    'Expiry is at or before issuance.',
    'Verify the grant and timestamp units.',
  ],
  shared_receipt: [
    'error',
    'Receipt linked to multiple requests',
    'The same effect ID appears under different request IDs.',
    'Compare ledger ownership and request correlation before counting any refunds.',
  ],
}
function approvalAudit(flows) {
  const owners = { approvalId: new Map(), effectId: new Map() }
  const indexed = new Map()
  function flag(flow, stage, code) {
    const seen = indexed.get(flow) ?? new Set()
    const id = code === 'approval_reuse' ? code : stage + code
    if (seen.has(id)) return
    seen.add(id)
    indexed.set(flow, seen)
    const [severity, title, detail, check] = checks[code]
    flow.findings.push({ stage, code, severity, title, detail, check })
    if (severity === 'error') flow.status = 'issue'
    else if (flow.status !== 'issue') flow.status = 'unknown'
  }
  for (const flow of flows) {
    const grant = flow.rows.find((r) => r.stage === 'source')
    const conflict =
      grant &&
      flow.rows.some(
        (r) => r.stage === 'source' && [...required, 'time', 'expiresAt'].some((k) => r[k] !== grant[k]),
      )
    if (conflict) flag(flow, 'source', 'conflicting_grants')
    for (const row of flow.rows) {
      const { stage } = row
      for (const k of scope)
        if (
          row[k] !== undefined &&
          (typeof row[k] !== 'string' ||
            !row[k].trim() ||
            [...row[k]].length > 256 ||
            /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(row[k]))
        )
          throw Error('Invalid approval field.')
      if (
        required.some((k) => !row[k]) ||
        (stage === 'source' && row.expiresAt === undefined) ||
        (stage === 'sink' && !row.effectId)
      )
        flag(flow, stage, 'incomplete_scope')
      for (const [k, code] of [
        ['approvalId', 'approval_reuse'],
        ['effectId', 'shared_receipt'],
      ]) {
        if (!row[k] || (k === 'effectId' && stage !== 'sink')) continue
        const other = owners[k].get(row[k])
        if (other && other.flow !== flow) {
          flag(other.flow, other.stage, code)
          flag(flow, stage, code)
        } else if (!other) owners[k].set(row[k], { flow, stage })
      }
      if (!grant || conflict) continue
      if (stage === 'source') {
        if (grant.expiresAt !== undefined && timeMs(grant.expiresAt) <= grant.time)
          flag(flow, stage, 'invalid_grant')
        continue
      }
      if (scope.some((k) => row[k] && grant[k] && row[k] !== grant[k])) flag(flow, stage, 'scope_mismatch')
      if (row.time < grant.time) flag(flow, stage, 'before_grant')
      if (stage === 'consumer' && row.time >= grant.expiresAt) flag(flow, stage, 'expired_grant')
    }
    for (const f of flow.findings) {
      if (f.code === 'missing_stage') {
        f.title = {
          source: 'No recorded approval',
          consumer: 'No recorded tool call',
          sink: 'No ledger entry by target',
        }[f.stage]
        f.check =
          'Check grant history, the tool gateway and committed ledger for this request. Verify the export boundary.'
      }
      if (f.code === 'key_drift') f.title = 'Target differs from approval'
      if (f.code === 'digest_drift') f.title = 'Arguments differ from approval'
    }
  }
  const rank = { error: 0, warning: 1, info: 2 }
  for (const flow of flows) flow.findings.sort((a, b) => rank[a.severity] - rank[b.severity])
}
export function audit(rows, config) {
  if (!rows.length || rows.length > limits.rows) throw Error('Provide between 1 and 25,000 observations.')
  const { policy = 'delivery', complete = [], sloMs } = config
  if (!Object.hasOwn(policies, policy) || typeof policy !== 'string')
    throw Error('Select delivery or approval.')
  const selected = config.stages ?? policies[policy]
  if (policy === 'approval' && JSON.stringify(selected) !== JSON.stringify(approvalPath))
    throw Error('Use source, consumer and sink for approvals.')
  const options = { policy, stages: selected, complete, asOf: timeMs(config.asOf), sloMs }
  const { flows } = reconcile(rows, options)
  if (policy === 'approval') approvalAudit(flows)
  const totals = { issue: 0, unknown: 0, pending: 0, ok: 0 }
  for (const flow of flows) totals[flow.status]++
  const rank = Object.keys(totals)
  flows.sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status))
  return { options, flows, totals }
}
export function brief({ options, flows, totals }, privateIds = false) {
  // Only predefined labels and findings cross the boundary. Even the opted-in
  // version excludes record bodies, service names, tool arguments and secrets.
  return {
    schema: 1,
    policy: options.policy,
    stages: options.stages,
    complete: options.complete,
    sloMs: options.sloMs,
    ...(privateIds ? { asOf: options.asOf } : {}),
    total: flows.length,
    totals,
    review: flows.flatMap((flow, i) =>
      flow.findings.length
        ? [
            {
              ref: 'case-' + (i + 1),
              ...(privateIds ? { eventId: flow.eventId } : {}),
              status: flow.status,
              findings: flow.findings.map(({ code, stage, severity, title, check }) => ({
                code,
                stage,
                severity,
                title,
                check,
              })),
            },
          ]
        : [],
    ),
  }
}
export function notes(result) {
  const b = brief(result)
  return [
    '# Afterspan · ' + b.policy,
    '',
    `${b.total} events · ${b.totals.issue} issues · ${b.totals.unknown} uncertain · ${b.totals.pending} pending · ${b.totals.ok} clear`,
    '',
    `Path ${b.stages.join(' → ')} · target ${b.sloMs} ms · exhaustive exports ${b.complete.join(', ') || 'none'}`,
    '',
    'Counts cover observed IDs only. Findings require review. This snapshot cannot certify delivery, authorization or replay safety.',
    '',
    ...b.review.flatMap((item) => [
      `## ${item.ref} · ${item.status}`,
      '',
      ...item.findings.map((f) => `- ${f.stage} · ${f.title} (${f.code}). ${f.check}`),
      '',
    ]),
  ].join('\n')
}
