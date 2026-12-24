// Says what to do when the token for GitHub Packages is missing, because npm answers only "401".
// npm 12 runs `preinstall` before it downloads. npm 11 runs it after, so with npm 11 the 401 comes
// first: run `npm run preinstall` to read this message.
if (!process.env.NODE_AUTH_TOKEN) {
  console.error(`
NODE_AUTH_TOKEN is not set, so npm cannot install @po4yka/ratatoskr-site-sdk.

GitHub Packages asks for a token also for a public package:

  1. On GitHub, open Settings > Developer settings > Personal access tokens > Tokens (classic).
  2. Make a token with only the scope read:packages. A fine-grained token does not work.
  3. Run: export NODE_AUTH_TOKEN=<the token>
  4. Run npm ci again.

Do not write the token in .npmrc, because that file is committed.
`);
  process.exitCode = 1;
}
