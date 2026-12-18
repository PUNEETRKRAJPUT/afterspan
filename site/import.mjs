import { $, el } from './ui.mjs'
import { decode, normalize, columns, stages, limits, timeMs } from './core/evidence.mjs'
import { audit, policies } from './core/audit.mjs'
import { names } from './flow.mjs'
const choice = (value, text) => new Option(text, value)
export function setup(current, commit) {
  let editing = false,
    files = [],
    token = 0
  const error = (message) => {
    $('error').textContent = message
    if (message) $('error').scrollIntoView({ block: 'nearest' })
  }
  function pickPath({ stages: selected = policies[$('policy').value], complete = [] } = {}) {
    const policy = $('policy').value
    $('stages').replaceChildren(
      ...policies[policy].map((stage) => {
        const select = el('select', '')
        select.dataset.step = stage
        select.append(choice('partial', 'Partial'), choice('complete', 'Exhaustive'))
        if (policy === 'delivery' && !['source', 'sink'].includes(stage))
          select.append(choice('off', 'Off path'))
        select.value = complete.includes(stage) ? 'complete' : selected.includes(stage) ? 'partial' : 'off'
        return el('label', 'fieldrow', names[policy][stage], select)
      }),
    )
  }
  function setForm({ asOf = Date.now(), sloMs = 30000, policy = 'delivery', ...path } = {}) {
    if (!Object.hasOwn(policies, policy) || typeof policy !== 'string') throw Error('Invalid policy.')
    $('policy').value = policy
    $('asof').value = new Date(timeMs(asOf)).toISOString().slice(0, -1)
    $('slo').value = sloMs
    pickPath(path)
  }
  function show(edit) {
    token++
    editing = edit
    files = []
    $('editorTitle').textContent = edit ? 'Review scope' : 'Import evidence'
    $('upload').hidden = edit
    $('policy').disabled = edit
    $('files').value = ''
    $('sources').replaceChildren()
    $('analyze').disabled = false
    error('')
    setForm(edit ? current().options : {})
    $('editor').showModal()
    $('editor').scrollTop = 0
  }
  $('settings').onclick = () => show(true)
  $('import').onclick = () => show(false)
  $('policy').onchange = () => pickPath()
  function fields(file, record, index) {
    const details = el('details', '', el('summary', '', file.name + ' · ' + record.rows.length + ' rows'))
    record.stage = el('select', '', choice('', 'From data'), ...stages.map((s) => choice(s, s)))
    details.append(
      el('label', 'fieldrow', 'Stage', record.stage),
      el('p', '', 'Optional field mapping. Enter a column or dotted path. A dash skips an optional field.'),
    )
    record.fields = {}
    for (const name of columns) {
      const input = el('input', '')
      input.placeholder = 'Auto'
      input.maxLength = 256
      input.autocomplete = 'off'
      input.id = 'field-' + index + '-' + name
      record.fields[name] = input
      details.append(el('label', 'fieldrow', name, input))
    }
    return details
  }
  async function read(list) {
    const sequence = ++token
    files = []
    setForm()
    $('sources').replaceChildren()
    error('')
    $('analyze').disabled = true
    try {
      if (!list.length || list.length > limits.files || list.reduce((sum, f) => sum + f.size, 0) > limits.bytes)
        throw Error('Choose 1 to 16 files, up to 8 MiB combined.')
      const entries = []
      for (const [i, file] of list.entries()) {
        const bytes = await file.arrayBuffer()
        if (sequence !== token) return
        let text
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        } catch {
          throw Error('Use UTF-8 text files.')
        }
        const record = decode(text)
        if (record.options && list.length !== 1) throw Error('Open a bundle by itself.')
        entries.push(record)
        if (record.options) {
          if (sequence !== token) return
          const { options } = audit(normalize(record.rows), record.options)
          setForm(options)
        }
        $('sources').append(fields(file, record, i))
      }
      files = entries
    } catch (e) {
      $('sources').replaceChildren()
      error(e.message)
    } finally {
      if (sequence === token) $('analyze').disabled = false
    }
  }
  $('files').onchange = (e) => read([...e.target.files])
  $('drop').ondragover = (e) => e.preventDefault()
  $('drop').ondrop = (e) => {
    e.preventDefault()
    $('files').value = ''
    read([...e.dataTransfer.files])
  }
  $('editor').onclose = () => {
    token++
    files = []
    $('files').value = ''
    $('sources').replaceChildren()
  }
  $('analyze').onclick = () => {
    try {
      if (!editing && !files.length) throw Error('Select a snapshot bundle or add export files.')
      const rows = editing
        ? current().rows
        : files.flatMap((file, i) => {
            try {
              const fields = Object.fromEntries(
                Object.entries(file.fields)
                  .filter(([, v]) => v.value)
                  .map(([k, input]) => [k, input.value === '-' ? '' : input.value]),
              )
              return normalize(file.rows, { stage: file.stage.value, fields })
            } catch (e) {
              $('sources').children[i].open = true
              throw Error('File ' + (i + 1) + '. ' + e.message)
            }
          })
      const options = {
        policy: $('policy').value,
        asOf: timeMs($('asof').valueAsNumber),
        sloMs: $('slo').valueAsNumber,
        stages: [],
        complete: [],
      }
      for (const select of $('stages').querySelectorAll('select')) {
        if (select.value !== 'off') options.stages.push(select.dataset.step)
        if (select.value === 'complete') options.complete.push(select.dataset.step)
      }
      commit({ rows, options }, editing)
      $('editor').close()
    } catch (e) {
      error(e.message)
    }
  }
}
