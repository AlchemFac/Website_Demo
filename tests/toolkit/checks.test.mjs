import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serveBuild } from '../../toolkit/lib/server.mjs';
import { artifactIssues } from '../../toolkit/checks/build.mjs';
import { loadConfiguration } from '../../toolkit/lib/config.mjs';
import { configurationIssues } from '../../toolkit/checks/configuration.mjs';
import { verifyDeployment } from '../../toolkit/checks/deployment.mjs';
import { scanSecrets } from '../../toolkit/checks/secrets.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
test('profiles reuse the launch validator and preview blocks indexing', async () => {
  const cfg = await loadConfiguration(root);
  assert.equal(
    configurationIssues(cfg, root, 'demo').filter((i) => i.severity === 'error')
      .length,
    0,
  );
  assert.ok(
    configurationIssues(cfg, root, 'release').some(
      (i) => i.severity === 'error',
    ),
  );
  const preview = {
    ...cfg,
    environment: { ...cfg.environment, ALLOW_INDEXING: 'true' },
  };
  assert.ok(
    configurationIssues(preview, root, 'preview').some(
      (i) => i.field === 'indexing' && i.severity === 'error',
    ),
  );
  const direct = configurationIssues(
    { ...cfg, contactMode: 'direct' },
    root,
    'release',
    { privacyRequired: false },
  );
  assert.equal(
    direct.some((i) => i.field === 'contactForm'),
    false,
  );
  const partial = {
    ...cfg,
    environment: { ...cfg.environment, PUBLIC_FORMSPREE_FORM_ID: 'testform' },
  };
  assert.ok(
    configurationIssues({ ...partial, contactMode: 'direct' }, root, 'demo', {
      privacyRequired: false,
    }).some((i) => i.field === 'contactForm' && i.severity === 'error'),
  );
});
test('artifacts catch disabled pages, secret filenames and stale sitemap output', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'delivery-artifacts-'));
  const cfg = {
    business: { isDemo: true },
    navigation: [{ href: '/', id: 'home' }],
    metadata: { home: {} },
    privacy: { enabled: false },
    environment: { SITE_URL: '', ALLOW_INDEXING: 'false' },
  };
  try {
    await writeFile(join(directory, 'index.html'), '<h1>Fixture</h1>');
    await writeFile(join(directory, '404.html'), 'Not found');
    await writeFile(
      join(directory, 'robots.txt'),
      'User-agent: *\nDisallow: /\n',
    );
    assert.deepEqual(await artifactIssues(directory, cfg), []);
    await writeFile(join(directory, '.env.production'), 'SYNTHETIC=only');
    await writeFile(join(directory, 'about.html'), 'disabled');
    await writeFile(join(directory, 'sitemap.xml'), 'stale');
    const issues = await artifactIssues(directory, cfg);
    assert.ok(issues.some((i) => i.field === 'build.privateFiles'));
    assert.ok(issues.some((i) => i.field === 'build.routes'));
    assert.ok(issues.some((i) => i.field === 'build.sitemap'));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
test('static QA server returns a genuine 404 instead of an SPA fallback', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'delivery-server-'));
  await writeFile(join(directory, 'index.html'), '<h1>Fixture</h1>');
  await writeFile(join(directory, '404.html'), 'Not found');
  const server = await serveBuild(directory);
  try {
    assert.equal((await fetch(server.url + '/')).status, 200);
    assert.equal((await fetch(server.url + '/missing/')).status, 404);
    assert.equal((await fetch(server.url + '/404.html')).status, 404);
  } finally {
    await server.close();
    await rm(directory, { recursive: true, force: true });
  }
});
test('live verification uses GETs and identifies wrong release, metadata and SPA fallback', async () => {
  const cfg = {
    business: { isDemo: false },
    navigation: [{ id: 'home', href: '/' }],
    metadata: { home: { description: 'Approved description' } },
    privacy: { enabled: false },
    environment: { SITE_URL: 'https://example.com', ALLOW_INDEXING: 'true' },
  };
  const calls = [];
  const request = async (url, options) => {
    calls.push(options.method);
    if (url.protocol === 'http:')
      return new Response(null, {
        status: 301,
        headers: { location: 'https://example.com/' },
      });
    if (url.pathname === '/delivery-release.json')
      return Response.json({ releaseId: 'old' });
    if (url.pathname === '/robots.txt') return new Response('wrong');
    if (url.pathname === '/sitemap.xml') return new Response('wrong');
    return new Response(
      '<title>Wrong build</title><meta name="description" content="Wrong"><meta name="robots" content="noindex, nofollow">',
      { headers: { 'content-type': 'text/html' } },
    );
  };
  const issues = await verifyDeployment(
    cfg,
    'https://example.com',
    'release',
    'abcdef0',
    request,
  );
  for (const field of [
    'deployment.metadata',
    'deployment.indexing',
    'deployment.404',
    'deployment.robots',
    'deployment.sitemap',
    'deployment.release',
  ])
    assert.ok(
      issues.some((i) => i.field === field),
      field,
    );
  assert.ok(calls.every((method) => method === 'GET'));
});
test('missing security tooling fails explicitly instead of claiming a clean scan', async () => {
  const result = await scanSecrets(root, {
    binary: join(tmpdir(), 'nonexistent-delivery-scanner'),
  });
  assert.ok(
    result.issues.some(
      (i) => i.severity === 'error' && i.field === 'secrets.tool',
    ),
  );
});

