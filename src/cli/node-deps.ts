import { spawn } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';

import { CliError } from './bundle-paths.js';
import { systemCredentials } from './credentials.js';
import type { CliDeps, ExecCall, ExecResult } from './deps.js';

// The real environment of `ratatoskr-site`: processes, `fetch`, the process environment and the
// standard streams.

function exec(call: ExecCall): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(call.command, call.args, { cwd: call.cwd, stdio: 'pipe' });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')));
    child.on('error', (error) => reject(new CliError(`${call.command}: ${error.message}`)));
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    // A process that ends before it reads its input closes the pipe (EPIPE). Its exit status
    // reports the result, so that error is not a second failure.
    child.stdin.on('error', () => undefined);
    child.stdin.end(call.input ?? '');
  });
}

export function nodeDeps(): CliDeps {
  return {
    exec,
    fetch: globalThis.fetch.bind(globalThis),
    credentials: systemCredentials(exec, process.platform),
    env: process.env,
    cwd: process.cwd(),
    stdin: async () => {
      let text = '';
      for await (const chunk of process.stdin) text += String(chunk);
      return text;
    },
    sleep: (milliseconds) => setTimeout(milliseconds),
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
  };
}
