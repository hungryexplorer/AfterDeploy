# AfterDeploy

**Will someone lose their work if you ship while their tab is open?**

AfterDeploy serves two production builds on one local origin. Start on A, switch to B without touching the tab, then finish the task in Playwright. The same journey runs against each build on its own.

[中文指南](docs/zh-CN.md) · [Real apps](examples/README.md) · [Verdict rules](docs/method.md) · [Report preview](docs/preview.png) · [PR summary](docs/sample-summary.md)

![Two real browser sessions. Both servers return HTTP 200. One tab loses a draft on reload, the other opens Preview with the text intact.](docs/demo.gif)

Both servers above returned **HTTP 200** for the old preview module. One served HTML. The other served the JavaScript the tab needed. The demo editor reloads on import failure, taking the unsaved letter with it.

## Reproduce it locally

Use Node.js 22.12+ or 24 LTS. AfterDeploy is available from GitHub. The demo uses the full checkout.

```sh
git clone https://github.com/hungryexplorer/AfterDeploy.git
cd AfterDeploy
npm ci
npx playwright install chromium
npm run demo
```

Open the printed HTML link. Each run gets its own folder under `afterdeploy-report/` with screenshots, `report.json` and a [short Markdown summary](docs/sample-summary.md) for your pull request. On a machine with Chrome or Edge installed you can skip the browser download.

| Simulated delivery policy | A → A | B → B | A → B, same tab |
| --- | --- | --- | --- |
| `html` · missing JS gets the new HTML shell | Pass | Pass | **Draft lost, no preview** |
| `404` · remove old files | Pass | Pass | **Draft lost, no preview** |
| `retain` · keep old assets behind the new build | Pass | Pass | Draft kept, preview opened |

`npm run demo` succeeds when it reproduces this entire matrix. The `test` CLI below returns a nonzero exit code for a regression.

## Test your app

Point to two **static build directories**. The default entry file is `index.html`. If both builds use another root file, pass its name with `--entry plan.html`. Keep the directories immutable during the run. Choose a lazy route or interaction the user has yet to visit. Put this in `journey.mjs` and adapt the selectors.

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

**Already have two builds and Chrome or Edge?** Run this command from your app directory without cloning AfterDeploy. It downloads the CLI from [a tested GitHub commit](https://github.com/hungryexplorer/AfterDeploy/commit/75fa2af8fcd383cf00ffccdd28e67ca1a87bd4fe) and installs its dependency in npm's execution cache. Using a commit-specific URL prevents an older cached branch archive from being reused. To upgrade, change the commit in the URL.

```sh
npm exec --yes --ignore-scripts --package=https://github.com/hungryexplorer/AfterDeploy/archive/75fa2af8fcd383cf00ffccdd28e67ca1a87bd4fe.tar.gz -- afterdeploy test --from ./dist-A --to ./dist-B --flow ./journey.mjs --mode html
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

## Try a regression from a real application

The [pinned browser tests](examples/pilots/README.md) check what a user can still do after a failed import. Choose a flow and run it against your own two builds, or use the reproduction script to prepare both versions.

| Application | What the test catches |
| --- | --- |
| [CertOps](examples/pilots/README.md#certops) | An error loading one question pack hides another that was already cached. |
| [Seed](examples/pilots/README.md#seed) | In a one-reload experiment the language switch succeeds, but the unsaved post title disappears. |
| [Nautavo](examples/pilots/README.md#nautavo) | A tab can keep its route but lose Print after a second release or a rollback followed by a correction. |

### More examples

We ran pinned historical builds **locally**. These are delivery simulations. They do not describe the sites' current behavior.

| Application | What broke when old assets disappeared | With assets retained |
| --- | --- | --- |
| IT Tools | The JSON-to-YAML converter never opened. | Correct output |
| Mermaid Live Editor | The source changed while the old diagram stayed on screen. | New diagram rendered |
| FreeCut | A video export failed. A recovery fix brought the edited title back after reload. | Export succeeded on the first try |

[Reproduce the experiments](examples/README.md) or [compare AfterDeploy with plain Playwright](docs/comparison.md). The difference is easiest to see when both builds are identical. Every UI check passes, but there is no evidence the test exercised a release.

## Scope

For trusted, root-hosted static apps with code splitting. Playwright blocks service workers and routes requests to the local origin, which disables the HTTP cache. This isolates a cold lazy load. CDN behavior, backend compatibility, live sites, and service-worker updates are outside the model. Use synthetic data because screenshots and error messages can contain app content.

Run `npm test` to exercise the host, browser journeys and verdicts. Tried it on your own deployment? [Report a journey](https://github.com/hungryexplorer/AfterDeploy/issues/new?template=journey.md) with a small reproduction or a check the tool missed.

[MIT](LICENSE) · [Contributing](CONTRIBUTING.md)
