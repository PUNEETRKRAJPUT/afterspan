export function signals(rows, drills) {
  return drills
    .flatMap((d) => {
      const match = d.detect(rows)
      return match ? [{ id: d.id, signal: d.signal, check: d.check, index: rows.indexOf(match) }] : []
    })
    .sort((a, b) => a.index - b.index)
}
export function metrics(rows) {
  const split = rows.findIndex((r) => r.level === 'deploy')
  const windows = split > 0 && split < rows.length - 1 ? [rows.slice(0, split), rows.slice(split + 1)] : []
  const rate = (list) =>
    Math.round((1000 * list.filter((r) => r.level === 'error').length) / list.length) / 10
  return {
    events: rows.length,
    services: new Set(rows.map((r) => r.service)).size,
    errors: rows.filter((r) => r.level === 'error').length,
    durationMs: rows.at(-1).time - rows[0].time,
    beforeAndAfter: windows.map(rate),
  }
}
// Only fixed labels, relative times, generated aliases and drill checks may leave this function.
export function report(rows, drills) {
  const summary = metrics(rows)
  const names = new Map(),
    traces = new Map()
  function alias(map, v) {
    if (!map.has(v)) map.set(v, map.size + 1)
    return map.get(v)
  }
  const timeline = rows.map((r, i) => ({
    event: i + 1,
    offsetMs: r.time - rows[0].time,
    level: r.level,
    service: 'svc-' + alias(names, r.service),
    trace: r.trace ? 'trace-' + alias(traces, r.trace) : null,
    durationMs: r.duration,
  }))
  return { summary, signals: signals(rows, drills), timeline }
}
export function markdown(data) {
  const { summary: s, signals: h, timeline } = data
  return [
    '# Afterspan incident brief',
    '',
    `${s.events} events · ${s.services} services · ${s.errors} errors · ${s.durationMs} ms`,
    ...(s.beforeAndAfter.length
      ? [`Error share before and after the first deployment · ${s.beforeAndAfter.join('% → ')}%`]
      : []),
    '',
    '## Checks to run',
    '',
    ...h.map((v) => `- Event ${v.index + 1} · ${v.signal}. ${v.check}`),
    ...(h.length ? [] : ['No detector matched. Inspect the original evidence.']),
    '',
    '## Relative timeline',
    '',
    'Event | Offset (ms) | Service | Level | Trace | Duration (ms)',
    '---|---|---|---|---|---',
    ...timeline.map((e) =>
      [e.event, e.offsetMs, e.service, e.level, e.trace ?? '—', e.durationMs ?? '—'].join(' | '),
    ),
    '',
    'Messages, absolute times and original identifiers are omitted. Review before sharing. Signals are leads, never proof.',
    '',
  ].join('\n')
}
