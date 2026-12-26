const names = { html: 'HTML fallback', '404': 'Hard 404', retain: 'Keep old assets' }

// Only journey-authored check names go in the Markdown. In particular, keep
// page errors, stack traces, absolute paths, request URLs and screenshots local.
function label(value) {
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replaceAll('\\', '＼').replaceAll('|', '｜').replaceAll('`', 'ˋ').trim()
  return '`' + (cleaned || 'Unnamed check') + '`'
}

function control(tab) {
  if (tab.problem || !tab.checks.length) return 'Incomplete'
  return tab.checks.every(c => c.ok) ? 'Pass' : 'Fail'
}

function responseSummary(tab) {
  const responses = new Map()
  for (const req of tab.previousOnly) {
    const kind = { 'text/html': 'HTML', 'text/javascript': 'JS', 'text/css': 'CSS' }[req.mime]
    const key = String(req.status) + (kind ? ' ' + kind : '')
    responses.set(key, (responses.get(key) ?? 0) + 1)
  }
  return [...responses].map(([kind, n]) => n + ' × ' + kind).join(', ') || 'None'
}

export function renderSummary({ cases, status }) {
  const lines = [
    '### AfterDeploy · ' + status, '',
    '| Delivery | A → A | B → B | A → B verdict | Old-only responses |',
    '| --- | --- | --- | --- | --- |',
  ]
  for (const c of cases) {
    lines.push(`| ${names[c.mode]} | ${control(c.before)} | ${control(c.after)} | **${c.status}** | ${responseSummary(c.transition)} |`)
  }
  const checks = new Set(cases.flatMap(c => c.transition.checks.map(k => k.name)))
  if (checks.size) {
    lines.push('', '| Open-tab check | ' + cases.map(c => names[c.mode]).join(' | ') + ' |',
      '| --- |' + ' --- |'.repeat(cases.length))
    for (const name of checks) {
      const cells = cases.map(c => {
        const result = c.transition.checks.find(k => k.name === name)
        return !result ? '—' : result.ok ? 'Pass' : '**Fail**'
      })
      lines.push('| ' + label(name) + ' | ' + cells.join(' | ') + ' |')
    }
  }
  lines.push('', 'A → A and B → B are controls. A → B keeps the original tab open during the switch.')
  if (cases.some(c => c.status === 'UNVERIFIED')) {
    lines.push('', 'UNVERIFIED means the checks could not establish a result. See the local report for details.')
  }
  return lines.join('\n') + '\n'
}
