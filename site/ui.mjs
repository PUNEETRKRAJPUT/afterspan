export const $ = (id) => document.getElementById(id)
export function el(tag, cls, ...nodes) {
  const element = document.createElement(tag)
  if (cls) element.className = cls
  element.append(...nodes)
  return element
}
export function button(cls, action, ...nodes) {
  const b = el('button', cls, ...nodes)
  b.type = 'button'
  b.onclick = action
  return b
}
export function save(name, text) {
  const link = el('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}
export function svg(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  return node
}
const paths = {
  upload: 'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  down: 'm6 9 6 6 6-6',
  settings:
    'M3 6h3m4 0h11M3 18h7m4 0h7M3 12h11m4 0h3M6 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M10 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  pause: 'M9 5v14M15 5v14',
  play: 'M7 4l12 8-12 8Z',
  search: 'M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0m-2 5 6 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  source: 'M4 6c0-4.5 16-4.5 16 0s-16 4.5-16 0v12c0 4.5 16 4.5 16 0V6M4 12c0 4.5 16 4.5 16 0',
  outbox: 'M3 13l3-6h3m6 0h3l3 6v7H3zM3 13h5l2 3h4l2-3h5M12 11V2m-3 3 3-3 3 3',
  cdc: 'M2 12h5l3-9 4 18 3-9h5',
  kafka:
    'M10 5a2.5 2.5 0 1 1 .01 0M10 21a2.5 2.5 0 1 1 .01 0M20 8a2 2 0 1 1 .01 0M20 20a2 2 0 1 1 .01 0M10 15a3 3 0 1 1 .01 0M10 5v4m0 6v1m3-6 5-3m-5 7 5 3',
  consumer: 'M4 4h16v7H4zM4 14h16v7H4zM7 7.5h1m-1 10h1',
  sink: 'M3 9l9-5 9 5v12H3zM7 21V11h10v10M7 14h10M7 17h10',
  shield: 'M12 2l9 4v5q0 6-9 11-9-5-9-11V6zM8 11l3 3 5-5',
  layers: 'M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5',
}
export function icon(name) {
  const size = name === 'down' ? 24 : 17
  const root = svg('svg', {
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': name === 'pause' ? 3 : 1.65,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })
  root.append(svg('path', { d: paths[name] }))
  return root
}
document.querySelectorAll('[data-icon]').forEach((span) => span.append(icon(span.dataset.icon)))
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()))
