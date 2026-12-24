# Starter site

A site built with Vite and TypeScript, with no UI framework. See the `README.md` of
`ratatoskr-site-sdk` for the manifest, the capabilities and owner mode.

## Install

`.npmrc` takes `@po4yka/ratatoskr-site-sdk` from GitHub Packages, which asks for a token also for a
public package. Make a classic personal access token with only the scope `read:packages`, and run
`export NODE_AUTH_TOKEN=<the token>` before `npm install` or `npm ci`. If npm fails with `E401`, run
`npm run preinstall` to read what to do. Never write the token in a file of the site.

Run `npm install` once and commit `package-lock.json`. The bundle workflow runs `npm ci` with the
token of its own job.

## Reserved path

`.ratatoskr/sign-in/index.html` is the sign-in callback of the site owner. `/.ratatoskr/` is
reserved for the pages of the SDK: keep this page, and put no other page under that path.

## Publish and deploy

1. Call the reusable workflow `reusable-site-bundle.yml` of `ratatoskr-site-sdk` on a push to the
   default branch, with `site-id` set to the `site_id` of `ratatoskr-site.toml`. It builds the
   site, writes `ratatoskr-bundle.json`, pushes the bundle to `ghcr.io` as `sha-<commit>` and
   attests it.
2. Once per machine: `npx ratatoskr-site login --pairing-code - --site <site> --api <edge>`, with a
   pairing code of the kind `site_deployer` from the web client. `-` reads the code from stdin, so it
   is not in the shell history.
3. For each release of the site: `npx ratatoskr-site deploy --site <site> --commit <sha>`. Add
   `--no-activate` to upload without switching the site to the new commit.
