import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export function printReport({ report, dir }) {
  console.log('\nAfterDeploy  /  ' + report.title + '  /  ' + report.browser)
  for (const item of report.cases) {
    console.log('  ' + item.mode.padEnd(8) + item.status.padEnd(13) + item.reason)
    for (const c of item.transition.checks.filter(c => !c.ok)) {
      console.log('           × ' + c.name + (c.error ? ' · ' + c.error : ''))
    }
    for (const req of item.transition.previousOnly.slice(0, 3)) {
      console.log('           ' + req.status + ' ' + req.mime + '  ' + req.path)
    }
  }
  console.log('  ' + pathToFileURL(join(dir, 'index.html')).href)
  console.log('  PR summary · ' + pathToFileURL(join(dir, 'summary.md')).href + '\n')
}
