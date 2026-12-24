import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Real npm processes for the tests of the package and of the starter site. Each one gets a home
// folder and a cache of its own, and none of the `npm_config_*` values that `npm run` sets.
export const repository = fileURLToPath(new URL('..', import.meta.url));

export interface ProcessResult {
  code: number;
  output: string;
}

export function runIn(
  place: { cwd: string; home: string; env?: Record<string, string> },
  command: [string, ...string[]],
): Promise<ProcessResult> {
  const env = {
    PATH: process.env.PATH ?? '',
    HOME: place.home,
    npm_config_cache: `${place.home}/npm-cache`,
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
    ...place.env,
  };
  const [file, ...args] = command;
  const child = spawn(file, args, { cwd: place.cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, output }));
  });
}
