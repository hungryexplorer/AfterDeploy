# Open-tab regressions you can rerun

One missing script can break more than the next click. These small Playwright flows separate the action someone tried from the work they had already done. Use the linked flow with your own builds, or reproduce the comparison on pinned revisions below.

| Flow | When the old file disappears | What to check separately |
| --- | --- | --- |
| [CertOps](#certops) | A changed question pack fails | Can the learner reopen a **different, cached** bank? |
| [Seed](#seed) | The editor and sign-in page stay in English | Does switching to German cost the user their draft? |
| [Nautavo](#nautavo) | Print stops opening after a second release or correction | Is the route still editable in the original document? |
| [Browser timing](#browser-timing) | A module preload gets HTML | Which resource type does the error handler observe? |

These are independent local experiments on public code. No deployment, endorsement or adoption by the projects is implied. All application flows use synthetic data. External traffic, service workers and browser HTTP caching are disabled during those tests. The timing probe uses a separate loopback server.

## Run it

From an AfterDeploy checkout on Node.js 24, run `npm ci`. Use installed Chrome or Edge, or run `npx playwright install chromium`. If you have two builds already, skip the Python step and use the CLI commands below. Replace directory paths with yours.

For the pinned examples, `replay.py` requires Python 3.12+ and runs **third-party builds**. Review the [source list and commands](replay.py) and use a clean, disposable environment without credentials. It downloads SHA-256-checked GitHub archives under `.local/pilots/`, installs locked dependencies with lifecycle scripts disabled, builds, then runs the flows. No hosted account or API token is needed. Seed also uses Deno. To inspect the sources first, run the steps separately with `--step fetch`, `--step install`, `--step build` and `--step test` in that order. Repeat only `--step test` to reuse the builds.

**Read the result carefully.** The CLI returns 1 for a regression. The historical replay expects the two loss policies to fail and asset retention to pass. It returns 0 only when the controls, checks, module names, old asset responses and document counts match the recorded behavior. Use the CLI directly to gate your own changes. For each case, open the HTML report printed by the command.

## CertOps

[Flow](certops.mjs) · [A, cb49dbb](https://github.com/mchittineni/certops/tree/cb49dbbc003cc09a49e2f6d89a3693fc26558047) → [B, 359f0ea](https://github.com/mchittineni/certops/tree/359f0ea7092fa795a7f265fd93aa8129539af3d4)

```sh
python examples/pilots/replay.py certops
```

Open AWS SAA via **Browse Bank** and remember the first question. Return home, switch builds, then open AWS DVA. Use **Question Bank** in the top navigation. Going home a second time would clear the error and hide the regression.

| Opening tab | DVA module | Same first SAA question |
| --- | --- | --- |
| Fresh A or fresh B | Opens | Visible |
| A → B with 404 or HTML fallback | Fails | Hidden by the stale error |
| A → B with old assets retained | Opens | Visible |
| A with a local cache-path edit → B with 404 or HTML fallback | Fails | Visible |

Only the DVA pack 21 script was requested from the missing set. For the last row, move `state.error = null` to the start of [`ensureContent`](https://github.com/mchittineni/certops/blob/cb49dbbc003cc09a49e2f6d89a3693fc26558047/src/app.js#L348-L360), before the cache lookup, in a separate copy of **A**. Rebuild that copy and use it as `--from`. The pinned replay leaves A untouched. Changing only B cannot change the code already running in the old tab.

```sh
node bin/afterdeploy.mjs test --from ./old/dist --to ./new/dist --flow examples/pilots/certops.mjs --mode 404
```

## Seed

[SPA flow](seed-spa.mjs) · [Admin flow](seed-admin.mjs) · [A, 66ddb87](https://github.com/spy4x/seed/tree/66ddb876225a8770882b085a73f1eac48a554fb0) → [B, 0874824](https://github.com/spy4x/seed/tree/08748242200b7d0f2e5c2311b7e3148f728b6845)

```sh
python examples/pilots/replay.py seed
node examples/pilots/seed-reload.mjs
```

The SPA has a typed login at `/sign-in`. Admin has an unsaved title at `/blog/new`. The two flows supply local API fixtures. In Admin the preview module finishes **before** the switch so its delayed import cannot explain a language failure. Select Deutsch and check the actual translated button or heading, the original field value and whether the document reloaded.

| Policy in the same tab | German UI | Field | New documents |
| --- | --- | --- | --- |
| 404 or HTML fallback | No | Kept | 0 |
| 404 plus an experimental one-shot reload | Yes | Lost | 1 |
| Retain the old assets | Yes | Kept | 0 |

The second command injects a deliberately simple `vite:preloadError` listener in the browser for comparison. It reloads once per tab. That listener is **experimental**, independent of any upstream recovery helper. These tests cover dirty fields. They do not establish offline behavior, account persistence or protection against a permanently broken build.

```sh
node bin/afterdeploy.mjs test --from ./old/apps/spa/dist --to ./new/apps/spa/dist --flow examples/pilots/seed-spa.mjs --mode 404
node bin/afterdeploy.mjs test --from ./old/apps/admin/dist --to ./new/apps/admin/dist --flow examples/pilots/seed-admin.mjs --mode 404
```

## Nautavo

[Flow](nautavo.mjs) · [A, 4ef3434](https://github.com/t00ls-dev/nautavo/tree/4ef34349fbf2afab06bdf25a1957a524c8c65ca2) → [B, 9b4c53a](https://github.com/t00ls-dev/nautavo/tree/9b4c53aa8aa6c22c4c98d27f13ba669fc9bd2dd5) → [C, 24a2226](https://github.com/t00ls-dev/nautavo/tree/24a222654662985fb78f2c1ded92ea3b2d4803f8)

```sh
python examples/pilots/replay.py nautavo
```

Import a synthetic GPX track, rename it and try Print for the first time after the switch. The base map is a local placeholder. These Astro builds use the production profile without account or analytics keys. On Windows the setup normalizes path separators in the build configuration for Vite's module IDs.

The replay runs the project's [join script](https://github.com/t00ls-dev/nautavo/blob/24a222654662985fb78f2c1ded92ea3b2d4803f8/scripts/join-versions.mjs). `CB` means C's pages with assets from C and B. Each test models the two endpoints of an idle interval. It makes one server switch, with no requests simulated in the intervening release.

| Initial tab | Files available at first print | Missing under 404 | Result |
| --- | --- | --- | --- |
| A before two publications | CB | A's print UI and picture modules | Print fails, edit survives |
| BA before rollback to A and correction C | CA | B's print UI and picture modules | Print fails, edit survives |

In both cases, fresh tabs and retention opened the print dialog. The replay also counts the files missing from each joined directory. In one Windows build, CB held 64 assets. Including the rest of A added 19 files, about 724 KiB uncompressed. Hashes and sizes can vary with the build. This measures the static file sets only. It does not test a 24-hour retention clock, Workers, account state or the deployment workflow.

```sh
node bin/afterdeploy.mjs test --from ./A/dist --to ./CB --entry plan.html --flow examples/pilots/nautavo.mjs --mode 404
node bin/afterdeploy.mjs test --from ./BA --to ./CA --entry plan.html --flow examples/pilots/nautavo.mjs --mode 404
```

## Browser timing

[Standalone probe](preload.mjs). Use `node examples/pilots/preload.mjs chrome` for installed Chrome or omit `chrome` for Playwright Chromium. The probe captures real resource events without Playwright routing. It reads the latest matching resource timing entry in the error handler.

With 200 HTML, Chrome 159 and Chromium 151 emitted an error on the `LINK` element for `rel="modulepreload"`, with `initiatorType` equal to `script` and `contentType` equal to `text/html`. Ordinary `rel="preload" as="script"` emitted load with `initiatorType` equal to `link`. Valid JavaScript loaded in both cases. The probe prints observations so a different engine or version can be compared without assuming these values are universal.
