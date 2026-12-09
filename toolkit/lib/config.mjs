import { createServer, loadEnv } from 'vite';

/** Resolve existing public modules; never load operational records. */
export async function loadConfiguration(root) {
  const names = [
    'SITE_URL',
    'ALLOW_INDEXING',
    'PUBLIC_FORMSPREE_FORM_ID',
    'PUBLIC_TURNSTILE_SITE_KEY',
    'WEBSITE_PACKAGE',
  ];
  const loaded = loadEnv('production', root, names);
  const env = Object.fromEntries(
    names.map((name) => [name, loaded[name] || '']),
  );
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const load = (name) => server.ssrLoadModule(`/src/config/${name}.ts`);
    const business = (await load('business')).business;
    const home = await load('pageContent');
    const service = await load('serviceContent');
    const contact = await load('contactContent');
    const site = (await load('siteContent')).siteContent;
    const metadata = (await load('pageMetadata')).pageMetadata;
    const privacy = (await load('privacy')).privacy;
    const schema = (await load('structuredData')).structuredData;
    const contactMode = (await load('website')).website.contact;
    const packageName = env.WEBSITE_PACKAGE?.trim() || 'business';
    if (!['starter', 'business'].includes(packageName))
      throw new Error('Invalid website package');
    const navigation = (await load('navigation')).navigationFor(packageName);
    const gallery =
      packageName === 'business' ? await load('gallery') : undefined;
    // Ignore disabled-page copy and conditional demo-only banners on a real client site.
    const { demoBanner, footerNotice, footer, ...shared } = site;
    const { demoInformation, ...publicFooter } = footer;
    const {
      configuredDescription,
      offlineDescription,
      directDescription,
      ...contactShared
    } = contact.contactContent;
    const contactDescription =
      contactMode === 'direct'
        ? directDescription
        : env.PUBLIC_FORMSPREE_FORM_ID && env.PUBLIC_TURNSTILE_SITE_KEY
          ? configuredDescription
          : offlineDescription;
    const content = {
      home: home.homeContent,
      services: service.servicesPageContent,
      serviceLabels: service.serviceLabels,
      contact: { ...contactShared, description: contactDescription },
      ...(contactMode === 'form'
        ? { form: contact.formContent, messages: contact.formMessages }
        : {}),
      shared,
      footer: publicFooter,
      ...(business.isDemo ? { demoBanner, footerNotice, demoInformation } : {}),
      ...(gallery
        ? {
            about: home.aboutContent,
            philosophy: service.philosophy,
            gallery: gallery.galleryContent,
          }
        : {}),
    };
    return {
      business,
      contactMode,
      websitePackage: packageName,
      navigation,
      metadata,
      hero: home.homeContent,
      services: service.services,
      content,
      gallery: gallery?.galleryImages || [],
      privacy,
      schema,
      environment: env,
    };
  } finally {
    await server.close();
  }
}
