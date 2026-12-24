import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { repository, runIn } from './npm-process.js';

// The package as a site receives it: `npm pack` builds the tarball, and an empty folder installs
// it. This is the one test file that packs, because a pack writes `dist/` again.
let work: string;
let site: string;
let packed: string[];

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'ratatoskr-package-'));
  site = join(work, 'site');
  await mkdir(site);
  // A file of an earlier build. It must not reach the package.
  await mkdir(join(repository, 'dist'), { recursive: true });
  await writeFile(join(repository, 'dist', 'stale.js'), '');

  const pack = await runIn({ cwd: repository, home: work }, [
    'npm',
    'pack',
    '--pack-destination',
    work,
  ]);
  expect(pack).toMatchObject({ code: 0 });
  const tarball = (await readdir(work)).find((name) => name.endsWith('.tgz')) ?? '';
  const list = await runIn({ cwd: work, home: work }, ['tar', '-tzf', tarball]);
  packed = list.output.trim().split('\n');

  await writeFile(join(site, 'package.json'), '{ "private": true, "type": "module" }');
  const install = await runIn({ cwd: site, home: work }, [
    'npm',
    'install',
    '--offline',
    join(work, tarball),
  ]);
  expect(install).toMatchObject({ code: 0 });
}, 120_000);

afterAll(() => rm(work, { recursive: true, force: true }));

describe('the packed package', () => {
  it('holds the build, the licence and the README, and nothing else', () => {
    const outside = packed.filter((path) => !path.startsWith('package/dist/')).sort();

    expect(outside).toEqual(['package/LICENSE', 'package/README.md', 'package/package.json']);
    expect(packed).toContain('package/dist/index.js');
    expect(packed).toContain('package/dist/index.d.ts');
    expect(packed).toContain('package/dist/cli/main.js');
    const build = packed.filter((path) => path.startsWith('package/dist/'));
    expect(build.filter((path) => !/\.(js|d\.ts)$/.test(path))).toEqual([]);
    expect(build.filter((path) => /\.test\.|stale/.test(path))).toEqual([]);
  });

  it('imports in a site that installed it', async () => {
    const script =
      "const sdk = await import('@po4yka/ratatoskr-site-sdk');" +
      "console.log(typeof sdk.createContentClient, sdk.isSitePath('/a'));";

    expect(await runIn({ cwd: site, home: work }, ['node', '-e', script])).toEqual({
      code: 0,
      output: 'function true\n',
    });
  });

  it('runs its command', async () => {
    const command = join(site, 'node_modules', '.bin', 'ratatoskr-site');
    const help = await runIn({ cwd: site, home: work }, [command, '--help']);

    expect(help.output).toContain('ratatoskr-site deploy --site <site> --commit <sha>');
    expect(help.code).toBe(0);
  });

  // The site has no @types/node, so a type of Node in the public types fails here.
  it.each(['bundler', 'nodenext'])('type-checks with the module resolution %s', async (mode) => {
    await writeFile(
      join(site, 'site.ts'),
      [
        "import { createContentClient, type Release } from '@po4yka/ratatoskr-site-sdk';",
        "const client = createContentClient({ baseUrl: '/_r', site: 'docs' });",
        'export async function read(): Promise<Release | undefined> {',
        '  const answer = await client.release();',
        '  return answer.status === 200 ? answer.body : undefined;',
        '}',
        '// @ts-expect-error: the site is required.',
        "createContentClient({ baseUrl: '/_r' });",
        '',
      ].join('\n'),
    );
    await symlink(join(repository, 'node_modules', 'typescript'), join(work, 'typescript')).catch(
      () => undefined,
    );
    const module = mode === 'nodenext' ? 'nodenext' : 'esnext';
    const check = await runIn({ cwd: site, home: work }, [
      'node',
      join(work, 'typescript', 'bin', 'tsc'),
      ...['--noEmit', '--strict', '--exactOptionalPropertyTypes', '--target', 'es2022'],
      ...['--module', module, '--moduleResolution', mode, 'site.ts'],
    ]);

    expect(check).toEqual({ code: 0, output: '' });
  });
});
