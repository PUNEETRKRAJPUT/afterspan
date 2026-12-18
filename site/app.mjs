import { $, el, button, save } from './ui.mjs'
import { demo } from './core/demo.mjs'
import { audit, brief, notes } from './core/audit.mjs'
import { draw, names, values } from './flow.mjs'
import { setup } from './import.mjs'
const params = new URLSearchParams(location.search)
if (params.has('drill') || ['#studio', '#guide'].includes(location.hash))
  location.replace('lab.html' + location.search + location.hash)

let result, bundle, example, filters, page, selected, terms
const duration = (ms) =>
  ms === null ? '—' : ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(ms % 1000 ? 2 : 0) + ' s'
function human(n) {
  if (n < 1000) return n + ' ms'
  if (n < 60000) return +(n / 1000).toFixed(3) + ' s'
  return Math.floor(n / 60000) + 'm ' + +((n % 60000) / 1000).toFixed(3) + 's'
}
const iso = (t) => new Date(t).toISOString()
const perPage = 9
const titles = { issue: 'Issue', pending: 'Pending', unknown: 'Uncertain', ok: 'Clear' }
const short = {
  duplicate_effect: 'Multiple committed effects',
  missing_stage: 'Gap in event history',
  digest_drift: 'State mismatch',
  version_drift: 'Version mismatch',
  late_sink: 'Late delivery',
  coverage_gap: 'Incomplete history',
  repeated_observation: 'Repeated observation',
}

function load(next, scenario) {
  const computed = audit(next.rows, next.options)
  result = computed
  bundle = { rows: next.rows, options: result.options }
  example = scenario
  const { policy, asOf, sloMs, complete, stages } = result.options
  const approval = policy === 'approval'
  $('title').textContent = approval ? 'AI refund approvals' : scenario ? 'Order pipeline' : 'Event delivery'
  if (!scenario && approval) $('title').textContent = 'Approval audit'
  $('switch').textContent = approval ? 'Order demo ↗' : 'AI refunds ↗'
  $('switch').onclick = () => {
    if (!example) {
      $('picker').showModal()
      return
    }
    document.querySelector(approval ? '[data-demo=orders]' : '[data-demo=refunds]').click()
  }
  $('mode').textContent = scenario ? 'Demo' : 'Local'
  $('explain').textContent = approval
    ? 'Check each approved request against tool calls and committed effects.'
    : scenario
      ? 'Find missing orders, late arrivals and duplicate writes across six stages.'
      : 'Compare source events with downstream observations and committed effects.'
  $('scope').textContent =
    `${bundle.rows.length.toLocaleString('en-US')} rows  ·  ${duration(sloMs)} target  ·  ${complete.length}/${stages.length} exhaustive`
  $('cutoff').textContent = iso(asOf).replace('T', ' ').slice(0, 19) + ' UTC'
  $('measure').textContent = approval ? 'To ledger' : 'To sink'
  filters = { status: 'all', stage: null }
  page = 0
  selected = null
  $('search').value = ''
  terms = new Map()
  draw(result, filters, filter, scenario === 'orders')
  render()
}

