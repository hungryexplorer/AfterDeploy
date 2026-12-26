# What plain Playwright can already do

Run `npm run compare` after the demo setup. The command builds one pair of Vite bundles and checks the following predictions in the same browser family. Each implementation runs two same-build controls and one transition per row, in fresh contexts.

| Experiment | First preview opens | Draft present | AfterDeploy verdict |
| --- | --- | --- | --- |
| Missing JS returns HTML with status 200 | No | No | FAIL |
| Missing JS returns 404 | No | No | FAIL |
| Reload restores text, no automatic retry | No | Yes | FAIL |
| Keep old assets | Yes | Yes | PASS |
| Give both inputs the very same build | Yes | Yes | UNVERIFIED |

The [standalone recipe](../demo/manual.mjs) uses Playwright routing and a map of the two builds. It switches the map between typing and clicking. It has its own two assertions and runs without the AfterDeploy server, flow or classifier.

The [comparison runner](../demo/compare.mjs) requires exact agreement on the two observations across all 15 pairs of tabs. It also checks the expected results separately so simultaneous regressions in the two implementations can fail the comparison. The console shows elapsed time including browser launch, excluding the shared build. The runner always uses AfterDeploy first. Treat those times as local diagnostics, not a speed benchmark.

## When to use which

A short route handler can reproduce a known failure in a single app. If you already have a reliable handler and working diagnostics, keep them. The two assertions in the final row will still pass.

AfterDeploy adds a separate question. Did the browser actually request a file that disappeared in the new build? It checks the request destination and the two filesystems, fails closed on missing evidence, and produces comparable reports for code review. You still need to write a good journey. Testing only draft persistence misses the broken preview in row three.

These are intentionally constructed scenarios. Agreement here cannot establish a false-positive rate for other applications.
