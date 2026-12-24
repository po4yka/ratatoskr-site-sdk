import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// The refusals of `.github/workflows/publish-package.yml`, before it publishes anything: another
// branch than main, a version that is not the one in package.json, and a version that the registry
// already has. A published version never changes, so an unclear answer of the registry also stops.
export interface ReleaseRequest {
  manifest: { name: string; version: string; publishConfig: { registry: string } };
  // The version that the owner typed.
  version: string;
  // The Git ref that the workflow runs on.
  ref: string;
  token: string;
  fetch: typeof fetch;
}

async function publishedVersions(request: ReleaseRequest): Promise<string[]> {
  const { name, publishConfig } = request.manifest;
  const url = new URL(name.replace('/', '%2f'), publishConfig.registry);
  const answer = await request.fetch(url, {
    headers: { accept: 'application/json', authorization: `Bearer ${request.token}` },
  });
  // The registry does not know the package before its first version.
  if (answer.status === 404) return [];
  if (!answer.ok) {
    throw new Error(`${url.origin} answered ${answer.status}, so the versions are not known.`);
  }
  const body = (await answer.json()) as { versions?: Record<string, unknown> };
  if (body.versions === undefined) throw new Error(`${url.origin} sent no list of versions.`);
  return Object.keys(body.versions);
}

export async function checkRelease(request: ReleaseRequest): Promise<void> {
  const { manifest, version, ref } = request;
  if (ref !== 'refs/heads/main') {
    throw new Error(`The package is published only from main, and this run is on ${ref}.`);
  }
  if (version !== manifest.version) {
    throw new Error(
      `The requested version is ${version}, and package.json says ${manifest.version}.`,
    );
  }
  if ((await publishedVersions(request)).includes(version)) {
    throw new Error(`${manifest.name} ${version} is already published. Raise the version first.`);
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { VERSION = '', GITHUB_REF = '', NODE_AUTH_TOKEN = '' } = process.env;
  const file = new URL('../package.json', import.meta.url);
  const manifest = JSON.parse(await readFile(file, 'utf8')) as ReleaseRequest['manifest'];
  try {
    await checkRelease({
      manifest,
      version: VERSION,
      ref: GITHUB_REF,
      token: NODE_AUTH_TOKEN,
      fetch,
    });
    console.log(`${manifest.name} ${VERSION} can be published.`);
  } catch (error) {
    console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