function filter(key, value) {
  filters[key] = filters[key] === value ? (key === 'status' ? 'all' : null) : value
  if (key === 'stage') filters.status = 'all'
  if (value === 'all') filters.stage = null
  page = 0
  selected = null
  render()
}
function render() {
  const {
    flows,
    options: { policy },
  } = result
  const query = $('search').value.trim().toLowerCase()
  const filtered = flows.filter((f) => {
    if (filters.stage && !f.findings.some((s) => s.stage === filters.stage)) return false
    if (filters.status !== 'all' && filters.status !== f.status) return false
    if (!query) return true
    if (!terms.has(f))
      terms.set(
        f,
        [...f.rows.flatMap((r) => Object.values(r)), ...f.findings.flatMap((t) => [t.title, t.code])]
          .join('\n')
          .toLowerCase(),
      )
    return terms.get(f).includes(query)
  })
  const count = filtered.length
  $('count').textContent = count + ' event' + (count === 1 ? '' : 's')
  $('filters').replaceChildren()
  for (const [attr, name] of [
    ['status', values[filters.status]],
    ['stage', names[policy][filters.stage]],
  ]) {
    document
      .querySelectorAll('[data-' + attr + ']')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[attr] === filters[attr])))
    if (name && name !== values.all)
      $('filters').append(button('', () => filter(attr, filters[attr]), name + ' ×'))
  }
  const items = filtered.slice(page * perPage, (page + 1) * perPage)
  if (!items.includes(selected)) selected = items[0]
  $('events').replaceChildren(
    ...items.map((flow) => {
      const first = flow.findings[0]
      const found = first && (policy === 'approval' ? first.title : short[first.code] || first.title)
      const title = found || 'No discrepancy observed'
      const b = button(
        'event ' + flow.status,
        () => {
          selected = flow
          for (const other of $('events').children) other.removeAttribute('aria-current')
          b.setAttribute('aria-current', 'true')
          inspect()
          if (matchMedia('(max-width:810px)').matches) {
            $('inspector').focus({ preventScroll: true })
            $('inspector').scrollIntoView({ block: 'start' })
          }
        },
        el('span', '', flow.eventId),
        el('span', '', el('i', 'dot status'), title),
        el('span', '', duration(flow.latencyMs)),
      )
      b.title = flow.eventId + ' · ' + title
      if (flow === selected) b.setAttribute('aria-current', 'true')
      return b
    }),
  )
  if (!count)
    $('events').append(
      el('p', 'empty', 'No events match these filters. Try a different stage or clear the search.'),
    )
  $('pager').hidden = count <= perPage
  function jump(label, step, disabled) {
    const b = button(
      'icon',
      () => {
        page += step
        render()
        $('events').firstElementChild.focus()
      },
      step === 1 ? '→' : '←',
    )
    b.setAttribute('aria-label', label + ' page')
    b.disabled = disabled
    return b
  }
  $('pager').replaceChildren(
    jump('Previous', -1, page === 0),
    `${page + 1} of ${Math.ceil(count / perPage)}`,
    jump('Next', 1, (page + 1) * perPage >= count),
  )
  inspect()
}
function inspect() {
  const box = $('inspector')
  if (!selected) {
    box.replaceChildren(el('p', 'empty', 'Select an event to review its evidence.'))
    return
  }
  const { status, rows, findings, eventId } = selected
  const { stages, policy, complete } = result.options
  const labels = names[policy]
  box.replaceChildren(
    el('div', 'heading', el('h2', '', eventId), el('span', 'tag ' + status, el('i', 'dot'), titles[status])),
  )
  if (!findings.length)
    box.append(
      el(
        'p',
        'empty',
        'No discrepancy in the supplied records. The comparison is limited to recorded fields and observed IDs.',
      ),
    )
  for (const finding of findings) {
    const tone = { error: 'issue', warning: 'unknown', info: finding.code === 'pending' ? 'pending' : 'ok' }[
      finding.severity
    ]
    box.append(
      el(
        'div',
        'finding ' + tone,
        el('h3', '', labels[finding.stage] + ' · ' + finding.title),
        el(
          'p',
          '',
          finding.detail.replace(/(\d+) ms/g, (_, n) => human(+n)),
        ),
        el('p', '', el('b', '', 'Next check'), finding.check),
      ),
    )
  }
  const timeline = el('div', 'timeline', el('h3', '', 'Evidence · UTC'))
  for (const stage of stages) {
    const group = rows.filter((r) => r.stage === stage)
    const first = group[0]
    const issue = findings.find((f) => f.stage === stage)
    const tone =
      issue?.severity === 'error' ? 'issue' : issue?.severity === 'warning' ? 'unknown' : first ? 'ok' : ''
    const details = el(
      'details',
      '',
      el(
        'summary',
        'rowtitle',
        el('span', 'dot status ' + tone),
        labels[stage],
        el(
          'span',
          'mono',
          first ? iso(first.time).slice(11, 23) + (group.length > 1 ? ' ×' + group.length : '') : 'No record',
        ),
      ),
    )
    const entries = el('div', '')
    details.append(entries)
    let size = 0
    function more() {
      entries.querySelector('button')?.remove()
      for (const r of group.slice(size, size + 15)) {
        const record = el('div', 'record')
        for (const [key, v] of Object.entries(r))
          if (!['stage', 'eventId'].includes(key))
            record.append(
              el(
                'div',
                'rowvalue',
                el('span', '', key),
                el('span', '', ['time', 'expiresAt'].includes(key) ? iso(v) : String(v)),
              ),
            )
        entries.append(record)
      }
      size += 15
      if (group.length > size) entries.append(button('', more, 'Show more records'))
    }
    details.ontoggle = () => {
      if (details.open && !size) more()
    }
    entries.append(
      el(
        'p',
        '',
        complete.includes(stage)
          ? 'Declared exhaustive through the cutoff.'
          : 'Partial export. Missing rows are inconclusive.',
      ),
    )
    timeline.append(details)
  }
  box.append(timeline)
  if (matchMedia('(max-width:810px)').matches)
    box.append(
      button('empty', () => $('events').querySelector('[aria-current]')?.focus(), '↑ Return to events'),
    )
}
$('search').oninput = () => {
  page = 0
  selected = null
  render()
}
$('dataset').onclick = () => $('picker').showModal()
for (const button of document.querySelectorAll('[data-demo]'))
  button.onclick = () => {
    const id = button.dataset.demo
    load(demo(id), id)
    $('picker').close()
    history.replaceState(null, '', '?demo=' + id)
  }
$('export').onclick = () => {
  $('include').checked = false
  $('reports').showModal()
}
$('md').onclick = () => {
  save('afterspan.md', notes(result))
  $('reports').close()
}
$('json').onclick = () => {
  save('afterspan.json', JSON.stringify(brief(result, $('include').checked), null, 2))
  $('reports').close()
}
setup(
  () => bundle,
  (next, editing) => {
    load(next, editing ? example : null)
    if (!editing) history.replaceState(null, '', location.pathname)
  },
)
const initial = params.get('demo') === 'refunds' ? 'refunds' : 'orders'
load(demo(initial), initial)
