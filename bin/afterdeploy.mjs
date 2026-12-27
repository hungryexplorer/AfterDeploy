#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { run } from '../src/run.mjs'
import { printReport } from '../src/print.mjs'

const usage = 'afterdeploy test --from <build A> --to <build B> --flow <journey.mjs>\n' +
  '  [--mode html|404|retain|all] [--out <folder>] [--timeout <ms>]\n' +
  '  [--entry index.html] [--channel chromium|chrome|msedge]\n\n' +
  'Defaults: html, afterdeploy-report, 30000 ms per tab, first available browser.\n' +
  'Exit: 0 passed, 1 regression, 2 unverified or invalid configuration.'

try {
  const options = Object.fromEntries(
    ['from', 'to', 'flow', 'mode', 'out', 'timeout', 'channel', 'entry'].map(key => [key, { type: 'string' }]),
  )
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: { ...options, help: { type: 'boolean', short: 'h' } },
  })
  if (values.help) {
    console.log(usage)
  } else {
    if (positionals.length !== 1 || positionals[0] !== 'test' ||
        !values.from || !values.to || !values.flow) throw new Error(usage)
    const { default: flow } = await import(pathToFileURL(resolve(values.flow)).href)
    const result = await run({
      ...values, title: basename(values.flow), flow,
      timeout: values.timeout === undefined ? undefined : Number(values.timeout),
    })
    printReport(result)
    process.exitCode = result.report.exitCode
  }
} catch (error) {
  console.error('AfterDeploy · ' + error.message)
  process.exitCode = 2
}
