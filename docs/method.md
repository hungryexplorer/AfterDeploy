# What the verdict measures

Each delivery policy gets three fresh browser contexts and three local servers. Inside a run, the URL, tab, cookies and storage remain in place when `deploy.switchToNextVersion()` changes the host's active build. The application can choose to reload. The runner never reloads it for you.

| Run | Initially served | Served after the switch | Question |
| --- | --- | --- | --- |
| A → A | A | A | Does the task already fail in the old build? |
| B → B | B | B | Would a fresh tab on the new release fail? |
| A → B | A | B | What happens to a tab left open? |

`html` returns B's entry document for missing files. `404` returns an empty 404 for a missing file with an extension. `retain` gives B priority, then looks up missing non-HTML assets in A. Extensionless client routes fall back to the active shell. A request received before the switch stays with the original build.

By default the entry document is `index.html`. Set `--entry plan.html` or `run({ from, to, flow, entry: 'plan.html' })` to use that root filename in both directories. It supplies `/`, extensionless route fallbacks and missing-file responses in `html` mode. Explicit files and nested `index.html` pages still win. The host does not interpret provider-specific rewrite rules.

If Chromium reports that it cannot capture a frame, AfterDeploy retries only that screenshot once within the original five-second budget. Retried frames are listed in `captureRetries` in the tab's JSON. Actions and checks are never repeated for a screenshot. A capture that still fails makes the result inconclusive.

## A verdict needs evidence

1. Run the same trusted ESM function three times. Use one awaited switch and the same ordered list of unique, boolean checks. Keep the function independent of module-level state.
2. A setup or journey error, a missing check, or a failing control makes the result `UNVERIFIED`. Catch expected failure conditions inside a named check. A thrown callback counts as a failed check and its first error line goes in the report.
3. Require a post-switch GET for a script, worker or stylesheet present only in A. The host uses the browser's fetch destination and the actual files. Plain `fetch()` probes, query string changes and shared files do not qualify.
4. If an observed old asset is still in flight at the final check, another old-only request arrives later, or a new main document responds after the final check, mark the run `UNVERIFIED`. A script or stylesheet served as `text/html` with `nosniff` is already unusable at the response headers. Chromium can omit subsequent completion events for rejected module workers. Wait on application state inside the checks. The runner cannot predict a delayed failure after observation ends.
5. A failed check in a valid A → B run gives `FAIL`. With all checks passing, a new uncaught page error in the transition blocks `PASS`. A recovered network error alone is allowed.
6. Across policies, a confirmed failure takes precedence over an unverified result. Inspect each policy in `report.json`.

A failure establishes an observed difference associated with the switch. Background loads, flaky checks and app timing can also affect the result. Repeating a failure with `retain` as a counterfactual helps investigate the cause. The tool cannot establish whether the app executed an arbitrary requested module.

## Use in CI

Build the old and candidate revisions separately. Supply the two directories as artifacts to a job running this checkout. Run `npm ci` and `npx playwright install --with-deps chromium` in Linux CI, then run the CLI with the policy matching your host. For example, if the service returns a 404 for missing scripts, use the following command.

```sh
node bin/afterdeploy.mjs test --from ../old/dist --to ../new/dist --mode 404 --flow ../app/checkout.mjs --out ./release-check
```

`--out` must be a new directory. Preserve the whole directory as a private CI artifact on failure. The HTML report uses relative PNG links. A setup error can exit before a report is written. Read the current exit code before relying on files from a previous job.

`summary.md` is a compact Markdown table for code review. It includes the user-defined check names, policy verdicts and counts by response type. It omits page errors, screenshots and request paths. Use generic check names and review the text before sharing it. The CLI writes local files and never posts to a pull request.

In a GitHub Actions step with `shell: bash`, the snippet below shows the outcome in the job summary and propagates the CLI exit code, including a failed test. Pick a fresh output directory each time.

```sh
code=0
out="$RUNNER_TEMP/afterdeploy-$GITHUB_RUN_ATTEMPT"
node bin/afterdeploy.mjs test --from ../old/dist --to ../new/dist --flow ../app/checkout.mjs --out "$out" || code=$?
if [ -f "$out/summary.md" ]; then
  cat "$out/summary.md" >> "$GITHUB_STEP_SUMMARY"
fi
exit "$code"
```

For programmatic use, import `run` from `./src/run.mjs`. Pass `{ from, to, flow, mode, out }` with a function in `flow`. It returns `{ dir, report }`, including `report.exitCode` and one `report.cases` entry per policy. Output schema 1 includes `before`, `after` and `transition` with check outcomes, request logs, screenshots and page errors. `documentLoads` counts main document responses after the switch, including navigations.

## Boundaries

- Chromium family, one primary page, root-hosted static files. New pages, SSR, API changes, auth services and CDNs require separate testing.
- [Playwright routing](https://playwright.dev/docs/api/class-browsercontext#browser-context-route) disables the browser HTTP cache. Already imported modules can still be in memory. Service workers and WebSockets are blocked, as are normal off-origin HTTP requests.
- Use trusted builds and journeys. A journey runs as Node.js code with access to the machine. Request routing is a test fixture, not a security boundary. The timeout bounds the journey wait. It cannot terminate arbitrary user code or timers.
- The server binds to loopback. Request paths exclude query strings. Screenshots, paths, labels and page errors may include personal data. Review before sharing.
- Content overwritten at a stable URL is outside the old-only check. The model prioritizes lazy chunks with distinct filenames, a deployment scenario described in [Vite's load error handling guide](https://vite.dev/guide/build.html#load-error-handling).
