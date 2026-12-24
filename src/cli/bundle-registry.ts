import { bundleLayerMediaType, bundleMediaType, CliError } from './bundle-paths.js';
import type { CliDeps, ExecResult } from './deps.js';

// What the publish step reads from the registry about a bundle that is there, with `oras`.

// The type of the attestation that `actions/attest-build-provenance` stores beside the image.
const attestationType = 'application/vnd.dev.sigstore.bundle.';

// The pauses between the reads after a push, 31 seconds in total.
const pauses = [1000, 2000, 4000, 8000, 16_000];

// ghcr.io can answer "not found" for some seconds after a push. The attestation step of the
// workflow reads the digest once and fails then, so this step ends only when the digest is
// readable.
export async function waitUntilReadable(reference: string, deps: CliDeps): Promise<void> {
  const read = (): Promise<ExecResult> =>
    deps.exec({ command: 'oras', args: ['manifest', 'fetch', '--descriptor', reference] });
  let answer = await read();
  for (const pause of pauses) {
    if (answer.code === 0) return;
    await deps.sleep(pause);
    answer = await read();
  }
  if (answer.code === 0) return;
  throw new CliError(
    `${reference} is pushed, and the registry does not serve it: ${answer.stderr.trim()}\n` +
      'Run the workflow again for this commit: it attests the bundle that is there.',
  );
}

export async function hasAttestation(reference: string, deps: CliDeps): Promise<boolean> {
  const found = await deps.exec({
    command: 'oras',
    args: ['discover', '--format', 'json', reference],
  });
  if (found.code !== 0) {
    throw new CliError(`oras cannot list the attestations of ${reference}: ${found.stderr.trim()}`);
  }
  const { referrers } = JSON.parse(found.stdout) as { referrers?: { artifactType?: unknown }[] };
  if (!Array.isArray(referrers)) {
    throw new CliError(`oras gave no list of attestations for ${reference}.`);
  }
  return referrers.some(
    ({ artifactType }) =>
      typeof artifactType === 'string' && artifactType.startsWith(attestationType),
  );
}

// True when the artifact holds exactly the archive with this digest. Two pushes of one archive have
// different manifests, because `oras` writes the time into them, so the archive is compared.
export async function holdsArchive(
  artifact: { reference: string; archiveDigest: string },
  deps: CliDeps,
): Promise<boolean> {
  const { reference, archiveDigest } = artifact;
  const found = await deps.exec({ command: 'oras', args: ['manifest', 'fetch', reference] });
  if (found.code !== 0) {
    throw new CliError(`oras cannot read ${reference}: ${found.stderr.trim()}`);
  }
  const { artifactType, layers } = JSON.parse(found.stdout) as {
    artifactType?: unknown;
    layers?: { mediaType?: unknown; digest?: unknown }[];
  };
  const layer = layers?.[0];
  return (
    artifactType === bundleMediaType &&
    layers?.length === 1 &&
    layer?.mediaType === bundleLayerMediaType &&
    layer.digest === archiveDigest
  );
}
