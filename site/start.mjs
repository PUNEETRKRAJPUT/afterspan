// Preserve the original lab and pipeline deep links.
const params = new URLSearchParams(location.search)
if (params.has('drill') || ['#studio', '#guide'].includes(location.hash))
  location.replace('lab.html' + location.search + location.hash)
else if (['orders', 'refunds'].includes(params.get('demo')))
  location.replace('pipeline.html' + location.search + location.hash)
else await import('./replay.mjs')