test('scanner detection fails closed and redacts raw matched values from its report', async () => {
  const privateValue = 'synthetic-private-fixture-only';
  const { writeFileSync } = await import('node:fs');
  const result = await scanSecrets(root, {
    binary: process.execPath,
    run: (_binary, args) => {
      if (args[0] === 'version') return { status: 0, stdout: '8.24.3\n' };
      const output = args[args.indexOf('--report-path') + 1];
      writeFileSync(
        output,
        JSON.stringify([
          {
            RuleID: 'fixture-rule',
            File: 'src/fixture.ts',
            StartLine: 4,
            Secret: privateValue,
            Match: privateValue,
          },
        ]),
      );
      return { status: 1 };
    },
  });
  assert.ok(result.issues.some((i) => i.severity === 'error'));
  assert.equal(JSON.stringify(result).includes(privateValue), false);
  assert.equal(result.findings[0].line, 4);
});

test('live verifier accepts a matching HTTPS deployment without making a submission', async () => {
  const { sitemapXml } = await import('../../src/config/seo.mjs');
  const site = new URL('https://example.com');
  const cfg = {
    business: { isDemo: false },
    navigation: [{ id: 'home', href: '/' }],
    metadata: { home: { description: 'Approved description' } },
    privacy: { enabled: false },
    environment: { SITE_URL: site.href, ALLOW_INDEXING: 'true' },
  };
  const calls = [];
  const request = async (url, options) => {
    calls.push(options.method);
    if (url.protocol === 'http:')
      return new Response(null, {
        status: 301,
        headers: { location: site.href },
      });
    if (url.pathname === '/delivery-release.json')
      return Response.json({ releaseId: 'abcdef0' });
    if (url.pathname === '/robots.txt')
      return new Response(
        'User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml\n',
      );
    if (url.pathname === '/sitemap.xml')
      return new Response(sitemapXml(site, ['/']));
    if (url.pathname !== '/') return new Response('Not found', { status: 404 });
    return new Response(
      '<title>Approved</title><meta name="description" content="Approved description"><meta name="robots" content="index, follow"><link rel="canonical" href="https://example.com/">',
      { headers: { 'content-type': 'text/html' } },
    );
  };
  const issues = await verifyDeployment(
    cfg,
    site.href,
    'release',
    'abcdef0',
    request,
  );
  assert.equal(issues.filter((i) => i.severity === 'error').length, 0);
  assert.ok(issues.some((i) => i.severity === 'manual'));
  assert.ok(calls.every((method) => method === 'GET'));
});

test('external links distinguish broken destinations from login walls and avoid query data', async () => {
  const { externalLinkIssues } =
    await import('../../toolkit/checks/external-links.mjs');
  const calls = [];
  const result = await externalLinkIssues(
    [
      'https://example.com/missing',
      'https://example.org/login',
      'https://example.net/?private=value',
      'https://127.0.0.1/private',
      'https://example.com/good',
    ],
    async (url, options) => {
      calls.push({ url: String(url), method: options.method });
      return new Response(null, {
        status:
          url.pathname === '/missing'
            ? 404
            : url.pathname === '/login'
              ? 403
              : 200,
      });
    },
  );
  assert.ok(result.some((i) => i.severity === 'error'));
  assert.ok(result.some((i) => i.severity === 'manual'));
  assert.equal(calls.length, 3);
  assert.ok(
    calls.every((c) => c.method === 'HEAD' && !c.url.includes('private')),
  );
});

test('disabled structured data does not require an address, while enabled LocalBusiness does', async () => {
  const cfg = await loadConfiguration(root);
  const schema = {
    ...cfg.schema,
    type: 'LocalBusiness',
    publicAddress: null,
    enabled: false,
  };
  assert.equal(
    configurationIssues({ ...cfg, schema }, root, 'demo').some(
      (i) => i.field === 'structuredData.publicAddress',
    ),
    false,
  );
  assert.ok(
    configurationIssues(
      { ...cfg, schema: { ...schema, enabled: true } },
      root,
      'demo',
    ).some((i) => i.field === 'structuredData.publicAddress'),
  );
});
