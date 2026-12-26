# Contributing

A small reproduction with one user-visible check is the best starting point. Include the old and new build steps, browser version, delivery policy, CLI exit code and the specific check you expected to pass or fail. Redact screenshots, error messages and any private paths.

Use Node 24 and run these commands from a clean checkout.

```sh
npm ci
npx playwright install chromium
npm test
npm run demo
```

Please include a regression test when changing the verdict logic. A useful test distinguishes a real old-only request from a no-op, and checks the two same-build controls. Keep downloaded applications, credentials, reports and build directories out of commits.

The optional [external experiments](examples/README.md) need Python and network access. The core suite uses only the included demo and local fixtures after installation.
