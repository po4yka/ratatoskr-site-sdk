# Site SDK

What the starter template, the package `@po4yka/ratatoskr-site-sdk`, its command `ratatoskr-site` and the bundle workflow do for a site repository. The owner of a site sees the commands, and a visitor sees the template. The shared rules are in the `site-*` specs under `docs/specs/` of `ratatoskr-workspace`.

## Template

- The template builds with no code change.
- `#/` is the home page. It lists the title of every page of the current release, each as a link to the page view of its slug.
- `#/<slug>` is the page view. It renders a page from its `ast` with DOM nodes and text, and never inserts the `html` member of the page into a document.
- A wiki link becomes a link to the page view of its slug.
- A link gets an `href` only for `https`, `http` or `mailto`. An image gets a `src` only for `https` or `http`. Any other address shows the link text or the alternative text, with no `href` or `src`.
- A page is read only for a slug of segments of lower-case ASCII letters, digits and `-`, separated by `/`, at most 1024 characters long. Any other route after `#/`, such as `#/../release`, `#/handbook/./start`, `#/handbook//start` or `#/handbook/start/`, shows "This page does not exist." and sends no request, because URL normalisation could turn it into another route of the delivery API.
- Requests go to the prefix `/_r/` on the origin of the site, without a credential.
- A build contains `.ratatoskr/sign-in/index.html`, the callback page of the owner sign-in.

Tests: `template/tests/fixture-release.test.ts`, `template/template.test.ts`.

## Package

- The package is `@po4yka/ratatoskr-site-sdk`. No tracked file names another package name of the SDK.
- `npm pack` builds the package again from an empty `dist/`. The tarball holds only `package.json`, the JavaScript and the types under `dist/`, `LICENSE` and `README.md`.
- An empty site installs the tarball with no other package. The import, `ratatoskr-site --help` and a strict type check with the module resolutions `bundler` and `nodenext` work there, without the types of Node.
- `ratatoskr-site --help` prints the usage and exits 0. An unknown command prints it as an error and exits 2.

Tests: `tests/package-name.test.ts`, `tests/package.test.ts`.

## Publication of the package

- The workflow `publish-package.yml` starts only by hand. It runs the gate, then builds one tarball, attests it and publishes the same file to GitHub Packages. Its only credential is the token of the job.
- Before the build it refuses a run on another branch than `main`, a version that is not the one in `package.json`, and a version that the registry already has.
- When the registry does not say clearly which versions exist, the run stops. Only a 404 for the package counts as "no version yet".

Tests: `scripts/check-release.test.ts`.

## Install from GitHub Packages

- The `.npmrc` of the template sends only the scope `@po4yka` to GitHub Packages, and reads the token from `NODE_AUTH_TOKEN`. No file of a site holds the token.
- The template depends on the version of the package in this repository, and on the versions of the build tools that this repository tests. It has no lockfile: the first `npm install` of the owner writes it.
- Without `NODE_AUTH_TOKEN`, the script `preinstall` of the template fails and says which token to make. npm 12 runs it before the download. npm 11 runs it after the download, so there the `E401` of npm comes first, and `npm run preinstall` shows the message.
- The bundle workflow downloads the packages with the token of its job and runs no install script in that step. The next step installs from the cache of npm, without the token, so an install script of a dependency never sees it.
- When a registry refuses a package with 401, 403 or 404, the bundle workflow fails and names what to check.

Tests: `tests/package.test.ts`, `tests/package-name.test.ts`.

## Generated client

- The package has a typed client for every route of the Content Delivery API. Its types are generated from the pinned API description.
- The check fails and names the changed file when the committed generated code differs from a fresh generation.

Tests: `scripts/check-generated.test.ts`, `tests/client.test.ts`.

## Bundle manifest

- The manifest step writes `ratatoskr-bundle.json` (contract `sites/bundle-manifest.v1`) at the root of the build output. It lists every other file with its path, size and SHA-256.
- A file is `hashed` exactly when its path matches a hashed glob. The default glob of the workflow is `assets/**`.
- When the commit that it names differs from `GITHUB_SHA`, the step fails and writes no manifest.

Tests: `tests/bundle-manifest.test.ts`.

## Publish

- The publish step pushes a bundle to the tag `sha-<commit>` only when that tag does not exist. An existing tag never moves: the step pushes nothing and reports that the artifact exists.
- After a push, the step waits until the registry serves the digest, because the attestation step reads it once and `ghcr.io` can lag. It makes 6 reads in 31 seconds of pauses, then fails and says to run the workflow again.
- When the tag exists and has no attestation in the registry, a new run of the workflow attests it, so a run that failed after the push can be repaired. It does this only when the artifact holds exactly the archive that this run built. Another archive is refused, and the commit cannot be deployed: the owner publishes a new commit.
- When the tag exists and has its attestation, the step exits 0 and the workflow makes no second attestation.
- When the registry does not say clearly that the tag is absent, the step fails and pushes nothing.

Tests: `tests/bundle-workflow.test.ts`, `tests/bundle-attestation.test.ts`.

## Deploy and login

- Before any request to Edge, `ratatoskr-site deploy` verifies the attestation of the artifact and checks every file against the manifest. The manifest must name the site, the commit and the repository of the command, so a bundle for another site is refused.
- After the checks it opens a device session and sends the commit, the artifact digest and the attestation bundle to `/v1/sites/{site}/deploys`. It does not send the files. Then it activates the commit, unless `--no-activate` is given.
- Every refusal exits non-zero.
- `ratatoskr-site login --pairing-code` stores the device secret in the credential store of the system and writes nothing under the working directory.

Tests: `tests/deploy.test.ts`, `tests/deploy-checks.test.ts`, `tests/deploy-provenance.test.ts`.

## Owner sign-in

- `beginSignIn` keeps the PKCE verifier only in `sessionStorage` of the site origin, never in `localStorage` or a cookie. It returns the consent address `/sites/<site>/sign-in` on the web client, with the S256 challenge and the return path. The address never holds the verifier.
- `completeSignIn` removes `code` from the address with `history.replaceState` before it posts the code and the verifier to `/v1/sites/{site}/sessions`. The post is same-origin and carries `X-Ratatoskr-Site-Request: 1`.

Tests: `src/owner/sign-in.test.ts`.

## Live events

- When `openSiteEvents` reconnects, it sends `Last-Event-ID` with the id of the last event that it received.
- When the stream sends `resync`, it calls the refetch callback once, because events after the last id are lost.

Tests: `src/live/events.test.ts`.

## Editing

- An edit is two requests in this order: the content goes to `/v1/sites/{site}/drafts/sources/{source_ref}/blobs`, then `/v1/sites/{site}/edits` gets the `BlobRef` and the content hash of the upload answer. The edit request never holds the content.
- The event `edit.conflicted` becomes a typed conflict with the operation id, the conflict id and the `source_ref`.

Tests: `src/owner/edit.test.ts`.
