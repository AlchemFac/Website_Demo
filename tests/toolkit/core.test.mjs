import test from 'node:test';
import * as fixtureFs from 'node:fs';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  readFileSync,
  existsSync,
  symlinkSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  initializeProject,
  validatePublicInput,
} from '../../toolkit/lib/initialize.mjs';
import {
  organizationSchema,
  serializeSchema,
} from '../../src/lib/structured-data.ts';
import { business } from '../../src/config/business.ts';
import { structuredData } from '../../src/config/structuredData.ts';
import { resolveInternal } from '../../toolkit/checks/browser.mjs';
import { median } from '../../toolkit/checks/performance.mjs';
import { handoverDocument } from '../../toolkit/handover/generate.mjs';
import { sanitizedFindings } from '../../toolkit/checks/secrets.mjs';
import { deploymentOrigin } from '../../toolkit/checks/deployment.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'delivery-tests-'));
test.after(() => rmSync(temp, { recursive: true, force: true }));

test('public initialization rejects operational records and never overwrites directories', () => {
  assert.throws(() =>
    validatePublicInput({ password: 'synthetic-private-value' }),
  );
  assert.throws(() =>
    validatePublicInput({ business: { name: 'Cedar', owner: 'private' } }),
  );
  assert.throws(() => validatePublicInput({ package: 'enterprise' }));
  assert.throws(() =>
    validatePublicInput({
      business: { name: 'password=synthetic-sensitive-value' },
    }),
  );
  assert.throws(() => initializeProject(root, root, {}, true));
  assert.throws(() => initializeProject(root, temp, {}));
  const out = join(temp, 'dry-run');
  assert.equal(
    initializeProject(root, out, { package: 'starter' }, true).created,
    false,
  );
  assert.equal(existsSync(out), false);
});

test(
  'two clients initialize and build both packages without copying accounts, Git or dependencies',
  { timeout: 180000 },
  () => {
    const astroPackage = import.meta.resolve('astro/package.json');
    const bin = JSON.parse(readFileSync(fileURLToPath(astroPackage), 'utf8'))
      .bin.astro;
    const astro = fileURLToPath(new URL(bin, astroPackage));
    for (const [client, name] of [
      ['cedar', 'Cedar Grove'],
      ['harbor', 'Harbor Home'],
    ])
      for (const pkg of ['starter', 'business']) {
        const out = join(temp, client + '-' + pkg);
        initializeProject(root, out, {
          package: pkg,
          contact: client === 'harbor' ? 'direct' : 'form',
          business: {
            name,
            email: 'office@example.com',
            branding: { tagline: 'Room for everyday life.' },
          },
        });
        assert.equal(existsSync(join(out, '.git')), false);
        assert.equal(existsSync(join(out, 'node_modules')), false);
        assert.equal(existsSync(join(out, '.delivery')), false);
        assert.match(
          readFileSync(join(out, 'src/config/business.ts'), 'utf8'),
          new RegExp(name),
        );
        assert.match(
          readFileSync(join(out, 'src/config/business.ts'), 'utf8'),
          /isDemo:\s*true/,
        );
        const env = readFileSync(join(out, '.env.local'), 'utf8');
        assert.match(env, /ALLOW_INDEXING=false/);
        assert.match(env, new RegExp('WEBSITE_PACKAGE=' + pkg));
        assert.match(env, /PUBLIC_FORMSPREE_FORM_ID=\n/);
        const packageJson = JSON.parse(
          readFileSync(join(out, 'package.json'), 'utf8'),
        );
        const lock = JSON.parse(
          readFileSync(join(out, 'package-lock.json'), 'utf8'),
        );
        assert.equal(lock.name, packageJson.name);
        assert.equal(lock.packages[''].name, packageJson.name);
        // Dependency reuse only inside this disposable test fixture, never by init.
        symlinkSync(
          join(root, 'node_modules'),
          join(out, 'node_modules'),
          'junction',
        );
        const result = spawnSync(process.execPath, [astro, 'build'], {
          cwd: out,
          encoding: 'utf8',
          timeout: 30000,
          env: {
            ...process.env,
            ASTRO_TELEMETRY_DISABLED: '1',
            WEBSITE_PACKAGE: pkg,
            SITE_URL: '',
            ALLOW_INDEXING: 'false',
            PUBLIC_FORMSPREE_FORM_ID: '',
            PUBLIC_TURNSTILE_SITE_KEY: '',
          },
        });
        assert.equal(result.status, 0, 'Initialized public project must build');
        assert.equal(
          existsSync(join(out, 'dist/about/index.html')),
          pkg === 'business',
        );
        assert.equal(
          existsSync(join(out, 'dist/gallery/index.html')),
          pkg === 'business',
        );
        assert.equal(
          readFileSync(join(out, 'dist/robots.txt'), 'utf8'),
          'User-agent: *\nDisallow: /\n',
        );
        assert.equal(existsSync(join(out, 'dist/sitemap.xml')), false);
        assert.equal(
          /<form\s/.test(
            readFileSync(join(out, 'dist/contact/index.html'), 'utf8'),
          ),
          client !== 'harbor',
        );
      }
  },
);

