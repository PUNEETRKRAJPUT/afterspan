import { $, el, button, save, svg } from './ui.mjs'
import { decode, limits, normalize, timeMs } from './core/evidence.mjs'
import { review } from './core/replay.mjs'
import { replayDemo } from './core/replay-demo.mjs'
import { replayNotes, replayReport } from './core/replay-report.mjs'

const titles = {
  committed: 'Committed',
  missing: 'Missing',
  pending: 'Pending',
  conflict: 'Conflict',
  unknown: 'Unverified',
  recovered: 'Recovered',
  regressed: 'Regressed',
}
const advice = {
  committed: 'Exclude from the retry list',
  missing: 'Check for in-flight writes',
  pending: 'Wait for the delivery window',
  conflict: 'Investigate the conflict',
  unknown: 'Get more evidence',
  recovered: 'Exclude from the retry list',
  regressed: 'Pause and check the ledger',
}
const reasons = {
  single_receipt: 'One receipt matches this event. Sending it again could repeat the write.',
  multiple_receipts:
    'Distinct receipt IDs point to one event. Check the ledger and the receiver’s deduplication rule before taking action.',
  no_receipt:
    'The delivery target passed with no receipt in the complete export. Verify the warehouse watermark and outstanding retries.',
  within_window: 'The event is still within its target. Recheck after the deadline.',
  new_receipt:
    'A new receipt appears after the first cutoff. Check the delivery time against the original target.',
  event_not_found: 'No observation matches this ID in the snapshot.',
  source_missing: 'The source commit is missing.',
  source_partial: 'The source history is partial.',
  sink_partial: 'The destination history is partial.',
  unidentified_receipt: 'A destination row has no receipt ID.',
  shared_receipt: 'Different event IDs claim the same receipt. Verify ownership against the ledger.',
  identity_conflict: 'Check the original event ID, key and broker position.',
  state_conflict: 'Values or versions disagree. Compare the recorded state with the source.',
  time_conflict: 'The timestamps are out of sequence. Check the clocks and export boundaries.',
  source_changed: 'The original commit changed across snapshots.',
  receipt_changed: 'The original receipt changed across snapshots.',
  receipt_disappeared: 'The earlier receipt is absent in the new export.',
  event_disappeared: 'This event disappeared from the new export.',
  backdated_receipt: 'A new receipt predates or matches the previous cutoff. Verify export coverage.',
}
const now = (item) => item.after ?? item.before
const display = (item) =>
  item.verdict === 'conflict' && item.reasons.includes('multiple_receipts')
    ? 'Duplicate'
    : titles[item.verdict]
const tone = (item) => 'tone-' + item.verdict
const stamp = (snapshot) => new Date(timeMs(snapshot.options.asOf)).toISOString().slice(11, 19) + ' UTC'
let batch,
  isDemo,
  pre,
  post,
  result,
  selected,
  page,
  visible,
  operation = 0
function start(data, demo) {
  const first = review(data.before, data.ids)
  const second = data.after && review(data.before, data.ids, data.after)
  batch = data
  isDemo = demo
  pre = first
  post = second
  selected = null
  $('query').value = ''
  $('filter').value = ''
  $('controls').hidden = demo
  $('after').parentElement.hidden = !post
  $('follow').hidden = Boolean(post)
  $('followError').textContent = ''
  $('from').textContent = demo ? 'Order events' : 'Requested IDs'
  $('to').textContent = demo ? 'Warehouse receipts' : 'Receipt IDs'
  switchView(false)
}

