import { spawnSync } from 'node:child_process';
import process from 'node:process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setExportValue } from '../toolkit/lib/initialize.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const packageUrl = import.meta.resolve('astro/package.json');
const { bin } = JSON.parse(readFileSync(new URL(packageUrl), 'utf8'));
const astroBin = fileURLToPath(new URL(bin.astro, packageUrl));
const mode = process.argv[2];
if (!['demo', 'submission'].includes(mode))
  throw new Error('Choose demo or submission test build.');
const fixture = mkdtempSync(join(tmpdir(), 'astro-delivery-test-'));
try {
  // Test modes override source flags only inside a disposable public fixture.
  for (const name of [
    'src',
    'public',
    'astro.config.mjs',
    'package.json',
    'tsconfig.json',
  ])
    cpSync(join(root, name), join(fixture, name), { recursive: true });
  symlinkSync(
    join(root, 'node_modules'),
    join(fixture, 'node_modules'),
    'junction',
  );
  for (const [file, variable, key, value] of [
    ['business.ts', 'business', 'isDemo', true],
    ['website.ts', 'website', 'contact', 'form'],
  ]) {
    const path = join(fixture, 'src/config', file);
    writeFileSync(
      path,
      setExportValue(readFileSync(path, 'utf8'), variable, [key], value),
    );
  }
  const result = spawnSync(process.execPath, [astroBin, 'build'], {
    cwd: fixture,
    stdio: 'inherit',
    env: {
      ...process.env,
      WEBSITE_PACKAGE: 'business',
      SITE_URL: '',
      ALLOW_INDEXING: 'false',
      DELIVERY_RELEASE_ID: '',
      CF_PAGES_COMMIT_SHA: '',
      PUBLIC_FORMSPREE_FORM_ID: mode === 'submission' ? 'testform' : '',
      PUBLIC_TURNSTILE_SITE_KEY:
        mode === 'submission' ? 'mock-site-key-not-a-credential' : '',
    },
  });
  if (result.status !== 0) process.exitCode = result.status ?? 1;
  else {
    const output = join(
      root,
      mode === 'submission' ? '.submission-test-dist' : '.site-test-dist',
    );
    rmSync(output, { recursive: true, force: true });
    cpSync(join(fixture, 'dist'), output, { recursive: true });
  }
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
