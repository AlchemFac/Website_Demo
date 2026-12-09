import {
  parseSiteUrl,
  robotsText,
  sitemapXml,
  indexingAllowed,
} from '../../src/config/seo.mjs';
import { enabledPages } from './configuration.mjs';
import { launchBrowser, inspectDocument } from '../lib/browser.mjs';
import { issue } from '../lib/report.mjs';

export function deploymentOrigin(value) {
  const url = parseSiteUrl(value);
  if (
    !url ||
    /^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|\[.*\])/.test(
      url.hostname,
    ) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(url.hostname)
  )
    throw new Error('Use an approved public HTTPS origin');
  return url;
}
export async function verifyDeployment(
  config,
  value,
  profile,
  expectedReleaseId,
  request = fetch,
) {
  const site = deploymentOrigin(value),
    issues = [];
  const get = async (path) => {
    const response = await request(new URL(path, site), {
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      method: 'GET',
    });
    return response;
  };
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.route('**/*', (r) => r.abort());
    const indexed =
      profile === 'release' &&
      indexingAllowed(
        config.environment.SITE_URL,
        config.environment.ALLOW_INDEXING,
        config.business.isDemo,
      );
    for (const entry of enabledPages(config)) {
      const response = await get(entry.path);
      if (
        response.status !== 200 ||
        !(response.headers.get('content-type') || '').includes('text/html')
      ) {
        issues.push(
          issue(
            'error',
            'deployment.page',
            'An expected page did not return HTML with HTTP 200 on the supplied origin. Check redirects and domain activation.',
          ),
        );
        continue;
      }
      const html = await response.text();
      if (html.length > 5 * 1024 * 1024) {
        issues.push(
          issue(
            'error',
            'deployment.size',
            'Unexpectedly large page response.',
          ),
        );
        continue;
      }
      const doc = await inspectDocument(page, html);
      if (
        !doc.title ||
        !doc.description ||
        (entry.metadata?.description &&
          doc.description !== entry.metadata.description)
      )
        issues.push(
          issue(
            'error',
            'deployment.metadata',
            'Live metadata is missing or differs from the local approved configuration.',
          ),
        );
      const indexPage = indexed && !entry.noIndex;
      if (doc.robots !== (indexPage ? 'index, follow' : 'noindex, nofollow'))
        issues.push(
          issue(
            'error',
            'deployment.indexing',
            'Live robots metadata differs from the requested profile.',
          ),
        );
      if (
        entry.metadata?.title &&
        doc.title !==
          `${entry.metadata.title} | ${config.business.name}${config.business.isDemo ? ' — Demo' : ''}`
      )
        issues.push(
          issue(
            'error',
            'deployment.title',
            'Live page title differs from the approved page metadata.',
          ),
        );
      const canonical =
        !entry.noIndex && config.environment.SITE_URL
          ? new URL(entry.path, config.environment.SITE_URL).href
          : '';
      if (doc.canonical !== canonical)
        issues.push(
          issue(
            'error',
            'deployment.canonical',
            'Live canonical metadata differs from the approved origin.',
          ),
        );
      for (const asset of doc.assets) {
        let url;
        try {
          url = new URL(asset, site);
        } catch {
          continue;
        }
        if (
          url.origin === site.origin &&
          (await get(url.pathname)).status !== 200
        )
          issues.push(
            issue(
              'error',
              'deployment.asset',
              'A same-site script, image or stylesheet did not return HTTP 200.',
            ),
          );
        if (url.protocol === 'http:')
          issues.push(
            issue(
              'error',
              'deployment.mixedContent',
              'A live asset uses insecure HTTP.',
            ),
          );
      }
    }
    if ((await get('/__delivery_missing_page__/')).status !== 404)
      issues.push(
        issue(
          'error',
          'deployment.404',
          'A missing URL does not return HTTP 404.',
        ),
      );
    const robots = await get('/robots.txt');
    if (
      robots.status !== 200 ||
      (await robots.text()) !== robotsText(site, indexed)
    )
      issues.push(
        issue(
          'error',
          'deployment.robots',
          'Live robots.txt does not match the requested origin and indexing profile.',
        ),
      );
    const sitemap = await get('/sitemap.xml');
    if (indexed) {
      const expected = sitemapXml(
        site,
        enabledPages(config)
          .filter((p) => !p.noIndex)
          .map((p) => p.path),
      );
      if (sitemap.status !== 200 || (await sitemap.text()) !== expected)
        issues.push(
          issue(
            'error',
            'deployment.sitemap',
            'Live sitemap differs from enabled canonical routes.',
          ),
        );
    } else if (sitemap.status !== 404)
      issues.push(
        issue(
          'error',
          'deployment.sitemap',
          'A non-indexable deployment must not expose a stale sitemap.',
        ),
      );
    if (expectedReleaseId) {
      const response = await get('/delivery-release.json');
      let data;
      try {
        data = await response.json();
      } catch {
        data = {};
      }
      if (response.status !== 200 || data.releaseId !== expectedReleaseId)
        issues.push(
          issue(
            'error',
            'deployment.release',
            'Live release identifier differs from the expected build.',
          ),
        );
    } else
      issues.push(
        issue(
          'manual',
          'deployment.release',
          'Build identity was not verified. Supply the approved public release identifier.',
        ),
      );
    // HTTP is read only, redirects are not followed and never sent credentials.
    const plain = new URL(site);
    plain.protocol = 'http:';
    const redirect = await request(plain, {
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      method: 'GET',
    });
    let destination;
    try {
      destination = new URL(redirect.headers.get('location') || '', site);
    } catch {}
    if (
      ![301, 302, 307, 308].includes(redirect.status) ||
      destination?.protocol !== 'https:' ||
      destination?.host !== site.host
    )
      issues.push(
        issue(
          'error',
          'deployment.httpsRedirect',
          'HTTP must redirect to the approved HTTPS host. Review intentional apex/www redirects separately.',
        ),
      );
    issues.push(
      issue(
        'manual',
        'deployment.delivery',
        'No form was submitted. Confirm real inbox delivery, CAPTCHA enforcement, domain ownership and browser behavior with authorization.',
      ),
    );
    return issues;
  } finally {
    await browser.close();
  }
}
