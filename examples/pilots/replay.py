"""Build and exercise frozen open-tab examples. See README.md before running.

Python 3.12+, Node.js 24, the AfterDeploy checkout with npm ci, and a browser.
Seed also needs Deno. Runs third-party build tools in a new, local workspace.
"""

import argparse
import hashlib
import io
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import time
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
EXAMPLES = Path(__file__).resolve().parent

# Ordered from oldest to newest. Each entry pins a commit and its source tarball.
SOURCES = {
    "certops": ("mchittineni/certops", [
        ("cb49dbbc003cc09a49e2f6d89a3693fc26558047",
         "1827922f374a82a56a66512ac856c1c8bd4641ce2827348b17e34ce362b3854c"),
        ("359f0ea7092fa795a7f265fd93aa8129539af3d4",
         "56ba7cf00e501c6d82194d4908ac5068f24ae033b7d7821ddcbe4d713e5dfe41"),
    ]),
    "seed": ("spy4x/seed", [
        ("66ddb876225a8770882b085a73f1eac48a554fb0",
         "fc260015f8b2dd75cf1768e3f64e24fcc25ac45891f5ba49ed72e5aea785dea1"),
        ("08748242200b7d0f2e5c2311b7e3148f728b6845",
         "ef736e2b7276dfbbec39e8d5bf66bb9282b17de0afd35decca5f51f58cda153e"),
    ]),
    "nautavo": ("t00ls-dev/nautavo", [
        ("4ef34349fbf2afab06bdf25a1957a524c8c65ca2",
         "3e252cc5b27a76717e22dc7b61ce74055f7e7b3da8c15027b56f8bb46302cba3"),
        ("9b4c53aa8aa6c22c4c98d27f13ba669fc9bd2dd5",
         "8494fef06b2676117e1bae218b093585e61ef26306ed5379a615f5dd1c645101"),
        ("24a222654662985fb78f2c1ded92ea3b2d4803f8",
         "4f12ee7afbddf8f1d9bc2aaac72334f1a6b1a7a210fbece235f97d014142b39d"),
    ]),
}


def replace_once(path, old, new):
    data = path.read_bytes()
    if data.count(old) != 1:
        raise ValueError(f"Unexpected build configuration in {path}")
    path.write_bytes(data.replace(old, new))


