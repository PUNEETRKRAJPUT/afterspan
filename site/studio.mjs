import './wave.mjs'
import drills from './drills.mjs'
import { readFiles, maxBytes, simulate } from './core/records.mjs'
import { signals, metrics, markdown, report } from './core/analysis.mjs'
const $ = (id) => document.getElementById(id)
function el(tag, txt, cls = '') {
  const node = document.createElement(tag)
  node.textContent = txt
  node.className = cls
  return node
}
function button(label, handler, cls = '') {
  const b = el('button', label, cls)
  b.onclick = handler
  return b
}
const seek = $('seek'),
  feed = $('events'),
  side = $('decision'),
  service = $('service'),
  filter = $('filter')
const batch = 80
let drill, rows, cursor, choice, trace, offset, timer, ceiling, seenSignals
function stop() {
  clearInterval(timer)
  timer = null
  $('play').textContent = '▶ Play'
}
function clearFilters() {
  trace = ''
  filter.value = ''
  service.value = ''
  offset = null
}
function load(d, imported) {
  stop()
  drill = d
  rows = imported ?? simulate(d)
  choice = null
  ceiling = d?.pause ?? rows.length
  cursor = ceiling
  $('topic').textContent = d ? 'Drill / ' + d.topic : 'Local replay'
  $('title').textContent = d?.title ?? 'Your incident'
  $('summary').textContent =
    d?.summary ?? 'Times are relative to the first event. Click a trace ID to isolate that request.'
  clearFilters()
  update()
}
function update() {
  const visible = rows.slice(0, cursor)
  seek.value = 1
  seek.max = ceiling
  seek.value = cursor
  seek.disabled = ceiling === 1
  $('play').disabled = ceiling === 1
  $('position').textContent = cursor + ' / ' + rows.length
  $('export').disabled = !!drill && choice === null
  $('export').title = $('export').disabled
    ? 'Make a decision to unlock the full report'
    : 'Export the full timeline, including filtered events'
  const previous = service.value
  service.replaceChildren(
    new Option('All services', ''),
    ...Array.from(new Set(visible.map((r) => r.service)))
      .sort()
      .map((s) => new Option(s, s)),
  )
  service.value = previous
  if (!service.value) service.value = ''
  const m = metrics(visible)
  $('status').textContent =
    `${m.services} service${m.services === 1 ? '' : 's'} · ${m.errors} error${m.errors === 1 ? '' : 's'} · ${m.durationMs / 1000}s` +
    (m.beforeAndAfter.length ? ` · Error share around deploy ${m.beforeAndAfter.join('% → ')}%` : '')
  renderEvents()
  renderSide(visible)
}
function renderEvents() {
  const q = filter.value.toLowerCase().trim()
  const visible = rows
    .slice(0, cursor)
    .filter(
      (r) =>
        (!trace || r.trace === trace) &&
        (!service.value || r.service === service.value) &&
        [r.service, r.message, r.level, r.trace].some((s) => s.toLowerCase().includes(q)),
    )
  if (offset === null || offset >= visible.length)
    offset = Math.max(0, Math.floor((visible.length - 1) / batch) * batch)
  const end = Math.min(visible.length, offset + batch)
  $('reset').hidden = !(trace || service.value || q)
  $('reset').textContent = trace ? 'Clear trace ×' : 'Clear'
  $('count').textContent = visible.length ? `${offset + 1}–${end} of ${visible.length} events` : '0 events'
  $('prev').hidden = !offset
  $('next').hidden = end === visible.length
  feed.replaceChildren()
  for (const r of visible.slice(offset, end)) {
    const line = el('div', '', 'event ' + r.level)
    const t = el('span', '+' + (r.time - rows[0].time) / 1000 + 's', 'offset')
    t.title = new Date(r.time).toISOString()
    const name = el('strong', r.service)
    name.append(el('span', r.level, 'badge'))
    line.append(
      t,
      name,
      el('span', r.message + (r.duration === null ? '' : ' · ' + r.duration + ' ms'), 'message'),
    )
    if (r.trace) {
      const b = button(
        r.trace,
        () => {
          trace = trace ? '' : r.trace
          offset = null
          renderEvents()
        },
        'trace',
      )
      b.title = 'Filter by trace ' + r.trace
      b.setAttribute('aria-pressed', String(trace === r.trace))
      line.append(b)
    }
    feed.append(line)
  }
  if (!visible.length) feed.append(el('p', 'No matching events. Change the filter or advance the replay.'))
  if (timer || offset > 0 || cursor === ceiling) feed.scrollTop = feed.scrollHeight
}
function renderSide(visible) {
  side.replaceChildren()
  const label = (t) => el('span', t, 'badge')
  if (drill && cursor < drill.pause) {
    side.append(
      label('Replay'),
      el('h3', 'Watch the timeline'),
      el('p', 'The replay pauses at the decision point.'),
      button('Jump to decision', () => {
        stop()
        cursor = drill.pause
        update()
        side.querySelector('button')?.focus({ preventScroll: true })
      }),
    )
  } else if (drill && choice === null) {
    side.append(label('Decision point'), el('h3', drill.question))
    drill.choices.forEach((c, i) =>
      side.append(
        button(c, () => {
          stop()
          choice = i
          ceiling = rows.length
          clearFilters()
          update()
          side.querySelector('button').focus({ preventScroll: true })
        }),
      ),
    )
  } else {
    if (drill) {
      side.append(
        label(choice === drill.answer ? 'Correct choice' : 'Here’s a stronger move'),
        el('h3', drill.choices[drill.answer]),
        el('p', drill.explanation),
      )
      if (cursor === drill.pause)
        side.append(
          button(
            'Reveal recovery →',
            () => {
              stop()
              cursor = ceiling
              update()
              side.querySelector('button')?.focus({ preventScroll: true })
            },
            'primary',
          ),
        )
      else if (cursor === ceiling)
        side.append(
          button(
            'Next drill →',
            () => openDrill(drills[(drills.indexOf(drill) + 1) % drills.length]),
            'primary',
          ),
        )
      side.append(
        button('Restart drill', () => {
          load(drill)
          side.querySelector('button')?.focus({ preventScroll: true })
        }),
      )
    } else {
      side.append(label('All visible time · unfiltered'), el('h3', 'Signals to investigate'))
      seenSignals = signals(visible, drills)
      if (!seenSignals.length)
        side.append(el('p', 'No detector matched this window. Other problems may still be present.'))
      for (const hit of seenSignals) {
        side.append(
          button(`#${hit.index + 1} · ${hit.signal} ↗`, () => {
            stop()
            clearFilters()
            offset = Math.floor(hit.index / batch) * batch
            renderEvents()
            const target = feed.children[hit.index - offset]
            target.tabIndex = -1
            target.focus()
          }),
          el('p', hit.check),
        )
      }
      side.append(
        el('p', 'The brief includes all events. Review timing and aliases before sharing.'),
        button('Clear local data', () => openDrill(drills[0])),
      )
    }
  }
}
function move(n) {
  cursor = n
  offset = null
  update()
}
seek.oninput = () => {
  stop()
  move(+seek.value)
}
$('play').onclick = () => {
  if (timer) return stop()
  if (cursor === ceiling) move(1)
  $('play').textContent = 'Ⅱ Pause'
  timer = setInterval(
    () => {
      const left = ceiling - cursor
      if (left <= 1) stop()
      move(cursor + Math.min(left, Math.ceil(ceiling / 80)))
      if (cursor === ceiling) stop()
    },
    ceiling > 50 ? 240 : 940,
  )
}
$('reset').onclick = () => {
  clearFilters()
  renderEvents()
}
$('prev').onclick = () => {
  offset = Math.max(0, offset - batch)
  renderEvents()
  feed.scrollTop = 0
}
$('next').onclick = () => {
  offset += batch
  renderEvents()
  feed.scrollTop = 0
}
filter.oninput = service.onchange = () => {
  offset = null
  renderEvents()
}
$('export').onclick = () => {
  const file = new Blob([markdown(report(rows, drills))], { type: 'text/markdown' })
  const a = el('a', '')
  a.href = URL.createObjectURL(file)
  a.download = 'afterspan-brief.md'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
function openDrill(d) {
  $('picker').close()
  history.replaceState(null, '', '?drill=' + encodeURIComponent(d.id) + '#studio')
  load(d)
  $('title').tabIndex = -1
  $('title').focus({ preventScroll: true })
  $('studio').scrollIntoView()
}
function list() {
  const matches = drills.filter((d) =>
    [d.title, d.topic, d.summary].join(' ').toLowerCase().includes($('lookup').value.toLowerCase().trim()),
  )
  $('choices').replaceChildren(
    ...matches.map((d) => {
      const item = button(d.title, () => openDrill(d))
      item.append(el('span', d.topic, 'badge'))
      return item
    }),
  )
  if (!matches.length) $('choices').append(el('p', 'No drill matches this search.'))
}
$('lookup').oninput = list
$('drills').onclick = () => {
  stop()
  $('lookup').value = ''
  list()
  $('picker').showModal()
  $('lookup').focus()
}
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()))
function upload() {
  stop()
  $('warning').textContent = ''
  $('upload').showModal()
}
document.querySelectorAll('[data-import]').forEach((b) => (b.onclick = upload))
let revision = 0
async function ingest(files) {
  const id = ++revision
  $('files').value = ''
  try {
    if (files.reduce((n, f) => n + f.size, 0) > maxBytes) throw Error('Choose up to 8 MiB in total.')
    const contents = await Promise.all(files.map((f) => f.text()))
    if (id !== revision || !$('upload').open) return
    const imported = readFiles(contents)
    $('upload').close()
    history.replaceState(null, '', location.pathname + '#studio')
    load(null, imported)
    $('title').tabIndex = -1
    $('title').focus({ preventScroll: true })
    $('studio').scrollIntoView()
  } catch (e) {
    $('warning').textContent = e.message
  }
}
$('files').onchange = (e) => ingest([...e.target.files])
document.ondragover = (e) => e.preventDefault()
document.ondrop = (e) => {
  e.preventDefault()
  if (!e.dataTransfer.files.length) return
  $('picker').close()
  upload()
  ingest([...e.dataTransfer.files])
}
$('drills').textContent = `All drills (${drills.length}) ↓`
load(drills.find((d) => d.id === new URLSearchParams(location.search).get('drill')) ?? drills[0])
