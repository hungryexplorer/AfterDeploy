"""Fetch pinned application builds or build inputs for AfterDeploy (Python 3.9+).

Run from the repository root: python examples/download.py it-tools
                           or python examples/download.py mermaid
                           or python examples/download.py freecut

IT-Tools by CorentinTh and contributors (GPL-3.0)
https://github.com/CorentinTh/it-tools
Mermaid Live Editor by the Mermaid contributors (MIT)
https://github.com/mermaid-js/mermaid-live-editor
FreeCut by walterlow and contributors (MIT)
https://github.com/walterlow/freecut

The snapshots stay in .local/<name>. No build scripts are run.
"""

import argparse
import hashlib
import io
import json
import os
import re
import stat
import tarfile
import tempfile
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen


# Release version and SHA-256 of the official distribution ZIP.
IT_TOOLS = {
    "A": ("2024.5.13-a0bc346", "9ea712c7fec17663ad89bfeaf976477b610d0b9e1d713a6056c15069ac926493"),
    "B": ("2024.10.22-7ca5933", "eef276d675db6053bdc65cd8482a566785561c70eed5035a0e05b0e627b0989d"),
}

# FreeCut PR #63, its base, and a later change to the export pipeline.
FREECUT = {
    "before": (
        "c0b5dee8a6a883c0b112e9be405369041f20c5a5",
        "54c009387a17bb60577273abfd51d7b95a27501382204b3e9066aaf4e3d6b8b7",
    ),
    "patched": (
        "59f14fade8a6a9dab2f0747eeac6c61ea3b0699e",
        "613a158969e676e44e860795a55b41d4c4f7f1713ab42c2c7044b2548f6d454e",
    ),
    "next": (
        "83b8c9c147bdca306abce847c14e11502c98183e",
        "0118a7434f55dbb6802fdbbcc7a17aa43bccb385e7411496b3b8c51a9ae266e8",
    ),
}

# gh-pages commit and SHA-256 of its sorted, reachable Git blob manifest.
MERMAID = {
    "A": (
        "b0e5c7781adc708755644716fe052393f88b0124",
        "22e871b675cad0a19a79669f540853b1d0005e6eebfb0f7b6aa1bf90217ae82e",
    ),
    "B": (
        "bd525173519b3cdaba18360ef1a7b15bd1fe9eef",
        "2d89593fe5de4872b05193b82dfa73dfeb51877e5239e20153c2a11031277562",
    ),
}
REPO = "mermaid-js/mermaid-live-editor"
ASSET = re.compile(rb"[a-zA-Z0-9_$.-]+\.(?:js|css|wasm|woff2?|ttf|svg|gif|png|jpg|webp|json)\b")


