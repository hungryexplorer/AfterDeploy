# AfterDeploy

**Will someone lose their work if you ship while their tab is open?**

AfterDeploy serves two production builds on one local origin. Start on A, switch to B without touching the tab, then finish the task in Playwright. The same journey runs against each build on its own.

[中文指南](docs/zh-CN.md) · [Real app experiments](examples/README.md) · [How verdicts work](docs/method.md) · [Sample report](docs/preview.png)

![Two real browser sessions. Both servers return HTTP 200. One tab loses a draft on reload, the other opens Preview with the text intact.](docs/demo.gif)

Both servers above returned **HTTP 200** for the old preview module. One served HTML. The other served the JavaScript the tab needed. The demo editor reloads on import failure, taking the unsaved letter with it.

## Reproduce it locally

Use Node.js 22.12+ or 24 LTS. The package is private to npm. Run it from a checkout.

```sh
git clone https://github.com/hungryexplorer/AfterDeploy.git
cd AfterDeploy
npm ci
npx playwright install chromium
npm run demo
```

Open the printed HTML link. Each run gets its own folder under `afterdeploy-report/` with a JSON report and screenshots. On a machine with Chrome or Edge installed you can skip the browser download.

| Simulated delivery policy | A → A | B → B | A → B, same tab |
| --- | --- | --- | --- |
| `html` · missing JS gets the new HTML shell | Pass | Pass | **Draft lost, no preview** |
| `404` · remove old files | Pass | Pass | **Draft lost, no preview** |
| `retain` · keep old assets behind the new build | Pass | Pass | Draft kept, preview opened |

`npm run demo` succeeds when it reproduces this entire matrix. The `test` CLI below returns a nonzero exit code for a regression.

## Test your app

Point to two **static build directories**, each with `index.html` at its root. Keep them immutable during the run. Choose a lazy route or interaction the user has yet to visit. Put this in `journey.mjs` and adapt the selectors.

```js
export default async function ({ page, deploy, check }) {
  await page.goto('/editor')
  await page.fill('#draft', 'Ship it on Friday')
  await deploy.switchToNextVersion()
  await page.click('#preview')

  await check('Preview opened on first click', async () => {
    await page.locator('#result').waitFor({ state: 'visible' })
    return await page.textContent('#result') === 'Ship it on Friday'
  })
  await check('Draft survived', async () =>
    await page.inputValue('#draft') === 'Ship it on Friday')
}
```

```sh
node bin/afterdeploy.mjs test --from ./dist-A --to ./dist-B --flow ./journey.mjs --mode html
```

- Await one switch. Await each named check in order. Return a boolean from each callback. A thrown assertion counts as a failed check.
- Wait for the user-visible result inside a check. Verify saved state and the requested action separately. The [restore-only example](demo/recover.mjs) keeps the text but misses the first click.
- Use `--mode all` to compare all three delivery policies. Gate CI on the policy you actually run. Swap `--from` and `--to` to rehearse a rollback.
- Use `--out <new-folder>` for a fixed report path, `--timeout 30000` for the per-tab journey budget, and `--channel chromium|chrome|msedge` to select a browser.

| CLI exit | Verdict | Meaning |
| --- | --- | --- |
| 0 | PASS | Both controls and the open tab passed with evidence of an old-only JS or CSS request. |
| 1 | FAIL | The controls passed and a check failed across the release. |
| 2 | UNVERIFIED or error | Coverage was missing, a control was broken, the journey was inconclusive, or setup failed. |

A warm route that requests no old-only asset cannot earn a green build. [See evidence rules and limits](docs/method.md).

## Tried on two public applications

We ran pinned builds **locally**, varying the asset policy. IT Tools could still load its homepage, but the JSON-to-YAML converter became unreachable. Mermaid Live Editor kept the edited source while displaying the old diagram. Both tasks succeeded when the previous assets were retained. [Reproduce both experiments](examples/README.md).

## Scope

For trusted, root-hosted static apps with code splitting. Playwright blocks service workers and routes requests to the local origin, which disables the HTTP cache. This isolates a cold lazy load. CDN behavior, backend compatibility, live sites, and service-worker updates are outside the model. Use synthetic data because screenshots and error messages can contain app content.

Run `npm test` to exercise the host, browser journeys and verdicts. Contributions with a minimal failing journey or a reproducible false pass are especially useful.

[MIT](LICENSE) · [Contributing](CONTRIBUTING.md)
