import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

// GitHub Packages accepts only the scope of the owning account, so the first name of the package
// cannot be installed. The name is joined here, because this file is tracked too.
const oldName = ['@ratatoskr', 'site-sdk'].join('/');

it('names the package of the owning account, and no tracked file names the old one', () => {
  const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
    .split('\0')
    .filter((path) => path !== '');

  expect(JSON.parse(readFileSync('package.json', 'utf8'))).toMatchObject({
    name: '@po4yka/ratatoskr-site-sdk',
  });
  expect(tracked.length).toBeGreaterThan(0);
  expect(tracked.filter((path) => readFileSync(path, 'utf8').includes(oldName))).toEqual([]);
});