function switchView(compare) {
  result = compare ? post : pre
  $('before').setAttribute('aria-pressed', String(!compare))
  $('after').setAttribute('aria-pressed', String(compare))
  const view = compare ? batch.after : batch.before
  $('source').textContent =
    (isDemo
      ? 'Order demo · Kafka → Warehouse'
      : 'Local snapshot · ' + new Date(timeMs(view.options.asOf)).toISOString().slice(0, 10)) +
    ' · ' +
    stamp(view)
  const { items, totals, blocked } = result
  const matched = totals.committed + totals.recovered
  $('story').textContent = isDemo
    ? compare
      ? totals.recovered + ' late arrival. ' + totals.regressed + ' new duplicate.'
      : items.length +
        ' orders. ' +
        new Set(items.flatMap((i) => i.before.receipts)).size +
        ' receipts. ' +
        totals.missing +
        ' missing write.'
    : matched + ' of ' + items.length + ' with one matching receipt'
  $('decision').textContent = blocked
    ? items.length - matched + ' of ' + items.length + ' need review'
    : 'All listed events have a matching receipt'
  const previous = $('filter').value
  $('filter').replaceChildren(new Option('All findings · ' + items.length, ''))
  for (const [key, count] of Object.entries(totals))
    if (count) $('filter').add(new Option(titles[key] + ' · ' + count, key))
  if (totals[previous]) $('filter').value = previous
  if (isDemo) selected = compare ? items[3] : items[1]
  else selected = items.find((i) => !['committed', 'recovered'].includes(i.verdict)) ?? items[0]
  page = Math.floor(items.indexOf(selected) / 5)
  render()
}
function render() {
  const query = $('query').value.toLowerCase()
  const filtered = result.items.filter(
    (item) =>
      (!$('filter').value || item.verdict === $('filter').value) &&
      (!query ||
        [item.eventId, ...item.before.receipts, ...(item.after?.receipts ?? [])].some((id) =>
          id.toLowerCase().includes(query),
        )),
  )
  if (page * 5 >= filtered.length) page = 0
  visible = filtered.slice(page * 5, page * 5 + 5)
  if (!visible.includes(selected)) selected = visible[0]
  $('matches').replaceChildren()
  $('links').replaceChildren()
  if (!visible.length) {
    $('matches').append(el('p', 'empty', 'No matches. Check filters or search another ID.'))
    $('links').append(el('p', 'empty', 'No matching events'))
  }
  for (const item of visible) {
    const { attempts, receipts } = now(item)
    const count = item.after ? item.before.receipts.length + ' → ' + receipts.length : String(receipts.length)
    const pick = () => choose(item, true)
    const b = button(
      'match ' + tone(item),
      pick,
      el('span', 'id', item.eventId),
      el('span', 'attempts', String(attempts)),
      el('span', 'n', count),
      el('span', 'state', el('i', 'dot'), display(item)),
    )
    b.title = item.eventId + ' · ' + attempts + ' consumer rows · ' + count + ' distinct receipts'
    $('matches').append(b)
    $('links').append(line(item, pick))
  }
  choose(selected, false)
  const pages = Math.ceil(filtered.length / 5)
  $('pages').hidden = pages < 2
  function jump(step) {
    const b = button(
      '',
      () => {
        page += step
        render()
        $('matches').firstElementChild.focus()
      },
      step < 0 ? 'Previous' : 'Next',
    )
    b.disabled = page + step < 0 || page + step >= pages
    return b
  }
  $('pages').replaceChildren(jump(-1), page + 1 + ' / ' + pages, jump(1))
}

function line(item, pick) {
  const { receipts } = now(item)
  const path = svg('svg', { viewBox: '0 0 240 44', preserveAspectRatio: 'none', 'aria-hidden': 'true' })
  const targets = receipts.length > 1 ? [12, 32] : [22]
  for (const y of targets) {
    const d = 'M4 22 C110 22 125 ' + y + ' 236 ' + y
    path.append(svg('path', { d, class: receipts.length ? 'trail' : 'gap' }))
    if (receipts.length) path.append(svg('path', { d, class: 'pulse', pathLength: '100' }))
    path.append(svg('circle', { cx: 236, cy: y, r: 3.1, class: receipts.length ? 'end' : 'hollow' }))
  }
  path.append(svg('circle', { cx: 4, cy: 22, r: 3.1, class: 'end' }))
  const label = receipts.length
    ? receipts.slice(0, 2)
    : [item.verdict === 'missing' ? 'Missing' : 'None seen']
  const b = button(
    'wire ' + tone(item),
    pick,
    el('span', 'id', item.eventId),
    path,
    el(
      'span',
      'dest',
      ...label.map((r, i) =>
        el('span', '', i && receipts.length > 2 ? '+ ' + (receipts.length - 1) + ' others' : r),
      ),
    ),
  )
  b.title = display(item) + ' · Inspect evidence'
  return b
}

