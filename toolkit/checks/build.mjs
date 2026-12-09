import { spawnSync } from 'node:child_process';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enabledPages } from './configuration.mjs';
import {
  robotsText,
  sitemapXml,
  indexingAllowed,
  parseSiteUrl,
} from '../../src/config/seo.mjs';
import { issue } from '../lib/report.mjs';

export async function buildProject(root, config) {
  const astroPackage = import.meta.resolve('astro/package.json');
  const pkg = JSON.parse(await readFile(fileURLToPath(astroPackage), 'utf8'));
  const binary = resolve(dirname(fileURLToPath(astroPackage)), pkg.bin.astro);
  const directory = resolve(root, '.delivery/build');
  const sha = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  });
  const state = spawnSync(
    'git',
    ['status', '--porcelain', '--untracked-files=normal'],
    { cwd: root, encoding: 'utf8' },
  );
  const clean = state.status === 0 && !state.stdout.trim();
  const releaseId =
    clean && /^[a-f0-9]{40}$/i.test(sha.stdout?.trim() || '')
      ? sha.stdout.trim()
      : '';
  const result = spawnSync(
    process.execPath,
    [binary, 'build', '--outDir', directory],
    {
      cwd: root,
      encoding: 'utf8',
      timeout: 180000,
      env: {
        ...process.env,
        ...config.environment,
        ASTRO_TELEMETRY_DISABLED: '1',
        DELIVERY_RELEASE_ID: releaseId,
        CF_PAGES_COMMIT_SHA: '',
      },
      maxBuffer: 10 * 1024 * 1024,
    },
  );
  // Do not print arbitrary build output: loader exceptions may contain config values.
  return {
    directory,
    releaseId,
    issues:
      result.status === 0
        ? []
        : [
            issue(
              'error',
              'build',
              'Production build failed. Run npm run build in a trusted local terminal to diagnose; child output was suppressed.',
            ),
          ],
  };
}
export async function artifactIssues(directory, config) {
  const issues = [];
  const files = (await readdir(directory, { recursive: true }))
    .map(String)
    .map((p) => p.replaceAll('\\', '/'));
  const html = files.filter((p) => p.endsWith('.html')).sort();
  const expected = [
    '404.html',
    ...enabledPages(config).map((p) =>
      p.path === '/' ? 'index.html' : p.path.slice(1) + 'index.html',
    ),
  ].sort();
  if (JSON.stringify(html) !== JSON.stringify(expected))
    issues.push(
      issue(
        'error',
        'build.routes',
        'Built HTML does not match the enabled page registry; remove stale or disabled outputs.',
      ),
    );
  const sensitive =
    /(^|\/)(?:\.env(?:\.|$)|\.git(?:\/|$)|node_modules\/|\.delivery\/|.*operations.*\.json$|credentials\.json$)|\.(?:pem|key|pfx|p12|har|log)$/i;
  if (
    (await Promise.all(files.map((p) => lstat(resolve(directory, p))))).some(
      (info) => info.isSymbolicLink(),
    )
  )
    issues.push(
      issue(
        'error',
        'build.symlinks',
        'Do not deploy symlinks to private or external files.',
      ),
    );
  if (files.some((p) => sensitive.test(p)))
    issues.push(
      issue(
        'error',
        'build.privateFiles',
        'Remove private, operational or diagnostic material from deployed output.',
      ),
    );
  const site = parseSiteUrl(config.environment.SITE_URL);
  const indexed = indexingAllowed(
    site,
    config.environment.ALLOW_INDEXING,
    config.business.isDemo,
  );
  const robots = await readFile(resolve(directory, 'robots.txt'), 'utf8').catch(
    () => '',
  );
  if (robots !== robotsText(site, indexed))
    issues.push(
      issue(
        'error',
        'build.robots',
        'robots.txt does not match the approved indexing configuration.',
      ),
    );
  const sitemap = await readFile(
    resolve(directory, 'sitemap.xml'),
    'utf8',
  ).catch(() => undefined);
  const sitemapRoutes = enabledPages(config)
    .filter((p) => !p.noIndex)
    .map((p) => p.path);
  if (
    indexed
      ? sitemap !== sitemapXml(site, sitemapRoutes)
      : sitemap !== undefined
  )
    issues.push(
      issue(
        'error',
        'build.sitemap',
        'Sitemap URLs or presence do not match enabled, indexable pages.',
      ),
    );
  return issues;
}
