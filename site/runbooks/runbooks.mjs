import { $, el, save } from '../ui.mjs'
import { buildLibrary, caution, markdown, search } from './library.mjs'

const library = buildLibrary()
const article = document.querySelector('article')
const query = $('query')

function evidence(target, row) {
  $(target).replaceChildren(
    el('span', '', row.elapsed + '  ·  ' + row.service + '  ·  ' + row.trace),
    el('code', '', row.message),
  )
}

function display(item) {
  article.hidden = !item
  document.title = (item ? item.signal : 'Incident runbooks') + ' · Afterspan'
  if (!item) return
  $('context').textContent = [item.number, item.topic, 'Simulated incident'].join('  /  ')
  for (const field of ['summary', 'check', 'verify', 'explanation']) $(field).textContent = item[field]
  $('problem').textContent = item.signal
  document.querySelector('details').open = false
  evidence('first', item.first)
  evidence('marker', item.marker)
  $('practice').href = item.practice
  $('examples').href = item.examples
  $('download').onclick = () => save('afterspan-' + item.id + '.md', markdown(item, location.href))
  for (const link of $('results').children) {
    if (link.dataset.id === item.id) link.setAttribute('aria-current', 'true')
    else link.removeAttribute('aria-current')
  }
}

function render(id) {
  const matches = search(library, query.value)
  const selected = matches.find((item) => item.id === id)
  $('count').textContent = query.value.trim()
    ? matches.length + ' of ' + library.length + ' results'
    : library.length + ' published'
  $('latest').hidden = !library.length || (library.length === 1 && !query.value)
  $('reset').hidden = !query.value
  $('notice').textContent = !library.length
    ? 'No runbooks have been published yet.'
    : !matches.length
      ? 'No matching runbooks. Try a service name or error code.'
      : id && !selected
        ? 'This runbook is unavailable. Showing the latest published case.'
        : ''
  $('results').replaceChildren(
    ...matches.map((item) => {
      const link = el('a', '', el('span', '', item.number + '  /  ' + item.topic), item.signal)
      link.href = item.href
      link.dataset.id = item.id
      link.onclick = (event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        if (location.search !== item.href) history.pushState(null, '', item.href)
        $('notice').textContent = ''
        display(item)
        $('problem').focus({ preventScroll: true })
        article.scrollIntoView({ block: 'nearest' })
      }
      return link
    }),
  )
  $('results').scrollTop = 0
  display(selected || matches[0])
  if (selected) $('results').querySelector('[aria-current]').scrollIntoView({ block: 'nearest' })
}

function load() {
  query.value = ''
  render(new URLSearchParams(location.search).get('drill'))
}

query.oninput = () => {
  if (location.search) history.replaceState(null, '', './')
  render()
}
$('reset').onclick = () => {
  query.value = ''
  query.oninput()
  query.focus()
}
$('caution').textContent = caution
window.addEventListener('popstate', load)
load()
