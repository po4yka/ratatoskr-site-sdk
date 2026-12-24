import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
// The shell script and the literal `env` values of one step of a workflow, so that a test runs the
// lines that the runner runs.
export function workflowStep(workflow: string, name: string) {
  const text = readFileSync(`${repository}/.github/workflows/${workflow}`, 'utf8');
  const step = text.split(/^ {6}- /m).find((part) => part.startsWith(`name: ${name}\n`));
  if (step === undefined) throw new Error(`${workflow} has no step "${name}".`);
  const block = /^ {8}run: \|\n((?: {10}.*\n|\n)+)/m.exec(step)?.[1];
  const script = block?.replace(/^ {10}/gm, '') ?? /^ {8}run: (.+)$/m.exec(step)?.[1];
  if (script === undefined) throw new Error(`The step "${name}" runs no script.`);
  const token = /^ {10}NODE_AUTH_TOKEN: (.+)$/m.exec(step)?.[1];
  return { script, token };
}
