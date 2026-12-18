// One event ID denotes one intended change on one ordered path. A stage is complete
// only if its event history covers the whole incident through the supplied cutoff.
const path = ['source', 'outbox', 'cdc', 'kafka', 'consumer', 'sink']
const attributes = ['key', 'version', 'digest']
const textFields = ['key', 'digest', 'traceId', 'topic', 'effectId', 'service']
const ms = (value) => Number.isSafeInteger(value) && value >= 0
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const label = (value) =>
  typeof value === 'string' &&
  value.length <= 512 &&
  value.trim().length > 0 &&
  !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value) &&
  [...value].length <= 256

function settings(options) {
  if (!object(options)) throw new TypeError('Provide reconciliation options.')
  const { stages = path, complete = [], asOf, sloMs } = options
  if (!ms(asOf) || !ms(sloMs)) throw new TypeError('asOf and sloMs must be nonnegative integer milliseconds.')
  if (
    !Array.isArray(stages) ||
    stages.length > path.length ||
    stages[0] !== 'source' ||
    stages.at(-1) !== 'sink'
  ) {
    throw new TypeError('Select an ordered path starting at source and ending at sink.')
  }
  const selected = new Set()
  let previous = -1
  for (const stage of stages) {
    const position = path.indexOf(stage)
    if (position <= previous) throw new TypeError('Use supported stages once each in path order.')
    previous = position
    selected.add(stage)
  }
  if (
    !Array.isArray(complete) ||
    complete.length > stages.length ||
    new Set(complete).size !== complete.length ||
    !Array.from(complete).every((s) => selected.has(s))
  ) {
    throw new TypeError('Complete stages must be a unique subset of the selected path.')
  }
  return { stages, selected, complete: new Set(complete), asOf, sloMs }
}

function validate(row, i, config) {
  const invalid = (field) => {
    throw new TypeError(`Invalid ${field} at row ${i + 1}.`)
  }
  if (!object(row)) invalid('record')
  if (!config.selected.has(row.stage)) invalid('stage')
  if (!label(row.eventId)) invalid('eventId')
  if (!ms(row.time) || row.time > config.asOf) invalid('time or snapshot cutoff')
  for (const field of textFields) {
    if (row[field] !== undefined && !label(row[field])) invalid(field)
  }
  if (row.version !== undefined && !ms(row.version)) invalid('version')
  if (row.partition !== undefined && (!ms(row.partition) || row.partition > 2147483647)) invalid('partition')
  if (
    row.offset !== undefined &&
    (typeof row.offset !== 'string' ||
      !/^\d{1,19}$/.test(row.offset) ||
      BigInt(row.offset) > 9223372036854775807n)
  )
    invalid('offset')
}

// Stable, locale-independent tie breakers. A tie in timestamps never proves order.
const compare = (a, b) => (a === b ? 0 : a === undefined || a < b ? -1 : 1)
const byTime = (a, b) =>
  a.time - b.time ||
  path.indexOf(a.stage) - path.indexOf(b.stage) ||
  compare(a.key, b.key) ||
  compare(a.version, b.version) ||
  compare(a.digest, b.digest) ||
  compare(a.topic, b.topic) ||
  compare(a.partition, b.partition) ||
  compare(a.offset, b.offset) ||
  compare(a.effectId, b.effectId) ||
  compare(a.service, b.service) ||
  compare(a.traceId, b.traceId)

const checks = {
  source:
    'Check committed source history for this event ID, including rollbacks, filters and the snapshot boundary.',
  outbox: 'Check the business transaction and its outbox entry together. Verify cleanup and archive coverage.',
  cdc: 'Compare the outbox commit position with the capture checkpoint and inspect connector filters and restarts.',
  kafka:
    'Check routing, publish acknowledgements, retention and compaction in the intended topic and partition.',
  consumer:
    'Compare the group checkpoint with the event position, then inspect retries, rebalances and dead letters.',
  sink: 'Check the consumer commit, pending sink batches and the projection or warehouse watermark before replaying.',
}
const drift = {
  key: [
    'Entity key differs from source',
    'Compare key encoding, entity mapping and routing rules with the committed source record.',
  ],
  version: [
    'Version differs from source',
    'Check the event version against the source revision and the projection’s update predicate.',
  ],
  digest: [
    'Business state differs from source',
    'Compare the same business fields using the same canonicalization and digest algorithm.',
  ],
}