def fetch(url):
    request = Request(url, headers={"User-Agent": "AfterDeploy-replay"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=120) as response:
                return response.read(64 * 1024 * 1024 + 1)
        except (OSError, HTTPException) as exc:
            if attempt == 2 or (isinstance(exc, HTTPError) and exc.code < 500):
                raise
            time.sleep(2 ** attempt)


def download(repo, commit, digest, folder):
    print(f"Downloading {repo}@{commit}", flush=True)
    data = fetch(f"https://codeload.github.com/{repo}/tar.gz/{commit}")
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Source checksum mismatch for {commit}")
    folder.mkdir()
    prefix = repo.split("/")[1] + "-" + commit + "/"
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        for member in archive:
            if member.isdir():
                continue
            if not member.isfile() or not member.name.startswith(prefix):
                raise ValueError(f"Unexpected archive member {member.name}")
            member.name = member.name.removeprefix(prefix)
            archive.extract(member, folder, filter="data")
    if repo == "spy4x/seed":
        # The locked native package is already available without a lifecycle script.
        replace_once(folder / "deno.jsonc", b'["npm:@tailwindcss/oxide@4.1.18"]', b'[]')
    if repo == "t00ls-dev/nautavo" and os.name == "nt":
        # Match Vite's forward slashes even when Node uses Windows paths.
        old = b"path.resolve('src', file)"
        replace_once(folder / "config/app-files.ts", old, old + b".split(path.sep).join('/')")


def command(cwd, tool, *args, check=True):
    executable = shutil.which(tool)
    if not executable:
        raise SystemExit(f"Missing {tool} on PATH")
    return subprocess.run([executable, *args], cwd=cwd, check=check).returncode


def install(project, folder):
    if project == "seed":
        command(folder, "deno", "install", "--frozen", "--no-prompt", "--quiet")
    else:
        command(folder, "npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund")


def build(project, folder):
    if project == "seed":
        for app in ["admin", "spa"]:
            command(folder, "deno", "task", app + ":build")
    elif project == "nautavo":
        command(folder, "node", "node_modules/astro/bin/astro.mjs", "build")
    else:
        command(folder, "npm", "run", "build")


def join_versions(base):
    # The upstream tool replaces its output directory. Give it only fresh paths.
    for first, second in ["BA", "CB", "CA"]:
        out = base / (first + second)
        if os.path.lexists(out):
            raise FileExistsError(out)
        command(base, "node", "C/scripts/join-versions.mjs", first + "/dist", second + "/dist", out)
        print(f"{out.name} has {len(list((out / 'assets').iterdir()))} assets", flush=True)


def retention_size(base):
    for carried, extra in [("CB", "A"), ("CA", "B")]:
        present = base / carried / "assets"
        additions = []
        for path in (base / extra / "dist/assets").iterdir():
            other = present / path.name
            if not other.is_file():
                additions.append(path.stat().st_size)
            elif path.read_bytes() != other.read_bytes():
                raise ValueError(f"Conflicting versions of {path.name}")
        print(f"{carried} + {extra} adds {len(additions)} files, {sum(additions):,} bytes", flush=True)


def reproduced(report, name):
    # A nonzero CLI exit alone could also be a setup failure or a broken control.
    expected = {
        "certops": [False, False],
        "nautavo": [False, True, True],
        "seed-spa": [False, True, True],
        "seed-admin": [False, True, True],
    }[name]
    modules = {
        "certops": ("pack-21-",),
        "nautavo": ("app-print-ui-", "app-picture-"),
        "seed-spa": ("de-",),
        "seed-admin": ("de-",),
    }[name]
    policies = {"html": (200, "text/html"), "404": (404, "text/plain"), "retain": (200, "text/javascript")}
    if [item["mode"] for item in report["cases"]] != list(policies):
        return False
    for item in report["cases"]:
        mode = item["mode"]
        if item["status"] != ("PASS" if mode == "retain" else "FAIL"):
            return False
        tab = item["transition"]
        if tab["documentLoads"] or not tab["previousOnly"]:
            return False
        files = [Path(r["path"]).name for r in tab["previousOnly"]]
        if any(not any(file.startswith(prefix) for file in files) for prefix in modules):
            return False
        if any(not file.startswith(modules) for file in files):
            return False
        if any((r["status"], r["mime"]) != policies[mode] for r in tab["previousOnly"]):
            return False
        for key in ("before", "after", "transition"):
            wanted = expected if key == "transition" and mode != "retain" else [True] * len(expected)
            if [c["ok"] for c in item[key]["checks"]] != wanted:
                return False
    return True


def test(project, base):
    if project == "seed":
        cases = [("seed-" + app, f"A/apps/{app}/dist", f"B/apps/{app}/dist") for app in ("spa", "admin")]
    elif project == "nautavo":
        retention_size(base)
        cases = [("nautavo", "A/dist", "CB"), ("nautavo", "BA", "CA")]
    else:
        cases = [("certops", "A/dist", "B/dist")]
    reports = ROOT / "afterdeploy-report"
    reports.mkdir(exist_ok=True)
    run = Path(tempfile.mkdtemp(prefix=project + "-", dir=reports))
    matched = True
    for name, old, new in cases:
        print(f"\n{name}  {old} -> {new}", flush=True)
        extra = ["--entry", "plan.html"] if project == "nautavo" else []
        out = run / (name + "-" + new.split("/")[0])
        result = command(ROOT, "node", "bin/afterdeploy.mjs", "test", "--mode", "all", "--out", out,
                         "--from", base / old, "--to", base / new,
                         "--flow", EXAMPLES / (name + ".mjs"), *extra, check=False)
        file = out / "report.json"
        if result != 1 or not file.is_file() or not reproduced(json.loads(file.read_text(encoding="utf-8")), name):
            matched = False
            print(f"Unexpected result for {name} {old} -> {new}. See the CLI output above.")
    if matched:
        print("Reproduced the expected regressions and successful retention controls.")
    return 0 if matched else 1


def main():
    steps = ["fetch", "install", "build", "test"]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", choices=SOURCES)
    parser.add_argument("--step", choices=steps, help="Run only one step, in an existing workspace after fetch")
    args = parser.parse_args()
    project = args.project
    repo, records = SOURCES[project]
    base = ROOT / ".local" / "pilots" / project
    if base.resolve() != base:
        raise ValueError(f"Expected a local directory at {base}")
    os.environ.update(ASTRO_TELEMETRY_DISABLED="1", CLOUDFLARE_ENV="prod", CI="1",
                      DENO_NO_UPDATE_CHECK="1", DENO_DIR=str(base / "deno-cache"))
    for key in ["VITE_PUBLIC_POSTHOG_KEY", "VITE_PUBLIC_TURNSTILE_SITE_KEY", "SITE_URL"]:
        os.environ.pop(key, None)
    for step in [args.step] if args.step else steps:
        if step == "test":
            return test(project, base)
        if step == "fetch":
            base.mkdir(parents=True, exist_ok=True)
            if any(base.iterdir()):
                raise FileExistsError(f"Expected an empty {base}. Use --step test to rerun.")
            with tempfile.TemporaryDirectory(dir=base) as temp:
                for name, (commit, checksum) in zip("ABC", records):
                    download(repo, commit, checksum, Path(temp) / name)
                for folder in list(Path(temp).iterdir()):
                    folder.rename(base / folder.name)
            continue
        for name in "ABC"[:len(records)]:
            folder = base / name
            if not folder.is_dir() or folder.resolve() != folder:
                raise ValueError(f"Run --step fetch first. Expected a local folder at {folder}")
            if step == "install":
                install(project, folder)
            else:
                build(project, folder)
        if step == "build" and project == "nautavo":
            join_versions(base)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
