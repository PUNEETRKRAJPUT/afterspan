import { $, el, button, save } from '../ui.mjs'
import { review, summary } from '../core/review.mjs'
import { triage, triageNotes } from '../core/triage.mjs'
import { sample, baseline as prior } from './sample.mjs'
import { limits } from '../core/evidence.mjs'
const tones = { missing: 'issue', partial: 'pending', stale: 'unknown', covered: 'ok', removed: 'unknown' }
const notes = {
  missing: 'No report includes this asset. Check ownership and whether the expected report was collected.',
  stale: 'The report predates the freshness window. Obtain a current export before acting on these counts.',
  partial:
    'Coverage is incomplete. Verify pagination, run completion and the filters used to generate the export.',
  covered:
    'The supplied report is current and declared complete. Confirm each finding and its disposition with the provider.',
  removed: 'Only present in the baseline. Confirm inventory changes before interpreting the missing report.',
}
let report,
  active,
  filter,
  cases,
  page,
  operation = 0,
  groups
const key = ({ scope, layer, asset }) => JSON.stringify([scope, layer, asset])
const label = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
const reasonText = {
  critical: 'Open critical',
  high: 'Open high',
  unknown: 'Status unknown',
  unrated: 'Unrated open',
  incomplete: 'Report gap',
  increases: 'Count up',
  inconclusive: 'No comparison',
  removed: 'Baseline only',
}

function priorities() {
  const { items, totals } = triage(report)
  cases = new Map(items.map((item) => [key(item), item]))
  const ordered = [...items, ...report.assets.filter((asset) => !cases.has(key(asset)))]
  const urgent = items.filter((item) => item.critical || item.high)
  $('story').textContent = totals.review
    ? label(totals.review, 'asset') + (totals.review === 1 ? ' needs review' : ' need review')
    : 'No assets meet the review criteria'
  $('context').textContent =
    label(urgent.length, 'asset') +
    ' with open critical or high findings · ' +
    label(totals.incomplete, 'report gap') +
    (report.since === undefined ? '' : ' · ' + label(totals.inconclusive, 'inconclusive comparison'))
  const views = [
    ['To review', items, ''],
    ['Critical or high', urgent, 'issue'],
    ['Report gaps', items.filter((item) => item.reasons.includes('incomplete')), 'unknown'],
    ...(report.since !== undefined ? [['Count up', items.filter((item) => item.change > 0), 'pending']] : []),
    ['All assets', ordered, ''],
  ]
  filter = items.length ? items : ordered
  $('priorities').replaceChildren(
    ...views.map(([name, rows, tone]) => {
      const control = button(
        'stat ' + tone,
        () => {
          filter = rows
          for (const option of $('priorities').children)
            option.setAttribute('aria-pressed', String(option === control))
          $('search').value = ''
          page = 0
          active = null
          render()
        },
        el('b', '', rows.length),
        el('span', '', name),
      )
      control.setAttribute('aria-pressed', String(rows === filter))
      return control
    }),
  )
}