test('JSON-LD uses approved public facts, omits demo and refuses an invented address', () => {
  const live = { ...business, isDemo: false };
  assert.equal(
    organizationSchema(
      business,
      new URL('https://example.com'),
      structuredData,
    ),
    undefined,
  );
  assert.equal(organizationSchema(live, undefined, structuredData), undefined);
  const schema = organizationSchema(
    live,
    new URL('https://example.com'),
    structuredData,
  );
  assert.equal(schema['@type'], 'Organization');
  assert.equal(schema.address, undefined);
  assert.equal(schema.aggregateRating, undefined);
  assert.equal(schema.openingHours, undefined);
  assert.throws(() =>
    organizationSchema(live, new URL('https://example.com'), {
      ...structuredData,
      type: 'LocalBusiness',
    }),
  );
  const hostile = serializeSchema({
    name: '</script><script>alert(1)</script>',
  });
  assert.equal(hostile.includes('</script>'), false);
  assert.equal(JSON.parse(hostile).name, '</script><script>alert(1)</script>');
});

test('links distinguish local anchors from external destinations and unsafe URLs', () => {
  assert.deepEqual(resolveInternal('/contact/#form', 'https://example.com/'), {
    path: '/contact/',
    hash: 'form',
  });
  assert.equal(
    resolveInternal('https://instagram.com/example', 'https://example.com/'),
    undefined,
  );
  assert.equal(
    resolveInternal('mailto:office@example.com', 'https://example.com/'),
    undefined,
  );
  assert.equal(
    resolveInternal('javascript:alert(1)', 'https://example.com/'),
    null,
  );
  assert.equal(resolveInternal('/#%ZZ', 'https://example.com/'), null);
});

test('handover and security reports omit private config and scanner match fields', () => {
  const privateValue = 'synthetic-private-do-not-render';
  const document = handoverDocument({
    business,
    websitePackage: 'starter',
    navigation: [{ href: '/' }],
    privacy: { enabled: false },
    environment: { PRIVATE_TOKEN: privateValue },
    operations: { password: privateValue },
  });
  assert.equal(document.includes(privateValue), false);
  assert.match(document, /Client controls MFA/);
  const results = sanitizedFindings([
    {
      RuleID: 'fixture',
      File: 'src/example.ts',
      StartLine: 4,
      Secret: privateValue,
      Match: privateValue,
      Commit: 'a'.repeat(40),
    },
  ]);
  assert.equal(JSON.stringify(results).includes(privateValue), false);
  assert.equal(results[0].file, 'src/example.ts');
});

test('live verification refuses credential URLs and private literal targets', () => {
  for (const value of [
    'http://example.com',
    'https://localhost',
    'https://127.0.0.1',
    'https://10.0.0.1',
    'https://example.com/path',
    'https://user:pass@example.com',
  ])
    assert.throws(() => deploymentOrigin(value));
  assert.equal(
    deploymentOrigin('https://example.com').origin,
    'https://example.com',
  );
  assert.equal(median([80, 95, 90]), 90);
  assert.equal(median([80, 90]), 85);
});

test('CLI failures do not echo unrecognized input values', () => {
  const sentinel = 'synthetic-private-do-not-print';
  const result = spawnSync(
    process.execPath,
    ['toolkit/cli.mjs', 'init', '--password', sentinel],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(result.status, 1);
  assert.equal((result.stdout + result.stderr).includes(sentinel), false);
});

test('initialization rejects source symlinks and cleans staging without creating the destination', () => {
  const { mkdirSync, writeFileSync, readdirSync } = fixtureFs;
  const source = join(temp, 'symlink-source'),
    out = join(temp, 'symlink-destination');
  mkdirSync(join(source, 'src'), { recursive: true });
  mkdirSync(join(source, 'outside-directory'));
  writeFileSync(
    join(source, 'outside-directory', 'not-public.txt'),
    'Synthetic outside-source content',
  );
  symlinkSync(
    join(source, 'outside-directory'),
    join(source, 'src', 'private-link'),
    'junction',
  );
  assert.throws(() => initializeProject(source, out, {}));
  assert.equal(existsSync(out), false);
  assert.equal(
    readdirSync(temp).some((name) => name.startsWith('.delivery-init-')),
    false,
  );
});
