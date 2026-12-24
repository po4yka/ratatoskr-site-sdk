import { describe, expect, it } from 'vitest';

import { checkRelease, type ReleaseRequest } from './check-release.js';

const manifest = {
  name: '@po4yka/ratatoskr-site-sdk',
  version: '0.2.0',
  publishConfig: { registry: 'https://npm.pkg.github.com/' },
};

function request(answer: Response, change: Partial<ReleaseRequest> = {}) {
  const calls: { url: string; authorization: string | null }[] = [];
  const release: ReleaseRequest = {
    manifest,
    version: '0.2.0',
    ref: 'refs/heads/main',
    token: 'job-token',
    fetch: (input, init) => {
      const authorization = new Headers(init?.headers).get('authorization');
      calls.push({ url: input instanceof Request ? input.url : String(input), authorization });
      return Promise.resolve(answer);
    },
    ...change,
  };
  return { release, calls };
}

const published = (...versions: string[]) =>
  Response.json({ versions: Object.fromEntries(versions.map((version) => [version, {}])) });

describe('the check before a publication', () => {
  it('permits a version that the registry does not have', async () => {
    const { release, calls } = request(published('0.1.0'));

    await expect(checkRelease(release)).resolves.toBeUndefined();
    expect(calls).toEqual([
      {
        url: 'https://npm.pkg.github.com/@po4yka%2fratatoskr-site-sdk',
        authorization: 'Bearer job-token',
      },
    ]);
  });

  it('permits the first version of a package that the registry does not know', async () => {
    const { release } = request(new Response('{"error":"does not exist"}', { status: 404 }));

    await expect(checkRelease(release)).resolves.toBeUndefined();
  });

  it('refuses a version that exists', async () => {
    const { release } = request(published('0.1.0', '0.2.0'));

    await expect(checkRelease(release)).rejects.toThrow('0.2.0 is already published');
  });

  it('refuses a version that is not the one in package.json, with no request', async () => {
    const { release, calls } = request(published(), { version: '0.3.0' });

    await expect(checkRelease(release)).rejects.toThrow('package.json says 0.2.0');
    expect(calls).toEqual([]);
  });

  it('refuses a branch other than main, with no request', async () => {
    const { release, calls } = request(published(), { ref: 'refs/heads/topic' });

    await expect(checkRelease(release)).rejects.toThrow('refs/heads/topic');
    expect(calls).toEqual([]);
  });

  // Only a clear answer says that a version is absent.
  it.each([401, 403, 500])('stops when the registry answers %d', async (status) => {
    const { release } = request(new Response('', { status }));

    await expect(checkRelease(release)).rejects.toThrow(String(status));
  });

  it('stops when the answer has no list of versions', async () => {
    const { release } = request(Response.json({}));

    await expect(checkRelease(release)).rejects.toThrow('no list of versions');
  });
});