function load(current, before, demo = false) {
  report = review(current, before)
  priorities()
  $('mode').textContent = demo ? 'Demo' : 'Local'
  $('restore').hidden = demo
  groups = new Map()
  for (const f of report.findings) {
    if (!groups.has(key(f))) groups.set(key(f), [])
    groups.get(key(f)).push(f)
  }
  const { totals: t, coveragePercent } = report
  $('percent').textContent = coveragePercent + '%'
  $('covered').textContent = `${t.covered} of ${t.expected} current assets covered`
  $('age').textContent =
    `${new Date(report.asOf).toISOString().slice(0, 16).replace('T', ' ')} UTC · ${report.maxAgeMs % 3600000 === 0 ? report.maxAgeMs / 3600000 + ' h' : report.maxAgeMs / 1000 + ' s'} window`
  const stats = [
    ['open', 'Open', ''],
    ['critical', 'Critical', 'issue'],
    ['high', 'High', 'unknown'],
    ['missing', 'Missing', 'issue'],
    ['stale', 'Stale', 'unknown'],
  ]
  $('totals').replaceChildren(
    ...stats.map(([k, label, cls]) =>
      el('div', 'stat ' + cls, el('b', '', String(t[k])), el('span', '', label)),
    ),
  )
  $('layers').replaceChildren(
    ...report.layers.map((layer) => {
      const label = el('label', '', el('span', '', layer.layer))
      const progress = el('progress', '')
      progress.max = layer.expected
      progress.value = layer.covered
      label.append(progress, el('span', 'mono', layer.covered + ' / ' + layer.expected))
      return label
    }),
  )
  $('delta').textContent = before
    ? `Δ shows the change in open counts since ${new Date(report.since).toISOString().slice(0, 10)}. A dash means coverage or status prevents comparison. Count changes alone cannot establish a fix.`
    : 'Add an earlier snapshot to compare open counts (Δ).'
  $('search').value = ''
  active = null
  page = 0
  render()
}
function show() {
  const box = $('inspector')
  if (!active) {
    box.replaceChildren(el('p', 'empty', 'Select an asset to review its reports.'))
    return
  }
  const { coverage, asset, scope, layer } = active
  const heading = el('div', 'heading', el('h2', '', asset), el('span', 'tag ' + tones[coverage], coverage))
  const item = cases.get(key(active))
  const intro = el(
    'div',
    'finding ' + tones[coverage],
    el('h3', '', scope + ' · ' + layer),
    el('p', '', notes[coverage]),
  )
  box.replaceChildren(heading)
  if (item) {
    const facts = el(
      'div',
      'case-evidence',
      el('div', 'kicker', item.ref + ' · ' + scope + ' · ' + layer),
      el('h3', '', item.evidence.join(' · ')),
      el('p', '', notes[coverage]),
      el('h3', '', 'Ask the owner'),
      el('ul', '', ...item.questions.map((q) => el('li', '', q))),
    )
    box.append(facts)
  } else box.append(intro)
  const list = groups.get(key(active)) ?? []
  const entries = el(
    'div',
    'timeline',
    el('h3', '', list.length === 1 ? '1 report entry' : list.length + ' report entries'),
  )
  let offset = 0
  function add() {
    entries.querySelector('button')?.remove()
    for (const f of list.slice(offset, offset + 20)) {
      const cls =
        f.status === 'closed'
          ? ''
          : f.severity === 'critical'
            ? 'issue'
            : f.severity === 'high'
              ? 'unknown'
              : 'pending'
      entries.append(
        el(
          'div',
          'entry',
          el('div', 'rowtitle', el('span', 'mono', f.rule), el('span', 'tag ' + cls, f.severity)),
          el('p', '', f.format + ' · ' + f.status),
        ),
      )
    }
    offset += 20
    if (list.length > offset) entries.append(button('', add, 'More entries'))
  }
  add()
  if (list.some((f) => f.status === 'closed'))
    entries.append(
      el('p', '', 'A closed entry may be dismissed or suppressed. Check the provider’s original record.'),
    )
  box.append(entries)
}
function render() {
  const q = $('search').value.trim().toLowerCase()
  const selected = filter.filter((r) =>
    [r.scope, r.layer, r.coverage, r.asset, r.ref ?? ''].some((t) => t.toLowerCase().includes(q)),
  )
  $('inventory').textContent = label(selected.length, 'asset')
  const items = selected.slice(page * 12, page * 12 + 12)
  if (!items.includes(active)) active = items[0]
  $('assets').replaceChildren(
    ...items.map((asset) => {
      const delta = asset.change == null ? '—' : asset.change > 0 ? '+' + asset.change : String(asset.change)
      const reason = asset.reasons?.[0]
      const color = reason === 'critical' ? 'issue' : reason === 'high' ? 'unknown' : ''
      const b = button(
        'event matrix',
        () => {
          active = asset
          for (const row of $('assets').children) row.removeAttribute('aria-current')
          b.setAttribute('aria-current', 'true')
          show()
          if (matchMedia('(max-width:810px)').matches) $('inspector').focus()
        },
        el('span', '', asset.asset, el('small', '', asset.scope)),
        el('span', 'reason status ' + color, reasonText[reason] ?? '—', el('small', '', asset.ref ?? '')),
        el('span', 'status ' + tones[asset.coverage], asset.coverage),
        el('span', '', asset.coverage === 'missing' ? '—' : (asset.open ?? '—')),
        el('span', '', delta),
      )
      if (active === asset) b.setAttribute('aria-current', 'true')
      return b
    }),
  )
  if (!items.length) $('assets').append(el('p', 'empty', 'No assets match this filter.'))
  $('pager').hidden = selected.length <= 12
  const prev = button(
      '',
      () => {
        page--
        render()
      },
      'Previous',
    ),
    next = button(
      '',
      () => {
        page++
        render()
      },
      'Next',
    )
  prev.disabled = !page
  next.disabled = (page + 1) * 12 >= selected.length
  $('pager').replaceChildren(prev, el('span', '', page + 1), next)
  show()
}
async function read(file) {
  if (!file || file.size > limits.bytes) throw Error('Choose a snapshot up to 8 MiB.')
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
  } catch {
    throw Error('Use a valid UTF-8 JSON snapshot.')
  }
}
$('import').onclick = () => {
  $('error').textContent = ''
  $('editor').showModal()
}
$('editor').onclose = () => {
  operation++
  $('current').value = ''
  $('prior').value = ''
}
$('analyze').onclick = async () => {
  const request = ++operation
  try {
    const current = await read($('current').files[0])
    const before = $('prior').files[0] ? await read($('prior').files[0]) : undefined
    if (request !== operation) return
    load(current, before)
    $('editor').close()
  } catch (e) {
    $('error').textContent = e.message
  }
}
$('search').oninput = () => {
  page = 0
  render()
}
$('export').onclick = () => save('coverage.json', JSON.stringify(summary(report), null, 2))
$('brief').onclick = () => save('afterspan-review.md', triageNotes(report))
$('restore').onclick = () => load(sample, prior, true)
load(sample, prior, true)
