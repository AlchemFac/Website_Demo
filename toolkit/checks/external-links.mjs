import { deploymentOrigin } from './deployment.mjs';
import { issue } from '../lib/report.mjs';

/** Opt-in public HEAD requests only; no cookies, auth headers or referrers. */
export async function externalLinkIssues(values, request = fetch) {
  const urls = [...new Set(values)].slice(0, 32),
    issues = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < urls.length) {
      const index = cursor++,
        value = urls[index],
        field = `externalLinks[${index}]`;
      let url;
      try {
        url = new URL(value);
        if (!['http:', 'https:'].includes(url.protocol)) continue;
        deploymentOrigin(url.origin);
        if (url.search || url.hash) {
          issues.push(
            issue(
              'manual',
              field,
              'Review this external URL manually; query/fragment data was not sent.',
            ),
          );
          continue;
        }
      } catch {
        issues.push(
          issue(
            'warning',
            field,
            'Review this external URL manually; only public, credential-free HTTPS links are contacted.',
          ),
        );
        continue;
      }
      try {
        for (let hop = 0; hop < 4; hop++) {
          const response = await request(url, {
            method: 'HEAD',
            redirect: 'manual',
            signal: AbortSignal.timeout(8000),
          });
          if ([301, 302, 303, 307, 308].includes(response.status)) {
            const next = new URL(response.headers.get('location') || '', url);
            deploymentOrigin(next.origin);
            if (
              next.search ||
              next.hash ||
              next.username ||
              next.password ||
              hop === 3
            )
              throw new Error('Redirect needs review');
            url = next;
            continue;
          }
          if ([404, 410].includes(response.status))
            issues.push(
              issue(
                'error',
                field,
                'The external destination returned HTTP 404/410. Confirm or replace it.',
              ),
            );
          else if ([401, 403, 405, 429].includes(response.status))
            issues.push(
              issue(
                'manual',
                field,
                'The destination requires login, blocks HEAD requests or rate-limits checks. This is not proof of a broken link.',
              ),
            );
          else if (!response.ok)
            issues.push(
              issue(
                'warning',
                field,
                'The external destination returned an unsuccessful response; retry or review manually.',
              ),
            );
          break;
        }
      } catch {
        issues.push(
          issue(
            'manual',
            field,
            'The external destination could not be verified safely within the timeout/redirect limits.',
          ),
        );
      }
    }
  };
  await Promise.all([worker(), worker()]);
  if (values.length > 32)
    issues.push(
      issue(
        'manual',
        'externalLinks.limit',
        'Only the first 32 distinct destinations are checked per run. Review the remaining links manually.',
      ),
    );
  return issues;
}
