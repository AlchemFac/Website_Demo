/** Approved public facts only. Keep Organization for a service-area business. */
export const structuredData: {
  enabled: boolean;
  type: 'Organization' | 'LocalBusiness';
  publicAddress: null | {
    streetAddress: string;
    addressLocality: string;
    addressRegion: string;
    postalCode: string;
    addressCountry: string;
  };
} = { enabled: true, type: 'Organization', publicAddress: null };