function choose(item, focus) {
  selected = item
  for (const id of ['links', 'matches']) {
    Array.from($(id).children).forEach((b, i) => {
      if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', String(visible[i] === item))
    })
  }
  const box = $('evidence')
  box.replaceChildren()
  if (!item) return
  box.className = tone(item)
  const duplicate = item.reasons.includes('multiple_receipts')
  const title = duplicate && item.verdict === 'conflict' ? 'Investigate the duplicate' : advice[item.verdict]
  const detail = item.reasons.map((r) => reasons[r] ?? r.replaceAll('_', ' ')).join(' ')
  const prefix =
    item.verdict === 'committed' && now(item).attempts > 1
      ? 'Repeated consumer observations alone don’t prove a second write. '
      : ''
  box.append(el('div', 'id', item.eventId), el('h3', '', title), el('p', '', prefix + detail))
  for (const [key, snapshot] of [
    ['Before', item.before],
    ['After', item.after],
  ]) {
    if (!snapshot) continue
    const list = el('div', 'proof', el('span', '', item.after ? key : 'Receipts'))
    const values = el('div', '')
    if (!snapshot.receipts.length) values.append('No receipt ID observed')
    for (const id of snapshot.receipts.slice(0, 5)) values.append(el('code', '', id))
    if (snapshot.receipts.length > 5)
      values.append('+' + (snapshot.receipts.length - 5) + ' more in private JSON')
    list.append(values)
    box.append(list)
  }
  if (now(item).attempts)
    box.append(
      el(
        'small',
        'observations',
        now(item).attempts + ' consumer observation' + (now(item).attempts === 1 ? '' : 's'),
      ),
    )
  const codes = new Set([...item.before.findings, ...(item.after?.findings ?? [])])
  if (codes.size) box.append(el('div', 'codes', [...codes].map((c) => c.replaceAll('_', ' ')).join(' · ')))
  if (
    focus &&
    (matchMedia('(max-width:850px)').matches || box.getBoundingClientRect().top >= innerHeight - 90)
  )
    box.focus()
}
$('follow').onclick = () => {
  $('laterFile').value = ''
  $('followError').textContent = ''
  $('later').showModal()
}
$('later').onclose = () => {
  operation++
  $('laterFile').value = ''
  $('compare').disabled = false
}
$('compare').onclick = async () => {
  const seq = ++operation
  $('compare').disabled = true
  try {
    const after = await bundle($('laterFile').files[0])
    if (seq !== operation) return
    const result = review(batch.before, batch.ids, after)
    post = result
    batch.after = after
    $('after').parentElement.hidden = false
    $('follow').hidden = true
    $('later').close()
    switchView(true)
    $('after').focus()
  } catch (e) {
    if (seq === operation) $('followError').textContent = e.message
  } finally {
    if (seq === operation) $('compare').disabled = false
  }
}
$('query').oninput = $('filter').onchange = () => {
  page = 0
  render()
}
$('before').onclick = () => switchView(false)
$('after').onclick = () => switchView(true)
$('open').onclick = () => $('importer').showModal()
$('command').onclick = () => {
  $('copy').textContent = 'Copy commands'
  $('terminal').showModal()
}
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('commands').textContent)
    $('copy').textContent = 'Copied'
  } catch {
    $('copy').textContent = 'Select commands to copy'
  }
}
$('report').onclick = () => {
  $('include').checked = false
  $('reports').showModal()
}
$('json').onclick = () => {
  save('afterspan-replay.json', JSON.stringify(replayReport(result, $('include').checked), null, 2) + '\n')
  $('reports').close()
}
$('md').onclick = () => {
  save('afterspan-replay.md', replayNotes(result))
  $('reports').close()
}
$('reset').onclick = () => {
  start(replayDemo(), true)
  $('open').focus()
}

async function read(file) {
  if (!file || file.size > limits.bytes) throw Error('Use files up to 8 MiB each.')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw Error('Could not read this file as UTF-8.')
  }
}
async function bundle(file) {
  const { rows, options } = decode(await read(file))
  if (!options) throw Error('Provide a JSON bundle with options and rows.')
  return { rows: normalize(rows), options }
}
$('listFile').onchange = async () => {
  const seq = ++operation
  $('ids').value = ''
  $('problem').textContent = ''
  $('run').disabled = true
  try {
    const text = await read($('listFile').files[0])
    if (seq === operation) $('ids').value = text
  } catch (e) {
    if (seq === operation) $('problem').textContent = e.message
  } finally {
    if (seq === operation) $('run').disabled = false
  }
}
$('importer').onclose = () => {
  operation++
  $('inputForm').reset()
  $('problem').textContent = ''
  $('run').disabled = false
}
$('inputForm').onsubmit = async (event) => {
  event.preventDefault()
  const seq = ++operation
  const ids = $('ids').value.split('\n', limits.rows + 2)
  if (ids.at(-1) === '') ids.pop()
  $('run').disabled = true
  try {
    const file = $('second').files[0]
    if (new TextEncoder().encode($('ids').value).length > limits.bytes)
      throw Error('Use an ID list up to 8 MiB.')
    const before = await bundle($('first').files[0])
    const after = file && (await bundle(file))
    if (seq !== operation) return
    start({ ids, before, after }, false)
    $('importer').close()
    if (after) switchView(true)
    $('story').scrollIntoView({ block: 'center' })
  } catch (e) {
    if (seq === operation) $('problem').textContent = e.message
  } finally {
    if (seq === operation) $('run').disabled = false
  }
}
start(replayDemo(), true)