def fetch(url):
    limit = 8 * 1024 * 1024
    request = Request(url, headers={"User-Agent": "AfterDeploy-examples"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=45) as response:
                data = response.read(limit + 1)
            if len(data) > limit:
                raise ValueError(f"Response exceeds limit: {url}")
            return data
        except (OSError, HTTPException) as exc:
            permanent = isinstance(exc, HTTPError) and exc.code < 500 and exc.code != 429
            if permanent or attempt == 2:
                raise RuntimeError(f"Failed to download {url}: {exc}") from exc
            time.sleep(2 ** attempt)


def checked_path(root, name):
    # Only the portable filenames used by these builds. Reject drive names,
    # dot segments, backslashes, empty segments and Windows device aliases.
    for part in name.split("/"):
        if (not re.fullmatch(r"[A-Za-z0-9_$-][A-Za-z0-9_.$-]*", part)
                or part.endswith(".")
                or re.fullmatch(r"CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9]", part.split(".")[0], re.I)):
            raise ValueError(f"Unsafe asset name: {name!r}")
    return root / name


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as output:
        output.write(data)


def it_tools(root, version, expected):
    url = f"https://github.com/CorentinTh/it-tools/releases/download/v{version}/it-tools-{version}.zip"
    archive = fetch(url)
    if hashlib.sha256(archive).hexdigest() != expected:
        raise ValueError(f"ZIP checksum mismatch: {version}")
    with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
        for member in bundle.infolist():
            if member.is_dir():
                continue
            if not member.filename.startswith("dist/") or not stat.S_ISREG(member.external_attr >> 16):
                raise ValueError(f"Unexpected ZIP member: {member.filename}")
            path = checked_path(root, member.filename.removeprefix("dist/"))
            save(path, bundle.read(member))


def freecut(root, commit, expected):
    archive = fetch(f"https://codeload.github.com/walterlow/freecut/tar.gz/{commit}")
    if hashlib.sha256(archive).hexdigest() != expected:
        raise ValueError(f"FreeCut source archive checksum mismatch: {commit}")
    prefix = f"freecut-{commit}/"
    inputs = {"index.html", "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts", "LICENSE"}
    with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as bundle:
        for item in bundle:
            if not item.isfile() or not item.name.startswith(prefix):
                continue
            name = item.name.removeprefix(prefix)
            if name == "public/.gitkeep" or not (name in inputs or name.startswith(("src/", "public/"))):
                continue
            save(checked_path(root, name), bundle.extractfile(item).read())
    # All three snapshots share identical dependencies. Install them once
    # in the parent directory, leaving each source tree untouched.
    for name in ["package.json", "package-lock.json"]:
        file = root.parent / name
        data = (root / name).read_bytes()
        if not file.exists():
            save(file, data)
        elif file.read_bytes() != data:
            raise ValueError(f"Different FreeCut dependencies: {name}")


def mermaid(root, commit, expected):
    # gh-pages retains older builds. Follow references in the pinned HTML,
    # JS and CSS so a clean deploy contains only this build's asset graph.
    tree = json.loads(fetch(f"https://api.github.com/repos/{REPO}/git/trees/{commit}?recursive=1"))
    if tree["sha"] != commit or tree["truncated"]:
        raise ValueError(f"Incomplete or wrong Git tree: {commit}")
    blobs, by_name, pending = {}, {}, set()
    for item in tree["tree"]:
        name = item["path"]
        if item["type"] != "blob":
            continue
        if ("/" not in name and name not in {".nojekyll", "vite-manifest.json"}) or name == "_app/version.json":
            pending.add(name)
        elif not name.startswith("_app/immutable/"):
            continue
        blobs[name] = item["sha"]
        by_name.setdefault(name.rsplit("/", 1)[-1].encode(), set()).add(name)

    def download(name):
        path = checked_path(root, name)
        data = fetch(f"https://raw.githubusercontent.com/{REPO}/{commit}/{name}")
        # Git object IDs cover the blob header as well as the file contents.
        blob = f"blob {len(data)}\0".encode() + data
        if hashlib.sha1(blob).hexdigest() != blobs[name]:
            raise ValueError(f"Git blob checksum mismatch: {name}")
        save(path, data)
        return set(ASSET.findall(data)) if path.suffix in {".html", ".js", ".css"} else set()

    seen = set()
    with ThreadPoolExecutor(max_workers=8) as pool:
        while pending:
            batch = pending
            seen.update(batch)
            pending = set()
            for references in pool.map(download, batch):
                for filename in references:
                    pending.update(by_name.get(filename, ()))
            pending.difference_update(seen)
            print(f"  {len(seen)} files verified", flush=True)
    manifest = "".join(f"{blobs[name]}  {name}\n" for name in sorted(seen))
    if hashlib.sha256(manifest.encode()).hexdigest() != expected:
        raise ValueError(f"Snapshot manifest mismatch: {commit}")


def main():
    projects = {"it-tools": (IT_TOOLS, it_tools), "mermaid": (MERMAID, mermaid), "freecut": (FREECUT, freecut)}
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("project", choices=projects)
    project = parser.parse_args().project
    snapshots, download = projects[project]
    base = Path(".local")
    destination = base / project
    if base.resolve() != base.absolute() or os.path.lexists(destination):
        raise ValueError(f"Refusing to follow a redirected .local or replace {destination}")
    base.mkdir(exist_ok=True)
    # Move the set into place only after every file has been verified.
    with tempfile.TemporaryDirectory(dir=base) as folder:
        stage = Path(folder) / project
        for label, (revision, checksum) in snapshots.items():
            print(f"Fetching {project} {label} ({revision})", flush=True)
            download(stage / label, revision, checksum)
            if not (stage / label / "index.html").is_file():
                raise ValueError(f"Missing index.html for {label}")
        if os.path.lexists(destination):
            raise FileExistsError(destination)
        stage.rename(destination)
    print("Ready:", ", ".join(str(destination / label) for label in snapshots))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile, tarfile.TarError) as error:
        raise SystemExit(f"Download failed: {error}") from error
