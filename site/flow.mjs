import { $, el, button, icon, svg } from './ui.mjs'
let paused = false
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function pause() {
  const line = document.querySelector('.ribbons')
  if (line) {
    if (paused || reduced.matches) line.pauseAnimations()
    else line.unpauseAnimations()
  }
  $('motion').replaceChildren(icon(paused ? 'play' : 'pause'))
  $('motion').setAttribute('aria-label', paused ? 'Play flow animation' : 'Pause flow animation')
}
$('motion').onclick = () => {
  paused = !paused
  pause()
}
reduced.onchange = pause

// Each line joins two stages. Motion illustrates direction only. All displayed
// counts are distinct event IDs, so retries cannot inflate the delivery count.
function ribbons(n) {
  const root = svg('svg', {
    viewBox: '0 0 1200 100',
    preserveAspectRatio: 'none',
    class: 'ribbons',
    'aria-hidden': 'true',
  })
  const step = 1200 / n
  for (let i = 0; i < n - 1; i++) {
    const x = step * (i + 0.5)
    for (let j = -6; j <= 6; j++) {
      const spread = ((24 + 6 * Math.cos(i * 2)) * j) / 6
      const wave = Math.sin(i * 2 + j * 0.5) * 19
      const d = `M${x} 50 C${x + step * 0.38} ${50 + spread + wave} ${x + step * 0.62} ${50 + spread - wave} ${x + step} 50`
      const color = j < 0 ? '#70debb' : '#c0f982'
      const line = svg('path', {
        d,
        fill: 'none',
        stroke: color,
        opacity: 0.4 - Math.abs(j) * 0.036,
        'stroke-width': 1,
      })
      root.append(line)
      if (j % 3 === 0) {
        const spark = svg('circle', { r: j === 0 ? 2.3 : 1.5, fill: color })
        spark.append(
          svg('animateMotion', {
            path: d,
            dur: 2.6 + 0.12 * j + 0.35 * Math.cos(i) + 's',
            begin: -(j + 8) * 0.29 + 's',
            repeatCount: 'indefinite',
          }),
        )
        root.append(spark)
      }
    }
  }
  return root
}
export const names = {
  delivery: {
    source: 'Source',
    outbox: 'Outbox',
    cdc: 'CDC',
    kafka: 'Kafka',
    consumer: 'Consumer',
    sink: 'Sink',
  },
  approval: { source: 'Approval', consumer: 'Tool call', sink: 'Ledger' },
}
export const values = {
  all: 'All events',
  issue: 'Issues',
  unknown: 'Uncertain',
  pending: 'Pending',
  ok: 'Clear',
}
export function draw(result, filters, update, orders) {
  const {
    flows,
    totals,
    options: { stages, policy, complete },
  } = result
  const labels = names[policy]
  const plot = $('plot')
  plot.className = 'plot ' + ({ 2: 'two', 4: 'four' }[stages.length] || '')
  plot.replaceChildren(ribbons(stages.length))
  for (const stage of stages) {
    const affected = flows.filter((flow) => flow.findings.some((f) => f.stage === stage))
    const count = flows.filter((flow) => flow.rows.some((r) => r.stage === stage)).length
    const error = affected.filter((flow) =>
      flow.findings.some((f) => f.stage === stage && f.severity === 'error'),
    ).length
    const tone = error
      ? 'issue'
      : affected.some((flow) => flow.findings.some((f) => f.stage === stage && f.severity === 'warning'))
        ? 'unknown'
        : ''
    const caption = error
      ? error + (error > 1 ? ' issues' : ' issue')
      : affected.length
        ? affected.length + ' to review'
        : 'No findings'
    const title = orders
      ? { source: 'Orders DB', cdc: 'Debezium', sink: 'Warehouse' }[stage] || labels[stage]
      : labels[stage]
    const node = button(
      'node',
      () => update('stage', stage),
      el('span', 'tile', icon(policy === 'approval' && stage === 'source' ? 'shield' : stage)),
      el('strong', '', title),
      el('span', 'sub', count.toLocaleString('en-US') + ' seen'),
      el('span', 'notice ' + tone, el('span', 'dot'), caption),
    )
    node.title =
      (complete.includes(stage) ? 'Exhaustive' : 'Partial') +
      ' export · Filter findings here. An event can appear at multiple stages.'
    node.dataset.stage = stage
    node.setAttribute('aria-pressed', String(filters.stage === stage))
    plot.append(node)
  }
  pause()
  $('totals').replaceChildren(
    ...Object.entries(values).map(([key, label]) => {
      const b = button(
        'stat ' + key,
        () => update('status', key),
        el('b', '', (totals[key] ?? flows.length).toLocaleString('en-US')),
        el('span', '', label),
      )
      b.dataset.status = key
      b.setAttribute('aria-pressed', String(filters.status === key))
      return b
    }),
  )
}
