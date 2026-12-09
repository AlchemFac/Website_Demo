import { chromium } from '@playwright/test';
export function launchBrowser(extra = {}) {
  return chromium.launch({
    headless: true,
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    ...extra,
  });
}
/** Inspect markup without executing its scripts or requesting its resources. */
export function inspectDocument(page, html) {
  return page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    return {
      title: doc.title,
      description:
        doc
          .querySelector('meta[name="description"]')
          ?.getAttribute('content') || '',
      canonical:
        doc.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
      robots:
        doc.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
      links: [...doc.querySelectorAll('a[href]')].map((a) =>
        a.getAttribute('href'),
      ),
      ids: [...doc.querySelectorAll('[id]')].map((a) => a.id),
      assets: [
        ...doc.querySelectorAll(
          'img[src], script[src], link[rel="stylesheet"][href]',
        ),
      ]
        .map((a) => a.getAttribute('src') || a.getAttribute('href'))
        .concat(
          [...doc.querySelectorAll('[srcset]')].flatMap((a) =>
            a
              .getAttribute('srcset')
              .split(',')
              .map((v) => v.trim().split(/\s+/)[0]),
          ),
        ),
      schemas: [
        ...doc.querySelectorAll('script[type="application/ld+json"]'),
      ].map((s) => s.textContent),
    };
  }, html);
}
