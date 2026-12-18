// A stack of sampled waves with a narrow travelling impulse and a smaller echo.
const canvas = document.querySelector('#wave')
const ctx = canvas.getContext('2d')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let frame,
  start,
  focus = 0.52
function draw(progress = 1) {
  ctx.clearRect(0, 0, 1120, 720)
  ctx.fillStyle = '#34443a'
  for (let x = 36; x <= 1084; x += 26) for (let y = 36; y < 700; y += 26) ctx.fillRect(x, y, 2, 2)
  for (let line = 0; line < 50; line++) {
    const t = line / 50
    const local = focus + 0.08 * Math.sin(t * 4.5)
    ctx.beginPath()
    for (let i = 0; i <= 440; i++) {
      const u = i / 440,
        x = 62 + u * 900 + (1 - t) * 110
      const peak = Math.exp(-((u - local) ** 2) / 0.006) * (0.82 + 0.18 * Math.cos(t * 9))
      const echo = 0.34 * Math.exp(-((u - local - 0.23) ** 2) / 0.003)
      const ring = 0.065 * Math.sin(u * 26 + t * 7) + 0.08 * Math.cos(u * 17 - t * 4)
      const y = 390 + t * 233 - u * 94 - (peak + echo + ring) * progress * 276
      ctx.lineTo(x, y)
    }
    ctx.strokeStyle = `hsla(${150 - 70 * t},100%,${60 + t * 15}%,${0.36 + 0.52 * t})`
    ctx.lineWidth = 1.65
    ctx.stroke()
  }
  const x = 62 + focus * 900 + 112
  ctx.beginPath()
  ctx.setLineDash([7, 7])
  ctx.moveTo(x, 54)
  ctx.lineTo(x, 648)
  ctx.strokeStyle = '#e7ffe995'
  ctx.stroke()
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.arc(x, 133, 8, 0, 7)
  ctx.fillStyle = '#ddffa1'
  ctx.fill()
}
function reveal(now) {
  start ??= now
  const t = Math.min(1, (now - start) / 850)
  draw(1 - (1 - t) ** 4)
  if (t < 1) frame = requestAnimationFrame(reveal)
}
if (reduced.matches) draw()
else frame = requestAnimationFrame(reveal)
canvas.addEventListener('pointermove', (e) => {
  if (reduced.matches || e.pointerType !== 'mouse') return
  cancelAnimationFrame(frame)
  focus = 0.32 + (0.36 * e.offsetX) / canvas.clientWidth
  frame = requestAnimationFrame(() => draw())
})
