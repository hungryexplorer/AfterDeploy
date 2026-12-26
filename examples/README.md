# Two open-tab experiments

These are local delivery simulations on pinned public builds. They make no claim about either live site's deployment strategy or user impact. Neither project is bundled with AfterDeploy.

Start in the AfterDeploy root after `npm ci` and browser installation. The optional download script uses Python 3.9+ with only the standard library. It verifies downloaded files and refuses to overwrite a snapshot pair. If the pair is already present, just rerun the Node command.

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

## Observed behavior

Local Windows run with Chrome 159.0.8154.113, Playwright 1.62.1, service workers blocked. A and B denote the versions listed first and second above. Each row has six same-version control runs and three cross-version runs.

| Task | Same-version controls | A → B HTML fallback | A → B 404 | A → B retain |
| --- | --- | --- | --- | --- |
| IT Tools conversion | 6/6 passed | Converter unavailable | Converter unavailable | Correct YAML |
| Mermaid sequence diagram | 6/6 passed | Text kept, render failed | Text kept, render failed | Text kept, rendered |

Both `--mode all` commands therefore exited 1. To check just the positive comparison, use `--mode retain`. Timing and hardware can affect results. If a control fails, inspect it before attributing a difference to the deployment.
