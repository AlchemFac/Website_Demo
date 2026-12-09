import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { assertPublicText } from '../lib/public-input.mjs';
const text = (value) =>
  assertPublicText(String(value))
    .replace(/[\r\n]/g, ' ')
    .replace(/[\\`*_{}\[\]<>]/g, '');
export function handoverDocument(config) {
  // Deliberate allowlist: never serialize the environment, provider identifiers or
  // arbitrary configuration objects. Account records are not accepted as input.
  return `# ${text(config.business.name)} — website guide

${config.business.isDemo ? 'Demonstration project. This is not an approved client launch.' : 'Public website content guide. Complete the operational checks separately.'}

## Public contact and scope

Email: ${text(config.business.email)}
Phone: ${text(config.business.phone.display)}
Package: ${text(config.websitePackage)}
Pages: ${config.navigation.map((p) => text(p.href)).join(', ')}

## Editing and local use

Use Node 24 and run npm ci, then npm run dev.
Edit src/config/business.ts for public identity, contacts, hours and branding;
pageContent.ts for page copy; serviceContent.ts for offerings; gallery.ts for
permission-cleared images; pageMetadata.ts for SEO; privacy.ts for approved practices.
Keep image credits and alt text. Changes require a production build.

## Build and hosting

Run npm run verify and npm run delivery:check -- --profile release.
Cloudflare Pages: repository root, npm run build, output dist, production branch main.
Do not deploy .delivery, test fixtures or private operational records.
Git pushes can deploy automatically; use the agreed review and release process.

## Public environment settings

SITE_URL: approved root HTTPS origin.
ALLOW_INDEXING: true only for an approved indexed release.
PUBLIC_FORMSPREE_FORM_ID and PUBLIC_TURNSTILE_SITE_KEY: configure together if using the form.
${config.privacy.enabled ? 'Privacy page is enabled.' : 'Privacy page is disabled; review the client’s actual requirements.'}
The Turnstile private secret stays in Formspree. Do not put secrets in source,
this guide, screenshots, tickets or generated reports. These settings do not create a mailbox.

## Provider and live checks

Use client-owned Formspree/Turnstile accounts and a verified recipient.
Confirm hostnames, spam checks and an authorized test email including reply-to.
Provider acceptance is not proof of delivery or a booking.
Run delivery:verify-live against the approved origin and expected release identifier.
Review mobile devices, keyboard/screen reader behavior, media rights and privacy practices manually.

## Backup and recovery

Keep an independent source/media backup and approved licensing records.
Record the known-good commit and deployment identifier separately.
An authorized owner can restore a known-good Pages deployment, then revert/fix
source through a reviewed PR. A rollback does not undo DNS or provider settings.
Test a clean clone, npm ci and npm run build before a planned restoration.

## Private handover checklist — keep completion records outside the repository

- [ ] Client can independently access GitHub, hosting, registrar/DNS and mailbox.
- [ ] Client controls MFA, recovery methods, billing and renewals.
- [ ] Formspree/Turnstile ownership, recipient and delivery are verified.
- [ ] Maintenance responsibility, backups, rollback and support are agreed.
- [ ] Content, image rights and privacy practices are approved.

Never record passwords, private keys, tokens or recovery codes in documentation.
This generated guide does not certify legal compliance or complete a transfer.
`;
}
export async function generateHandover(root, config) {
  const directory = resolve(root, '.delivery/handover');
  await mkdir(directory, { recursive: true });
  await writeFile(
    resolve(directory, 'CLIENT_GUIDE.md'),
    handoverDocument(config),
  );
  return directory;
}
