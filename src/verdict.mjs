export const modes = ['html', '404', 'retain']

export function verdict({ before, after, transition }) {
  for (const run of [before, after, transition]) {
    if (run.problem) return { status: 'UNVERIFIED', reason: run.id + ' · ' + run.problem }
  }
  for (const control of [before, after]) {
    if (!control.checks.every(c => c.ok)) {
      return { status: 'UNVERIFIED', reason: control.id + ' failed without a release. Fix the control first.' }
    }
  }
  const labels = run => JSON.stringify(run.checks.map(c => c.name))
  if (labels(before) !== labels(after) || labels(before) !== labels(transition)) {
    return { status: 'UNVERIFIED', reason: 'Check names or order changed between runs.' }
  }
  if (!transition.previousOnly.length) {
    return { status: 'UNVERIFIED', reason: 'No request for JS or CSS unique to the old build. Try a different lazy route.' }
  }
  for (const run of [before, after, transition]) {
    const last = run.lastCheck
    if (!last || last.previousOnly !== run.previousOnly.length ||
        last.documentLoads !== run.documentLoads || last.stillLoading) {
      return { status: 'UNVERIFIED', reason: run.id + ' · Wait for the final action to settle before finishing checks.' }
    }
  }
  const failed = transition.checks.filter(c => !c.ok)
  if (failed.length) {
    return { status: 'FAIL', reason: 'Both controls passed. ' + failed.length + ' of ' +
      transition.checks.length + ' checks failed in the open tab.' }
  }
  if (transition.errors.some(err => !before.errors.includes(err) && !after.errors.includes(err))) {
    return { status: 'UNVERIFIED', reason: 'The open tab raised a new uncaught exception. Inspect the evidence.' }
  }
  return { status: 'PASS', reason: 'All checks passed in the open tab and both controls.' }
}

export function summarize(cases) {
  if (cases.some(c => c.status === 'FAIL')) return { status: 'FAIL', exitCode: 1 }
  if (cases.some(c => c.status === 'UNVERIFIED')) return { status: 'UNVERIFIED', exitCode: 2 }
  return { status: 'PASS', exitCode: 0 }
}
