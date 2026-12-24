# Testing

`npm run test` runs Vitest in Node over the test files under `src/`, `tests/`, `template/` and
`scripts/`. The tests of owner mode and the event stream are beside their code in `src/`.

- A template test builds the template with Vite into a temporary folder. One loopback HTTP server
  plays the sites gateway: it serves the build, and it answers the delivery routes under `/_r/`
  from the contract fixtures in `contracts/fixtures/`. The test opens the site in a happy-dom
  browser, which runs the built module bundle and its `fetch` calls. No browser is downloaded.
- `tests/package.test.ts` packs the package, which writes `dist/`, and installs the tarball with real
  npm processes. A registry on loopback plays GitHub Packages and refuses a request without its
  token. The test runs the install steps of `reusable-site-bundle.yml` as the workflow holds them.
- The fixtures are byte-exact copies of the `ratatoskr-contracts` fixtures, checked by
  `npm run contracts:check`.
- A test reads an injected clock. The fleet gate fails a test that reads the wall clock.
- Each behaviour starts as a failing test. The commit of the failing test records the failure lines.