function add(flow, stage, code, severity, title, detail, check) {
  flow.findings.push({ code, stage, severity, title, detail, check })
}

// Empty stages after the final observation describe one unfinished path. Report
// its first verified gap, not a string of imagined downstream failures.
function coverage(flow, groups, { stages, complete, sloMs }) {
  const last = stages.findLastIndex((stage) => groups.has(stage))
  for (let i = 0; i < last; i++) {
    const stage = stages[i]
    if (groups.has(stage)) continue
    if (complete.has(stage)) {
      add(
        flow,
        stage,
        'missing_stage',
        'error',
        'Gap in the recorded path',
        'A later stage has this event, but this exhaustive export does not.',
        checks[stage],
      )
    } else {
      add(
        flow,
        stage,
        'coverage_gap',
        'warning',
        'Stage history is incomplete',
        'A later stage has this event. Missing evidence here cannot establish a gap in processing.',
        'Verify the export window, retention and filters before treating this stage as exhaustive.',
      )
    }
  }
  if (flow.ageMs === null || groups.has('sink')) return
  const tail = stages.slice(last + 1)
  const verified = tail.find((s) => complete.has(s))
  if (!verified) {
    add(
      flow,
      'sink',
      'coverage_gap',
      'warning',
      'Delivery is unverified',
      'The remaining exports are partial. This snapshot cannot establish delivery or loss.',
      'Collect sink commit history through the cutoff and verify its coverage before replaying.',
    )
  } else if (flow.ageMs > sloMs) {
    add(
      flow,
      verified,
      'missing_stage',
      'error',
      'Event overdue at this stage',
      `No record in this exhaustive export at age ${flow.ageMs} ms against a ${sloMs} ms target. Delay remains possible.`,
      checks[verified],
    )
  } else {
    add(
      flow,
      verified,
      'pending',
      'info',
      'Within the delivery window',
      `The source event is ${flow.ageMs} ms old against a ${sloMs} ms target. Delivery is still unconfirmed.`,
      'Check the next consistent snapshot after the delivery window before intervening.',
    )
  }
}

function timing(flow, groups, { stages, complete, sloMs }) {
  let previous = -1
  for (const stage of stages) {
    const first = groups.get(stage)?.[0]
    if (!first) continue
    if (first.time < previous) {
      add(
        flow,
        stage,
        'time_reversal',
        'warning',
        'Stage timestamps run backwards',
        'This stage was observed before a preceding stage. The timestamps alone cannot establish processing order.',
        'Check clock alignment, timestamp semantics and whether earlier records are outside the export.',
      )
      break
    }
    previous = first.time
  }
  if (flow.latencyMs === null || flow.latencyMs <= sloMs) return
  const detail = `The first observed sink row is ${flow.latencyMs} ms after the source against a ${sloMs} ms target.`
  if (complete.has('sink') && !flow.findings.some((f) => f.code === 'time_reversal')) {
    add(flow, 'sink', 'late_sink', 'error', 'Observed delivery exceeded the target', detail, checks.sink)
  } else {
    add(
      flow,
      'sink',
      'latency_uncertain',
      'warning',
      'First delivery time is uncertain',
      detail,
      'Verify clock alignment and collect earlier sink commits before confirming a missed target.',
    )
  }
}

