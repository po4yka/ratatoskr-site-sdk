import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

// A loopback registry that behaves as GitHub Packages does for a public npm package: it answers a
// request without the token with 401.
export interface PackedPackage {
  name: string;
  version: string;
  tarball: Buffer;
  // Fields of its package.json that npm reads from the registry.
  fields?: Record<string, unknown>;
}

export interface Registry {
  origin: string;
  // The paths that npm asked for.
  requests: string[];
  close: () => Promise<void>;
}

function versionOf(pack: PackedPackage, origin: string) {
  const integrity = `sha512-${createHash('sha512').update(pack.tarball).digest('base64')}`;
  const tarball = `${origin}/download/${pack.name}/${pack.version}`;
  const { name, version, fields } = pack;
  return { name, version, ...fields, dist: { integrity, tarball } };
}

export async function startRegistry(token: string, packages: PackedPackage[]): Promise<Registry> {
  const requests: string[] = [];
  let origin = '';
  const server = createServer((request, response) => {
    const path = decodeURIComponent(request.url ?? '');
    requests.push(path);
    if (request.headers.authorization !== `Bearer ${token}`) {
      response.writeHead(401, { 'content-type': 'application/json' });
      response.end('{"error":"authentication token not provided"}');
      return;
    }
    const pack = packages.find(
      ({ name, version }) => path === `/${name}` || path === `/download/${name}/${version}`,
    );
    if (pack === undefined) {
      response.writeHead(404).end();
    } else if (path.startsWith('/download/')) {
      response.end(pack.tarball);
    } else {
      const { name, version } = pack;
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          name,
          'dist-tags': { latest: version },
          versions: { [version]: versionOf(pack, origin) },
        }),
      );
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const close = () =>
    new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  return { origin, requests, close };
}
