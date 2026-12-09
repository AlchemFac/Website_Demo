import type { BusinessConfig } from '../config/business';
import type { structuredData } from '../config/structuredData';

export function organizationSchema(
  business: BusinessConfig,
  site: URL | undefined,
  settings: typeof structuredData,
): Record<string, unknown> | undefined {
  if (business.isDemo || !site || !settings.enabled) return undefined;
  if (
    settings.type === 'LocalBusiness' &&
    (!settings.publicAddress ||
      [
        'streetAddress',
        'addressLocality',
        'addressRegion',
        'postalCode',
        'addressCountry',
      ].some((field) => {
        const value =
          settings.publicAddress?.[
            field as keyof NonNullable<typeof settings.publicAddress>
          ];
        return typeof value !== 'string' || !value.trim();
      }))
  )
    throw new Error(
      'LocalBusiness requires an approved public address. Use Organization otherwise.',
    );
  return {
    '@context': 'https://schema.org',
    '@type': settings.type,
    '@id': new URL('/#organization', site).href,
    name: business.name,
    url: site.origin + '/',
    description: business.description,
    telephone: business.phone.href.replace(/^tel:/, ''),
    email: business.email,
    areaServed: [...business.serviceAreas],
    ...(business.branding.logo
      ? { logo: new URL(business.branding.logo.src, site).href }
      : {}),
    ...(settings.type === 'LocalBusiness' && settings.publicAddress
      ? { address: { '@type': 'PostalAddress', ...settings.publicAddress } }
      : {}),
  };
}
export function serializeSchema(value: Record<string, unknown>): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
