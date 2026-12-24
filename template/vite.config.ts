import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { parse } from 'smol-toml';
import { defineConfig } from 'vite';

import type { SiteManifest } from '@po4yka/ratatoskr-site-sdk';

// Inside the repository of the SDK the template takes the package from `src/`, as `tsconfig.json`
// does. A site outside it installs the package and gets no alias.
const sdk = '@po4yka/ratatoskr-site-sdk';
function sdkAlias(): Record<string, string> {
  try {
    const parent = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    if ((JSON.parse(parent) as { name?: string }).name !== sdk) return {};
  } catch {
    return {};
  }
  return { [sdk]: fileURLToPath(new URL('../src/index.ts', import.meta.url)) };
}

// The site id has one source: `ratatoskr-site.toml`, the manifest that the owner submits. The
// grammar is the `SiteId` of the contract `sites/site-manifest.v1`.
const manifestPath = fileURLToPath(new URL('ratatoskr-site.toml', import.meta.url));
const manifest = parse(readFileSync(manifestPath, 'utf8')) as Partial<SiteManifest>;
const siteId = manifest.site_id;
if (typeof siteId !== 'string' || !/^[a-z0-9-]{3,40}$/.test(siteId)) {
  throw new Error(
    `ratatoskr-site.toml: site_id must be 3 to 40 lower-case ASCII letters, digits and "-"`,
  );
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  resolve: { alias: sdkAlias() },
  define: { __RATATOSKR_SITE_ID__: JSON.stringify(siteId) },
  build: {
    rolldownOptions: {
      // Two pages: the site, and the sign-in callback under the reserved path `/.ratatoskr/`,
      // which every bundle built from this template ships (SITE-027).
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        signIn: fileURLToPath(new URL('.ratatoskr/sign-in/index.html', import.meta.url)),
      },
    },
  },
});