// A repeated row or delivery is different from a second committed effect. Effect
// identifiers are meaningful only within the same stage of this one path.
function repeats(flow, stage, records) {
  if (records.length < 2) return
  const effects = new Set(records.map((r) => r.effectId).filter((id) => id !== undefined))
  if (effects.size > 1) {
    add(
      flow,
      stage,
      'duplicate_effect',
      'error',
      'Multiple committed effects for one event',
      `${effects.size} distinct committed effect IDs appear at this stage for the same source event ID.`,
      'Check the effect ledger and uniqueness constraint before compensating or replaying this event.',
    )
  } else {
    add(
      flow,
      stage,
      'repeated_observation',
      'info',
      'Repeated observation',
      `${records.length} rows share this event ID at this stage. They do not prove multiple committed effects.`,
      'Compare delivery attempts, overlapping exports and the durable effect ledger.',
    )
  }
}

// A disagreement among authoritative rows leaves no trustworthy baseline for
// that attribute. Do not pick an arbitrary source row or manufacture drift.
function compareState(flow, groups, stages) {
  const baseline = {}
  for (const field of attributes) {
    let expected
    let observed
    let conflict = false
    for (const stage of stages) {
      const values = new Set()
      for (const row of groups.get(stage) ?? []) {
        if (row[field] !== undefined) values.add(row[field])
      }
      if (!values.size) continue
      const first = values.values().next().value
      if (stage === 'source') {
        if (values.size > 1) {
          add(
            flow,
            stage,
            'source_conflict',
            'error',
            'Source evidence conflicts',
            `Source rows disagree on ${field} for this event ID. There is no single baseline for this field.`,
            'Confirm event ID scope and compare committed history across source exports.',
          )
          break
        }
        baseline[field] = expected = first
      } else if (expected !== undefined && (values.size !== 1 || first !== expected)) {
        const [title, check] = drift[field]
        add(
          flow,
          stage,
          field + '_drift',
          'error',
          title,
          `At least one observed ${field} at this stage differs from the authoritative event.`,
          check,
        )
      } else if (
        expected === undefined &&
        !conflict &&
        (values.size > 1 || (observed !== undefined && observed !== first))
      ) {
        conflict = true
        add(
          flow,
          stage,
          'observation_conflict',
          'warning',
          'Downstream observations disagree',
          `Observed values for ${field} differ. The source does not supply a reference value.`,
          'Recover the authoritative event and confirm the compared fields have the same meaning.',
        )
      }
      observed = first
    }
  }
  return baseline
}

function inspect(eventId, rows, config) {
  rows.sort(byTime)
  const groups = new Map()
  for (const row of rows) {
    if (!groups.has(row.stage)) groups.set(row.stage, [])
    groups.get(row.stage).push(row)
  }
  const source = groups.get('source')?.[0]
  const sink = groups.get('sink')?.[0]
  const flow = {
    eventId,
    rows,
    findings: [],
    status: 'ok',
    ageMs: source ? config.asOf - source.time : null,
    latencyMs: source && sink && sink.time >= source.time ? sink.time - source.time : null,
  }
  const baseline = compareState(flow, groups, config.stages)
  coverage(flow, groups, config)
  timing(flow, groups, config)
  for (const [stage, records] of groups) repeats(flow, stage, records)
  return { flow, groups, baseline }
}

// Only the first occurrence per event in each ordered stream contributes to
// version order. Keep the largest prior version across strictly earlier positions.
function order(streams, stage) {
  const flagged = new Set()
  for (const stream of streams.values()) {
    const entries = [...stream.values()].sort((a, b) => compare(a.position, b.position))
    let high = -1
    for (let i = 0; i < entries.length;) {
      let j = i
      let nextHigh = high
      do {
        const { flow, version } = entries[j++]
        if (version < high && !flagged.has(flow)) {
          flagged.add(flow)
          const broker = stage === 'kafka'
          add(
            flow,
            stage,
            'version_regression',
            'error',
            'A lower version follows a higher one',
            broker
              ? 'First observed offsets for this key in one topic partition put a lower source revision later.'
              : 'First observed sink timestamps for this key put a lower source revision later.',
            broker
              ? 'Check per-key sequencing, routing and replays within this partition. Confirm that versions increase for this key.'
              : 'Check the committed projection version and its stale-write guard. Reordered observations alone do not establish a state rollback.',
          )
        }
        nextHigh = Math.max(nextHigh, version)
      } while (j < entries.length && entries[j].position === entries[i].position)
      high = nextHigh
      i = j
    }
  }
}

