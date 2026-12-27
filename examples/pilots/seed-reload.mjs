// Experimental control only. Never inject this policy into a real app.
import { resolve } from 'node:path'
import { run } from '../../src/run.mjs'
import { printReport } from '../../src/print.mjs'
import admin from './seed-admin.mjs'
import spa from './seed-spa.mjs'

for (const [app, journey] of Object.entries({ spa, admin })) {
  const dist = build => resolve('.local/pilots/seed', build, 'apps', app, 'dist')
  const result = await run({
    title: 'Seed ' + app + ' · experimental one-shot reload',
    from: dist('A'), to: dist('B'), mode: '404',
    async flow(context) {
      await context.page.addInitScript(() => {
        addEventListener('vite:preloadError', () => {
          if (sessionStorage.getItem('test-reload')) return
          sessionStorage.setItem('test-reload', '1')
          location.reload()
        })
      })
      await journey(context)
    },
  })
  printReport(result)
  const { status, transition: tab } = result.report.cases[0]
  const flags = tab.checks.map(c => Number(c.ok)).join('')
  if (status !== 'FAIL' || tab.documentLoads !== 1 || flags !== '100' ||
      tab.checks.some(c => c.error) || !tab.previousOnly.some(r => r.status === 404 && /\/de-/.test(r.path))) {
    console.error('The expected one-reload input loss was not reproduced for ' + app)
    process.exitCode = 1
  } else {
    console.log(app + ' · German UI appeared after one reload. The input did not survive.')
  }
}
