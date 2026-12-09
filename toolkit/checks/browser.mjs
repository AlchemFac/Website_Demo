import { externalLinkIssues } from './external-links.mjs';
import AxeBuilder from '@axe-core/playwright';
import { launchBrowser, inspectDocument } from '../lib/browser.mjs';
import { enabledPages } from './configuration.mjs';
import policy from '../delivery.config.mjs';
import { indexingAllowed } from '../../src/config/seo.mjs';
import { issue } from '../lib/report.mjs';

export function resolveInternal(href, base) {
  try {
    const url = new URL(href, base);
    if (['mailto:', 'tel:'].includes(url.protocol)) return undefined;
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null;
    if (url.origin !== new URL(base).origin) return undefined;
    return {
      path: url.pathname,
      hash: url.hash ? decodeURIComponent(url.hash.slice(1)) : '',
    };
  } catch {
    return null;
  }
}
export async function browserIssues(base, config, settings = policy) {
  const issues = [],
    browser = await launchBrowser();
  const context = await browser.newContext();
  const origin = new URL(base).origin;
  await context.route('**/*', (route) => {
    const request = route.request();
    if (
      new URL(request.url()).origin !== origin ||
      !['GET', 'HEAD'].includes(request.method())
    )
      return route.abort();
    return route.continue();
  });
  try {
    const page = await context.newPage();
    const pages = enabledPages(config),
      documents = new Map(),
      titles = new Set(),
      descriptions = new Set();
    for (const entry of pages) {
      const response = await page.goto(base + entry.path);
      if (response?.status() !== 200) {
        issues.push(
          issue(
            'error',
            'links.page',
            'An enabled page did not return HTTP 200.',
          ),
        );
        continue;
      }
      const doc = await inspectDocument(page, await response.text());
      documents.set(entry.path, doc);
      if (
        !doc.title.trim() ||
        !doc.description.trim() ||
        titles.has(doc.title) ||
        descriptions.has(doc.description)
      )
        issues.push(
          issue(
            'error',
            'metadata',
            'Enabled pages require nonempty, unique titles and descriptions.',
          ),
        );
      titles.add(doc.title);
      descriptions.add(doc.description);
      const indexed =
        !entry.noIndex &&
        indexingAllowed(
          config.environment.SITE_URL,
          config.environment.ALLOW_INDEXING,
          config.business.isDemo,
        );
      if (doc.robots !== (indexed ? 'index, follow' : 'noindex, nofollow'))
        issues.push(
          issue(
            'error',
            'metadata.robots',
            'A built page has inconsistent indexing metadata.',
          ),
        );
      const expectedCanonical =
        !entry.noIndex && config.environment.SITE_URL
          ? new URL(entry.path, config.environment.SITE_URL).href
          : '';
      if (doc.canonical !== expectedCanonical)
        issues.push(
          issue(
            'error',
            'metadata.canonical',
            'A canonical URL differs from the configured production origin.',
          ),
        );
      if (doc.ids.length !== new Set(doc.ids).size)
        issues.push(
          issue(
            'error',
            'accessibility.ids',
            'A page contains duplicate element IDs.',
          ),
        );
      for (const schema of doc.schemas) {
        try {
          const data = JSON.parse(schema);
          if (!data['@type'] || data['@context'] !== 'https://schema.org')
            throw new Error();
        } catch {
          issues.push(issue('error', 'structuredData', 'JSON-LD is invalid.'));
        }
      }
      if (
        !config.business.isDemo &&
        config.environment.SITE_URL &&
        config.schema.enabled &&
        !entry.noIndex &&
        !doc.schemas.length
      )
        issues.push(
          issue(
            'error',
            'structuredData',
            'Approved business structured data is missing.',
          ),
        );
      for (const asset of doc.assets) {
        const target = resolveInternal(asset, base + entry.path);
        if (
          target === null ||
          (target && !(await context.request.get(base + target.path)).ok())
        )
          issues.push(
            issue(
              'error',
              'assets',
              'A local image, script or stylesheet is missing.',
            ),
          );
      }
      for (const width of settings.viewports) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(base + entry.path);
        if (
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          )
        )
          issues.push(
            issue(
              'error',
              'responsive.overflow',
              `Horizontal overflow at ${width}px.`,
            ),
          );
        if ((await page.locator('h1').count()) !== 1)
          issues.push(
            issue(
              'error',
              'accessibility.heading',
              'An enabled page must contain one h1.',
            ),
          );
        const toggle = page.locator('.menu-toggle');
        if (width < 1024 && (await toggle.isVisible())) {
          await toggle.focus();
          await page.keyboard.press('Enter');
          if ((await toggle.getAttribute('aria-expanded')) !== 'true')
            issues.push(
              issue(
                'error',
                'keyboard.menu',
                'The mobile menu does not open from the keyboard.',
              ),
            );
          await page.keyboard.press('Tab');
          if (
            !(await page
              .locator('#main-navigation a')
              .first()
              .evaluate((a) => a === document.activeElement))
          )
            issues.push(
              issue(
                'error',
                'keyboard.menuFocus',
                'Tab does not reach the first mobile navigation link.',
              ),
            );
          await page.keyboard.press('Escape');
          if (
            (await toggle.getAttribute('aria-expanded')) !== 'false' ||
            !(await toggle.evaluate((a) => a === document.activeElement))
          )
            issues.push(
              issue(
                'error',
                'keyboard.menuEscape',
                'Escape must close navigation and return focus to its toggle.',
              ),
            );
        }
        if (settings.accessibilityWidths.includes(width)) {
          const results = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
            .analyze();
          for (const violation of results.violations)
            issues.push(
              issue(
                ['serious', 'critical'].includes(violation.impact)
                  ? 'error'
                  : 'warning',
                `accessibility.${violation.id}`,
                `Review ${violation.nodes.length} affected element(s) at ${width}px. No page content was copied into this report.`,
              ),
            );
        }
      }
    }
    for (const [path, doc] of documents)
      for (const href of doc.links) {
        const target = resolveInternal(href, base + path);
        if (target === null) {
          issues.push(
            issue('error', 'links.syntax', 'A link or fragment is malformed.'),
          );
          continue;
        }
        if (!target) continue; // Social/provider links are not contacted by local QA.
        const destination = documents.get(target.path);
        if (
          !destination ||
          (target.hash && !destination.ids.includes(target.hash))
        )
          issues.push(
            issue(
              'error',
              'links.destination',
              'A local link points to a missing/disabled page or fragment.',
            ),
          );
      }
    if (
      (
        await context.request.get(base + '/__delivery_missing_page__/')
      ).status() !== 404
    )
      issues.push(
        issue('error', 'links.404', 'A missing URL must return HTTP 404.'),
      );
    if (settings.externalLinks) {
      const urls = [...documents.values()]
        .flatMap((doc) => doc.links)
        .filter((value) => {
          try {
            const u = new URL(value, base);
            return (
              ['http:', 'https:'].includes(u.protocol) && u.origin !== origin
            );
          } catch {
            return false;
          }
        });
      issues.push(...(await externalLinkIssues(urls)));
    }
    issues.push(
      issue(
        'manual',
        'accessibility.review',
        'Review real devices, screen-reader output, visual contrast states, media alternatives and external destinations. Automated scans are not certification.',
      ),
    );
    return issues;
  } finally {
    await context.close();
    await browser.close();
  }
}
