import { validateLaunch } from '../../src/lib/launch-validation.ts';
import { organizationSchema } from '../../src/lib/structured-data.ts';
import { parseSiteUrl } from '../../src/config/seo.mjs';
import policy from '../delivery.config.mjs';
import { issue } from '../lib/report.mjs';

export function configurationIssues(config, root, profile, settings = policy) {
  const issues = validateLaunch(config, root, profile !== 'release', {
    contactRequired: config.contactMode !== 'direct',
    privacyRequired: settings.privacyRequired,
  });
  if (!['demo', 'preview', 'release'].includes(profile))
    issues.push(issue('error', 'profile', 'Choose demo, preview or release.'));
  if (!['form', 'direct'].includes(config.contactMode))
    issues.push(
      issue(
        'error',
        'website.contact',
        'Choose form or direct in src/config/website.ts.',
      ),
    );
  if (profile !== 'release' && config.environment.ALLOW_INDEXING === 'true')
    issues.push(
      issue(
        'error',
        'indexing',
        'Set ALLOW_INDEXING=false for demo and preview builds.',
      ),
    );
  if (
    config.schema?.enabled &&
    config.schema.type === 'LocalBusiness' &&
    (!config.schema.publicAddress ||
      [
        'streetAddress',
        'addressLocality',
        'addressRegion',
        'postalCode',
        'addressCountry',
      ].some(
        (field) =>
          typeof config.schema.publicAddress?.[field] !== 'string' ||
          !config.schema.publicAddress[field].trim(),
      ))
  )
    issues.push(
      issue(
        'error',
        'structuredData.publicAddress',
        'Supply an approved public address or use Organization. Never infer a home address.',
      ),
    );
  try {
    organizationSchema(
      config.business,
      parseSiteUrl(config.environment.SITE_URL),
      config.schema,
    );
  } catch {
    issues.push(
      issue(
        'error',
        'structuredData',
        'Review the production origin and approved public schema facts.',
      ),
    );
  }
  issues.push(
    issue(
      'manual',
      'approval',
      'Confirm public content, privacy practices, image rights and actual email delivery with the client.',
    ),
  );
  return issues;
}
export function enabledPages(config) {
  return [
    ...config.navigation.map((p) => ({
      path: p.href,
      metadata: config.metadata[p.id],
      noIndex: false,
    })),
    ...(config.privacy.enabled
      ? [
          {
            path: '/privacy/',
            metadata: config.privacy,
            noIndex: !config.privacy.clientApproved,
          },
        ]
      : []),
  ];
}
