import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { ExecCall, ExecResult } from '../src/cli/deps.js';
import { run } from '../src/cli/run.js';
import { buildOutput, commit, failed, fakeCli, ok } from './fake-cli.js';

// The publish step must leave a bundle that can be attested, because `ratatoskr-site deploy` reads
// the attestation from the registry. The registry here is a small model behind a fake `oras`.
const image = 'ghcr.io/owner/docs-site';
const tag = `${image}:sha-${commit}`;
const bundleType = 'application/vnd.ratatoskr.site-bundle.v1';
const attestation = { artifactType: 'application/vnd.dev.sigstore.bundle.v0.3+json' };
const digestOf = (bytes: Buffer | string) =>
  `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

class FakeRegistry {
  manifest: string | undefined;
  referrers: unknown[] = [];
  pushes = 0;
  // How many reads of the pushed digest answer "not found" first.
  lag = 0;

  oras = async (call: ExecCall): Promise<ExecResult> => {
    const ref = call.args.find((arg) => arg.startsWith(image)) ?? '';
    if (call.args[0] === 'push') {
      this.pushes += 1;
      this.store(await readFile(join(call.cwd ?? '', 'bundle.tar')));
      return ok(`${digestOf(this.manifest ?? '')}\n`);
    }
    if (this.manifest === undefined || this.lags(call, ref)) {
      return failed(`Error response from registry: failed to find "${ref}": ${ref}: not found`);
    }
    return ok(this.read(call, this.manifest));
  };

  private lags(call: ExecCall, ref: string): boolean {
    if (call.args[0] !== 'manifest' || !ref.includes('@') || this.lag === 0) return false;
    this.lag -= 1;
    return true;
  }

  private read(call: ExecCall, manifest: string): string {
    const digest = digestOf(manifest);
    if (call.args[0] === 'discover') return JSON.stringify({ digest, referrers: this.referrers });
    return call.args.includes('--descriptor') ? JSON.stringify({ digest }) : manifest;
  }

  store(archive: Buffer): void {
    const layers = [{ mediaType: `${bundleType}.tar`, digest: digestOf(archive) }];
    this.manifest = JSON.stringify({ artifactType: bundleType, layers });
  }
}

let dir: string;
let registry: FakeRegistry;

beforeEach(async () => {
  dir = await buildOutput();
  registry = new FakeRegistry();
});

afterEach(() => rm(dir, { recursive: true, force: true }));

// One run of the workflow: the manifest step, then the publish step.
async function publish() {
  const outputs = await mkdtemp(join(tmpdir(), 'ratatoskr-github-output-'));
  const env = { GITHUB_SHA: commit, GITHUB_OUTPUT: join(outputs, 'output') };
  const cli = fakeCli({ env, exec: registry.oras });
  const names = ['--site', 'docs', '--repository', 'owner/docs-site', '--commit', commit];
  expect(await run(['bundle', 'manifest', '--dir', dir, ...names], cli.deps)).toBe(0);
  const code = await run(
    ['bundle', 'publish', '--dir', dir, '--image', image, '--commit', commit],
    cli.deps,
  );
  const output = await readFile(env.GITHUB_OUTPUT, 'utf8').catch(() => '');
  await rm(outputs, { recursive: true, force: true });
  return { code, output, pauses: cli.pauses, errors: cli.err.join('\n') };
}

describe('the wait after the push', () => {
  it('waits until the registry serves the digest', async () => {
    registry.lag = 2;

    const { code, output, pauses } = await publish();

    expect(code).toBe(0);
    expect(output).toContain('attest=true\n');
    expect(pauses).toHaveLength(2);
    expect(pauses[1]).toBeGreaterThan(pauses[0] ?? Infinity);
  });

  it('stops after a limited number of tries and says what to do', async () => {
    registry.lag = 1000;

    const { code, output, pauses, errors } = await publish();

    expect(code).toBe(1);
    expect(output).not.toContain('attest=true');
    expect(pauses.reduce((sum, pause) => sum + pause, 0)).toBeLessThanOrEqual(60_000);
    expect(errors).toContain('not found');
    expect(errors).toContain('Run the workflow again');
  });
});

describe('a second run for a commit', () => {
  it('attests the bundle that the first run left without an attestation', async () => {
    await publish();

    const second = await publish();

    expect(second.code).toBe(0);
    expect(registry.pushes).toBe(1);
    expect(second.output).toContain(`digest=${digestOf(registry.manifest ?? '')}\nattest=true\n`);
  });

  it('does not attest a bundle twice', async () => {
    await publish();
    registry.referrers = [attestation];

    const second = await publish();

    expect(second.code).toBe(0);
    expect(second.output).toContain('attest=false\n');
  });

  // The attestation says that this workflow built the digest, so another referrer does not count
  // and other bytes get none, whoever pushed them.
  it('attests when only another kind of referrer exists', async () => {
    await publish();
    registry.referrers = [{ artifactType: 'application/spdx+json' }];

    expect((await publish()).output).toContain('attest=true\n');
  });

  it('refuses to attest a bundle that this build did not produce', async () => {
    registry.store(Buffer.from('another archive'));

    const { code, output, errors } = await publish();

    expect(code).toBe(1);
    expect(output).not.toContain('attest=true');
    expect(errors).toContain(tag);
    expect(errors).toContain('new commit');
  });

  it('refuses to attest an artifact with a second layer', async () => {
    await publish();
    const stored = JSON.parse(registry.manifest ?? '') as { layers: unknown[] };
    stored.layers.push({ mediaType: 'text/plain', digest: digestOf('more') });
    registry.manifest = JSON.stringify(stored);

    expect(await publish()).toMatchObject({ code: 1 });
  });

  it('stops when the registry does not say which attestations exist', async () => {
    await publish();
    const { oras } = registry;
    registry.oras = (call) =>
      call.args[0] === 'discover' ? Promise.resolve(failed('500')) : oras(call);

    const { code, output } = await publish();

    expect(code).toBe(1);
    expect(output).not.toContain('attest=true');
  });
});
