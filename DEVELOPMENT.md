# Developing the Ratatoskr Site SDK

## Toolchain

TypeScript in strict mode, Vitest for the tests, ESLint for the lint, and Prettier for the format.
The starter template builds with Vite. Every dependency is pinned to an exact version, and
`package-lock.json` is committed.

## Commands

Install once per clone. The Node line is in `.nvmrc`:

```bash
npm ci
```

`.npmrc` pins the public registry and keeps `save-exact`.

The gate runs these commands:

```bash
npm run contracts:check
npm run generated:check
npm run lint
npm run format:check
npm run typecheck
npm run test
npm run build
```

This list and `.github/workflows/ci.yml` are one list. A step in `ci.yml` and
`tests/gate-parity.test.ts` fail when they differ, so change both or neither. The gate also runs
`npm audit --omit=dev --audit-level=high`.

`npm run build` writes the package to `dist/` and the starter site to `template/dist/`.

## The contract types

`src/contracts/sites/` holds the generated TypeScript of the release, page, site manifest, site
event, bundle manifest and deploy contracts of `sites`, byte-exact from `generated/typescript/json-schema/sites/` of
`ratatoskr-contracts`. `contracts/fixtures/sites/` holds the contract fixtures that the tests
serve, byte-exact from `fixtures/sites/`. `contracts/contracts.lock.json` records the contracts
commit, and the source path and the SHA-256 of each file. To move the pin:

1. Copy each file from the new commit: `git -C <contracts> show <commit>:<source> > <path>`.
2. Write the commit and the new digests (`shasum -a 256 <path>`) into the lock.
3. Run `npm run contracts:check`, then the whole gate.

The generator of these files is `contractsc` in `ratatoskr-contracts`, so this repository does not
regenerate them. The lock proves that a file did not change here. To prove that it equals the
contracts commit, compare `git -C <contracts> show <commit>:<source> | shasum -a 256` with the lock.

## The generated client

`openapi/content-delivery.json` is the Content Delivery API description, byte-exact from
`ratatoskr-sites` (ADR-0012 of `ratatoskr-workspace`). `openapi/content-delivery.lock.json` records
its SHA-256, the `ratatoskr-sites` commit and the generator version. The description references
the contract schemas by raw URLs at one `ratatoskr-contracts` commit. `contracts/schemas/` holds
those schemas, in the contracts lock, so the generation reads no network.

`openapi/platform.json` is the API description of Edge, byte-exact from `openapi/openapi.json` of
`ratatoskr-platform`, and `openapi/platform.lock.json` records its SHA-256, the Platform commit and
the generator version. The owner routes of a site (SITE-027) take their types from it. It holds no
remote reference.

`npm run client:generate` writes `src/generated/content-delivery.ts` and
`src/generated/platform.ts` with `openapi-typescript`.
It stops when the description and its lock disagree, when the installed generator is not the
locked version, and when the description references a contracts commit other than the one in
`contracts/contracts.lock.json`. `npm run generated:check` generates into a temporary folder and
fails on any difference from `src/generated/`. `src/client.ts` is the hand-written client on top
of the generated types. To move the pin:

1. Copy the file from the new commit:
   `git -C <sites> show <commit>:openapi/content-delivery.json > openapi/content-delivery.json`.
2. Write the commit and the new digest (`shasum -a 256 openapi/content-delivery.json`) into the
   lock.
3. If the description references a new contracts commit, move the contracts pin first.
4. Run `npm run client:generate`, then the whole gate.

The pin of `openapi/platform.json` moves in the same way, from `ratatoskr-platform`
(`git -C <platform> show <commit>:openapi/openapi.json > openapi/platform.json`), with the commit in
`platformCommit`.

`openapi-typescript` 7.13.0 declares the peer `typescript ^5.x`. The `overrides` entry in
`package.json` gives it the TypeScript of this tree, so a plain `npm ci` resolves.

## Code size limits

`eslint.config.js` carries the size limits: file length, function length, cyclomatic complexity,
and parameter count, all at severity `error`. The values are the fleet TypeScript standard from
`ratatoskr-workspace/docs/QUALITY_GATES.md`. Raising one is a measured change recorded there.

## Tests

The tests run in Node. A test reads an injected clock, never the wall clock.

## Publishing

`.github/workflows/publish-package.yml` publishes `@po4yka/ratatoskr-site-sdk` to GitHub Packages.
That registry accepts only the scope of the owning account. The workflow runs the gate, checks the
request with `scripts/check-release.ts`, builds one tarball, attests it and publishes it with the
token of the job. A published version never changes, so each publication needs a new `version` in
`package.json`, in `package-lock.json` and in the dependency of `template/package.json`.

`npm pack --dry-run` shows what the package holds.

Only the owner does these steps:

1. Before the first publication, move the revision of `reusable-site-bundle.yml` to a commit of
   `main` that has the step "Download the packages". The revision is in `README.md`, in
   `site-bundle-fixture.yml`, in `src/cli/deploy-proof.ts` and in the server policy, and they move
   together. The package carries the revision, and `ratatoskr-site deploy` refuses a bundle of
   another one.
2. Start the workflow `publish-package` on `main`, with the version of `package.json`.
3. After the first publication, open the settings of the package and look at its visibility. Set it
   to public if it is private. A public package cannot become private again.
4. Check the first install outside this repository: copy the template, run `npm install` with a
   token, and let the bundle workflow run in a repository that is not this one.
5. Check the attestation: `npm pack @po4yka/ratatoskr-site-sdk@<version>`, then
   `gh attestation verify <file>.tgz --repo po4yka/ratatoskr-site-sdk`.

## After you clone

Turn on the pre-commit hook, which refuses a private key or a credential in a URL. Git cannot turn it on
for you, so each clone does it once:

```bash
git config core.hooksPath .githooks
```
