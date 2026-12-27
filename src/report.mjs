import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('./report.css', import.meta.url), 'utf8')
const policy = { html: 'HTML fallback', '404': 'Hard 404', retain: 'Keep old assets' }
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = value => String(value).replace(/[&<>"']/g, ch => entities[ch])
const badge = status => `<b class="tag ${status}">${status}</b>`

function screenshot(run, label, where) {
  const src = run.images[where]
  return `<figure><figcaption>${label}</figcaption>
    ${src ? `<a href="${esc(src)}"><img alt="${label}" src="${esc(src)}"></a>` : 'Unavailable'}</figure>`
}

function outcome(run, name) {
  const check = run.checks.find(c => c.name === name)
  return !check ? '—' : badge(check.ok ? 'PASS' : 'FAIL')
}

function detail(run, label) {
  const issues = [
    run.problem, ...run.errors, ...run.checks.map(check => check.error),
  ].filter(Boolean)
  return `<details><summary>${label} · ${run.requests.length} requests · ${run.externalBlocked} blocked</summary>
    ${issues.map(error => `<p class="issue">${esc(error)}</p>`).join('')}
    <div class="pair">${screenshot(run, 'Before switch', 'before')}${screenshot(run, 'Final state', 'after')}</div>
    <div class="scroll"><table><thead><tr><th>Path</th><th>Phase</th><th>Source</th><th>HTTP</th><th>Type</th></tr></thead>
    <tbody>${run.requests.map(req => `<tr><td><code>${esc(req.path)}</code></td>
    <td>${req.phase}</td><td>${req.source}</td><td>${req.status}</td><td>${esc(req.mime)}</td></tr>`).join('')}
    </tbody></table></div></details>`
}

function panel({ mode, before, after, transition: tab, status, reason }) {
  const checks = new Set([before, after, tab].flatMap(run => run.checks.map(c => c.name)))
  const stale = tab.previousOnly
  const first = stale[0]
  return `<section id="panel-${mode}">
    <div class="headline">${badge(status)}<strong>${esc(reason)}</strong></div>
    <div class="pair">
      ${screenshot(tab, 'A  /  Before deployment', 'before')}
      ${screenshot(tab, 'A → B  /  Same tab after the action', 'after')}
    </div>
    <div class="network" data-status="${status}">
      <span class="signal"></span>
      ${first ? `<code>${esc(first.path)}</code><b>${first.status} · ${esc(first.mime)}</b>` : 'No old-only JS or CSS observed'}
      ${stale.length > 1 ? `<small>+${stale.length - 1} more</small>` : ''}
      <small>${tab.documentLoads} new document${tab.documentLoads === 1 ? '' : 's'}</small>
    </div>
    <div class="scroll"><table>
      <thead><tr><th>Business check</th><th>A → A</th><th>B → B</th><th>A → B</th></tr></thead>
      <tbody>${[...checks].map(name => `<tr><th>${esc(name)}</th><td>${outcome(before,name)}</td>
        <td>${outcome(after,name)}</td><td>${outcome(tab,name)}</td></tr>`).join('')}</tbody>
    </table></div>
    <h2>Evidence</h2>
    ${detail(tab, 'A → B · Open tab')}
    ${detail(before, 'A → A · Original build')}
    ${detail(after, 'B → B · Next build')}
  </section>`
}

export function renderReport({ title, browser, cases, entry = 'index.html' }) {
  const rules = cases.map(c => `#mode-${c.mode}:checked ~ #panel-${c.mode} { display:block }`).join('\n')
  return `<!doctype html>
  <html lang="en"><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' file:; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(title)} · AfterDeploy</title><style>${css}\n${rules}</style></head>
  <body><main><header><div><svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="#223537"/>
    <path d="M6 22 14 8h4l-8 14z" fill="#adf19d"/><path d="M15 22 21 12l5 10z" fill="white"/></svg>
    AfterDeploy</div><div class="links"><a href="summary.md">PR summary ↗</a><a href="report.json">JSON ↗</a></div></header>
    <h1>${esc(title)}</h1>
    ${cases.map((c, i) => `<input type="radio" name="mode" id="mode-${c.mode}" ${i === 0 ? 'checked' : ''}>
      <label for="mode-${c.mode}">${policy[c.mode]} ${badge(c.status)}</label>`).join('')}
    ${cases.map(panel).join('')}
    <footer>${esc(browser)} · ${esc(entry)} · Isolated tabs · Service workers blocked · HTTP cache disabled</footer>
  </main></body></html>`
}
