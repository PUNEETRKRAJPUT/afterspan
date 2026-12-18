export default {
  id: 'odd-penny',
  title: 'One cent holds up an invoice',
  topic: 'App logic',
  summary: 'A bill with three identical items fails reconciliation. Single-item bills still pass.',
  events: [
    [0, 'cart', 'info', 'Three items at 3333 cents each, tax rate 5 percent', 'bill-a'],
    [0.3, 'cart', 'info', 'Rounded line taxes in cents [167,167,167]', 'bill-a'],
    [0.5, 'billing', 'info', 'Tax calculated on subtotal of 9999 cents', 'bill-a'],
    [0.6, 'audit', 'warn', 'invoice line_tax_cents=501 invoice_tax_cents=500', 'bill-a'],
    [0.7, 'billing', 'error', 'Invoice held before posting', 'bill-a'],
    [12, 'audit', 'info', 'Billing contract rounds tax once per invoice', 'bill-b'],
    [48, 'cart', 'deploy', 'Calculate tax on subtotal, distribute remainder by line order', 'bill-c'],
    [49, 'audit', 'info', 'invoice line_tax_cents=500 invoice_tax_cents=500', 'bill-d'],
    [49.3, 'billing', 'recovery', 'Reconciled three lines, posted total 10499 cents', 'bill-d']
  ],
  pause: 5,
  question: 'Which comparison explains the discrepancy on repeated items?',
  choices: ['Round each line versus rounding the subtotal once', 'Compare the catalog currency symbols', 'Measure the delay before the invoice is posted'],
  answer: 0,
  explanation: 'Each line contributes 166.65 cents of tax before rounding. Three rounded lines add up to 501 cents, while rounding 499.95 cents once gives 500. Confirm the agreed rounding rule before allocating the remainder.',
  signal: 'The sum of line taxes differs from invoice tax in cents',
  check: 'Recompute both amounts from the same invoice lines using the configured rounding stage and precision.',
  detect(rows) {
    return rows.find(({ message }) => {
      const lines = /\bline_tax_cents=(-?\d+)(?=[\s,]|$)/i.exec(message)?.[1]
      const total = /\binvoice_tax_cents=(-?\d+)(?=[\s,]|$)/i.exec(message)?.[1]
      return lines != null && total != null && Number(lines) !== Number(total)
    })
  }
}
