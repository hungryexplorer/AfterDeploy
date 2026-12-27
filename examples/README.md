# Open-tab experiments on real applications

These are local delivery simulations on pinned public revisions. They make no claim about current deployment policies or user impact. No third-party application is bundled with AfterDeploy.

For a cache error that hides a different question bank, a language switch with unsaved input, or a print dialog after rollback, try the [CertOps, Seed and Nautavo flows](pilots/README.md). Each has a runnable reproduction and a standalone journey file.

Start in the AfterDeploy root after `npm ci` and browser installation. The optional download script uses Python 3.9+ with only the standard library. It verifies downloaded files and refuses to overwrite a snapshot directory. If you have already prepared the builds, just rerun the Node command.

## IT Tools

```sh
python examples/download.py it-tools
node bin/afterdeploy.mjs test --from .local/it-tools/A --to .local/it-tools/B --flow examples/it-tools.mjs --mode all
```

[CorentinTh/it-tools](https://github.com/CorentinTh/it-tools) · GPL-3.0. Official release archives [v2024.5.13-a0bc346](https://github.com/CorentinTh/it-tools/releases/tag/v2024.5.13-a0bc346) and [v2024.10.22-7ca5933](https://github.com/CorentinTh/it-tools/releases/tag/v2024.10.22-7ca5933), pinned by SHA-256 in [download.py](download.py).

Open the homepage, deploy, then select the JSON-to-YAML converter. Feed it `{"afterdeploy":42}` and require visible output `afterdeploy: 42`. The old client requests `json-to-yaml-2b999e48.js`. Both fresh-build controls convert successfully. With old assets removed, the converter input never appears within the check's two seconds.

## Mermaid Live Editor

```sh
python examples/download.py mermaid
node bin/afterdeploy.mjs test --from .local/mermaid/A --to .local/mermaid/B --flow examples/mermaid.mjs --mode all
```

[mermaid-js/mermaid-live-editor](https://github.com/mermaid-js/mermaid-live-editor) · MIT. Deployment snapshots [b0e5c77](https://github.com/mermaid-js/mermaid-live-editor/tree/b0e5c7781adc708755644716fe052393f88b0124) and [bd52517](https://github.com/mermaid-js/mermaid-live-editor/tree/bd525173519b3cdaba18360ef1a7b15bd1fe9eef).

The deployment branch includes historical assets. To simulate a clean build, the downloader starts with the release entry files and follows filename references in HTML, JS and CSS. It checks Git blob IDs and a pinned manifest digest for each selected set. This step makes two GitHub tree requests and downloads 393 individual files. It can take several minutes.

Open the default flowchart, switch builds and replace the text in Monaco with a sequence diagram. Check that the new SVG contains the message and that the edited source remains. On the failed runs the source survived, but the sequence message never appeared within 2.5 seconds. The old client requested `sequenceDiagram-D25TJ2OB.DyJ6yqzl.js`.

## FreeCut

The historical [Save & Reload fix](https://github.com/walterlow/freecut/pull/63) makes it possible to ask two different questions. Did the first export succeed? If it failed, could a user recover the edited title from the updated app?

[FreeCut](https://github.com/walterlow/freecut) · MIT. Three pinned source snapshots, each with the same npm dependency lock. The script verifies the source archives and selects only the inputs needed for a production build. This experiment runs third-party Vite build code locally. Review the selected revisions before building.

- [Before](https://github.com/walterlow/freecut/commit/c0b5dee8a6a883c0b112e9be405369041f20c5a5) and [patched](https://github.com/walterlow/freecut/commit/59f14fade8a6a9dab2f0747eeac6c61ea3b0699e) each serve as the original tab.
- [Next](https://github.com/walterlow/freecut/commit/83b8c9c147bdca306abce847c14e11502c98183e) changes the render pipeline. Both experiments switch to this same build.

```sh
python examples/download.py freecut
npm --prefix .local/freecut ci --ignore-scripts
npm --prefix .local/freecut/before run build
npm --prefix .local/freecut/patched run build
npm --prefix .local/freecut/next run build
```

Run each comparison separately. A detected failure intentionally returns exit code 1.

```sh
node bin/afterdeploy.mjs test --from .local/freecut/before/dist --to .local/freecut/next/dist --flow examples/freecut.mjs --mode all --timeout 60000
node bin/afterdeploy.mjs test --from .local/freecut/patched/dist --to .local/freecut/next/dist --flow examples/freecut.mjs --mode all --timeout 60000
```

The [journey](freecut.mjs) creates a local project, edits a text layer and sets a short WebM export range. The editor can preload the export dialog during idle time, so the deployment happens **after** it opens, just before starting the render. The test looks for the completed state and Download button. It does not inspect the encoded video.

When the render fails, the test closes the modal, uses Save & Reload if offered and requires the text to reappear after navigation. An absent prompt means this recovery path was unavailable. It does not prove a user lost their work. External font requests were blocked. Both controls still passed.

## Observed behavior

Local Windows run with Chrome 159.0.8154.113, Playwright 1.62.1, service workers blocked. Each row has six same-version control runs and three cross-version runs.

| Task | Same-version controls | A → B HTML fallback | A → B 404 | A → B retain |
| --- | --- | --- | --- | --- |
| IT Tools conversion | 6/6 passed | Converter unavailable | Converter unavailable | Correct YAML |
| Mermaid sequence diagram | 6/6 passed | Text kept, render failed | Text kept, render failed | Text kept, rendered |
| FreeCut before → next | 6/6 passed | Export failed, no prompt | Export failed, no prompt | Export completed |
| FreeCut patched → next | 6/6 passed | Export failed, title restored | Export failed, title restored | Export completed |

All four `--mode all` commands therefore exited 1. To check just the positive comparison, use `--mode retain`. Timing and hardware can affect results. If a control fails, inspect it before attributing a difference to the deployment.