function index(streams, key, flow, version, position) {
  if (!streams.has(key)) streams.set(key, new Map())
  const stream = streams.get(key)
  const old = stream.get(flow)
  if (!old || position < old.position) stream.set(flow, { flow, version, position })
}

function ordering(analyses) {
  const broker = new Map()
  const sink = new Map()
  const positions = new Map()
  const collisions = new Set()
  for (const {
    flow,
    groups,
    baseline: { key, version },
  } of analyses) {
    const comparable = key !== undefined && version !== undefined
    const reliable = (stage) =>
      comparable &&
      !flow.findings.some((f) => f.stage === stage && (f.code === 'key_drift' || f.code === 'version_drift'))
    const sinkRow = groups.get('sink')?.[0]
    if (sinkRow && reliable('sink') && !flow.findings.some((f) => f.code === 'time_reversal')) {
      index(sink, key, flow, version, sinkRow.time)
    }
    const ordered = reliable('kafka')
    for (const row of groups.get('kafka') ?? []) {
      if (row.topic === undefined || row.partition === undefined || row.offset === undefined) continue
      // Decimal offsets exceed the integer precision of a JS Number on long-lived topics.
      const offset = BigInt(row.offset)
      const address = JSON.stringify([row.topic, row.partition, String(offset)])
      const owner = positions.get(address)
      if (owner && owner !== flow) {
        collisions.add(owner)
        collisions.add(flow)
      } else positions.set(address, flow)
      if (ordered) index(broker, JSON.stringify([row.topic, row.partition, key]), flow, version, offset)
    }
  }
  for (const flow of collisions) {
    add(
      flow,
      'kafka',
      'offset_collision',
      'error',
      'Conflicting Kafka record identity',
      'Different event IDs claim one topic, partition and offset.',
      'Verify cluster scope, topic recreation, offset precision and how event IDs were extracted from this record.',
    )
  }
  // An ambiguous position cannot support an independent ordering claim.
  if (collisions.size) {
    for (const stream of broker.values()) {
      for (const flow of stream.keys()) if (collisions.has(flow)) stream.delete(flow)
    }
  }
  order(broker, 'kafka')
  order(sink, 'sink')
}

function finish({ flow }) {
  const ranks = { error: 0, warning: 1, info: 2 }
  flow.findings.sort(
    (a, b) =>
      ranks[a.severity] - ranks[b.severity] ||
      path.indexOf(a.stage) - path.indexOf(b.stage) ||
      compare(a.code, b.code),
  )
  const highest = flow.findings[0]?.severity
  if (highest === 'error') flow.status = 'issue'
  else if (highest === 'warning') flow.status = 'unknown'
  else if (flow.findings.some((f) => f.code === 'pending')) flow.status = 'pending'
  return flow
}

/**
 * Compare normalized rows at one caller-provided cutoff. Pure, offline and
 * deterministic. Input rows are retained by reference for local drilldown.
 * O(n log n) time, O(n) indexing and output space with a fixed stage vocabulary.
 */
export function reconcile(rows, options) {
  const config = settings(options)
  if (!Array.isArray(rows)) throw new TypeError('Provide an array of event observations.')
  const events = new Map()
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    validate(row, i, config)
    if (!events.has(row.eventId)) events.set(row.eventId, [])
    events.get(row.eventId).push(row)
  }
  const analyses = []
  for (const [id, records] of events) analyses.push(inspect(id, records, config))
  ordering(analyses)
  const flows = analyses
    .map(finish)
    .sort((a, b) => a.rows[0].time - b.rows[0].time || compare(a.eventId, b.eventId))
  return { flows }
}
