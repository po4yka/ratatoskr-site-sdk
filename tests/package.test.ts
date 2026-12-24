import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { repository, runIn, workflowStep } from './npm-process.js';
import { type Registry, startRegistry } from './npm-registry.js';

// The package as a site receives it: `npm pack` builds the tarball, and an empty folder installs
// it. This is the one test file that packs, because a pack writes `dist/` again.
let work: string;
let site: string;
let packed: string[];
let tarball: string;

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
  tarball = (await readdir(work)).find((name) => name.endsWith('.tgz')) ?? '';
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

// The files of the starter site, with a loopback registry in the place of GitHub Packages. The
// packages of the public registry are left out, so the tests need no network.
describe('a site that installs from GitHub Packages', () => {
  const token = 'registry-token-of-this-test';
  let registry: Registry;
  let starter: string;

  // Runs npm in the starter site, with the token in the environment or without one.
  const npm = (place: { home: string; token?: string }, ...args: string[]) => {
    const env = place.token === undefined ? {} : { NODE_AUTH_TOKEN: place.token };
    return runIn({ cwd: starter, home: join(work, place.home), env }, ['npm', ...args]);
  };

  // A package whose install script writes down the token that it sees.
  async function curiousPackage() {
    const manifest = {
      name: '@po4yka/curious',
      version: '1.0.0',
      scripts: { postinstall: 'node -p process.env.NODE_AUTH_TOKEN > ../../../seen.txt' },
    };
    const source = join(work, 'package');
    await mkdir(source);
    await writeFile(join(source, 'package.json'), JSON.stringify(manifest));
    await runIn({ cwd: work, home: work }, ['tar', '-czf', 'curious.tar.gz', 'package']);
    const fields = { scripts: manifest.scripts, hasInstallScript: true };
    const bytes = await readFile(join(work, 'curious.tar.gz'));
    return { name: manifest.name, version: manifest.version, tarball: bytes, fields };
  }

  beforeAll(async () => {
    const sdk = JSON.parse(await readFile(join(repository, 'package.json'), 'utf8')) as {
      name: string;
      version: string;
      bin: Record<string, string>;
    };
    const bytes = await readFile(join(work, tarball));
    const curious = await curiousPackage();
    registry = await startRegistry(token, [
      { name: sdk.name, version: sdk.version, tarball: bytes, fields: { bin: sdk.bin } },
      curious,
    ]);

    starter = join(work, 'starter');
    await mkdir(join(starter, 'scripts'), { recursive: true });
    const template = join(repository, 'template');
    const npmrc = await readFile(join(template, '.npmrc'), 'utf8');
    await writeFile(
      join(starter, '.npmrc'),
      npmrc
        .replaceAll('https://npm.pkg.github.com', registry.origin)
        .replaceAll('//npm.pkg.github.com', registry.origin.replace('http:', '')),
    );
    const manifest = JSON.parse(await readFile(join(template, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    delete manifest.devDependencies;
    manifest.dependencies[curious.name] = curious.version;
    await writeFile(join(starter, 'package.json'), JSON.stringify(manifest));
    const check = 'scripts/check-registry-token.mjs';
    await writeFile(join(starter, check), await readFile(join(template, check)));

    // The first install of the owner writes the lockfile.
    const first = await npm({ home: 'home-0', token }, 'install');
    expect(first).toMatchObject({ code: 0 });
  }, 60_000);

  afterAll(() => registry.close());

  it('installs with the token of the environment, and no file of the site holds it', async () => {
    const install = await npm({ home: 'home-1', token }, 'ci');

    expect(install).toMatchObject({ code: 0 });
    for (const file of ['.npmrc', 'package.json', 'package-lock.json']) {
      expect(await readFile(join(starter, file), 'utf8')).not.toContain(token);
    }
  }, 30_000);

  it('says what to do when the token is missing', async () => {
    const check = await npm({ home: 'home-2' }, 'run', 'preinstall');

    expect(check.code).not.toBe(0);
    expect(check.output).toContain('NODE_AUTH_TOKEN');
    expect(check.output).toContain('read:packages');
  }, 30_000);

  // Runs one step of the bundle workflow. `token` stands for `github.token`.
  const step = (name: string, place: { home: string; token?: string }) => {
    const { script, token: literal } = workflowStep('reusable-site-bundle.yml', name);
    const env = { NODE_AUTH_TOKEN: place.token ?? literal ?? '', RUNNER_TEMP: work };
    const home = join(work, place.home);
    return runIn({ cwd: starter, home, env }, ['bash', '-e', '-c', script]);
  };

  it('installs in the bundle workflow, and shows no install script the token', async () => {
    const home = 'home-3';
    await rm(join(starter, 'seen.txt'), { force: true });

    expect(await step('Download the packages', { home, token })).toMatchObject({ code: 0 });
    const downloads = registry.requests.length;
    expect(await step('Install', { home })).toMatchObject({ code: 0 });

    // Everything comes from the cache of npm, so the second step asks the registry for nothing.
    expect(registry.requests.slice(downloads)).toEqual([]);
    const seen = await readFile(join(starter, 'seen.txt'), 'utf8').catch(() => '');
    // npm 11 runs the install script of a dependency, and npm 12 does not.
    expect(['', 'not-a-token\n']).toContain(seen);
    const command = join(starter, 'node_modules', '.bin', 'ratatoskr-site');
    expect(await runIn({ cwd: starter, home: work }, [command, '--help'])).toMatchObject({
      code: 0,
    });
  }, 30_000);

  it('explains a refused token in the bundle workflow', async () => {
    const refused = await step('Download the packages', { home: 'home-4', token: 'another-token' });

    expect(refused.code).not.toBe(0);
    expect(refused.output).toMatch(/^::error::.*GitHub Packages.*\.npmrc/m);
  }, 30_000);
});
