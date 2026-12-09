import {
  cpSync,
  existsSync,
  lstatSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  mkdtempSync,
} from 'node:fs';
import { resolve, join, dirname, basename, sep } from 'node:path';
import ts from 'typescript';
import { assertPublicText } from './public-input.mjs';

const colors = Object.fromEntries(
  [
    'primary',
    'primaryHover',
    'background',
    'text',
    'accent',
    'surface',
    'muted',
    'border',
    'onPrimary',
    'captionSurface',
    'imagePlaceholder',
  ].map((k) => [k, 'string']),
);
const metadata = { title: 'string', description: 'string' };
const shape = {
  package: 'package',
  contact: 'contact',
  business: {
    name: 'string',
    description: 'string',
    email: 'string',
    phone: { display: 'string', href: 'string' },
    serviceAreas: ['string'],
    hours: [{ days: 'string', hours: 'string' }],
    branding: { tagline: 'string', colors },
  },
  metadata: Object.fromEntries(
    ['home', 'services', 'about', 'gallery', 'contact', 'notFound'].map((k) => [
      k,
      metadata,
    ]),
  ),
};
export function validatePublicInput(value, schema = shape) {
  if (schema === 'string') {
    if (typeof value !== 'string' || !value.trim())
      throw new Error('Invalid public input');
    assertPublicText(value);
    return;
  }
  if (schema === 'contact') {
    if (!['form', 'direct'].includes(value))
      throw new Error('Invalid contact mode');
    return;
  }
  if (schema === 'package') {
    if (!['starter', 'business'].includes(value))
      throw new Error('Invalid package');
    return;
  }
  if (Array.isArray(schema)) {
    if (!Array.isArray(value) || !value.length)
      throw new Error('Invalid public list');
    for (const v of value) validatePublicInput(v, schema[0]);
    return;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid public object');
  for (const [key, v] of Object.entries(value)) {
    if (!Object.hasOwn(schema, key))
      throw new Error(
        'Unknown input field; only documented public fields are allowed',
      );
    validatePublicInput(v, schema[key]);
  }
}
function unwrap(node) {
  while (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node)
  )
    node = node.expression;
  return node;
}
export function setExportValue(source, name, keys, value) {
  const ast = ts.createSourceFile(
    'config.ts',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  let node;
  function find(child) {
    if (ts.isVariableDeclaration(child) && child.name.getText(ast) === name)
      node = child.initializer;
    else ts.forEachChild(child, find);
  }
  find(ast);
  if (!node) throw new Error('Expected configuration export');
  for (const key of keys) {
    node = unwrap(node);
    if (!ts.isObjectLiteralExpression(node))
      throw new Error('Expected configuration object');
    const property = node.properties.find(
      (p) =>
        ts.isPropertyAssignment(p) &&
        p.name.getText(ast).replace(/^['"]|['"]$/g, '') === key,
    );
    if (!property) throw new Error('Expected configuration field');
    node = property.initializer;
  }
  return (
    source.slice(0, node.getStart(ast)) +
    JSON.stringify(value, null, 2) +
    source.slice(node.end)
  );
}
function patchLeaves(source, variable, object, prefix = []) {
  for (const [key, value] of Object.entries(object)) {
    if (value && typeof value === 'object' && !Array.isArray(value))
      source = patchLeaves(source, variable, value, [...prefix, key]);
    else source = setExportValue(source, variable, [...prefix, key], value);
  }
  return source;
}
const allowed = [
  'src',
  'public',
  'scripts',
  'tests',
  'toolkit',
  'docs',
  '.github',
  'package.json',
  'package-lock.json',
  'astro.config.mjs',
  'tsconfig.json',
  'README.md',
  'CLIENT_SETUP.md',
  '.env.example',
  '.gitignore',
  '.nvmrc',
  '.prettierignore',
  '.prettierrc.json',
  'playwright.config.ts',
  'playwright.packages.config.ts',
  'playwright.submission.config.ts',
  '.gitleaks.toml',
];
function copyAllowed(source, target) {
  const filter = (path) => {
    const name = basename(path);
    if (lstatSync(path).isSymbolicLink())
      throw new Error('Source symlinks are not copied');
    return !(
      /^(?:\.git|\.delivery|node_modules|dist|ops|private|backups)$/.test(
        name,
      ) ||
      (/^\.env(?:\.|$)/.test(name) && name !== '.env.example') ||
      /^(?:\.dev\.vars|credentials|service-account)/.test(name) ||
      /\.(?:pem|key|p12|pfx|har|log|bak|backup|sql|sqlite|db|zip)$/i.test(name)
    );
  };
  for (const name of allowed)
    if (existsSync(join(source, name)))
      cpSync(join(source, name), join(target, name), {
        recursive: true,
        filter,
      });
}
export function initializeProject(
  source,
  destination,
  input = {},
  dryRun = false,
) {
  validatePublicInput(input);
  source = resolve(source);
  destination = resolve(destination);
  if (
    destination === source ||
    destination.startsWith(source + sep) ||
    source.startsWith(destination + sep) ||
    existsSync(destination)
  )
    throw new Error('Choose a new directory outside the source project');
  if (!existsSync(dirname(destination)))
    throw new Error('Create the destination parent directory first');
  if (dryRun) return { created: false, package: input.package || 'business' };
  const staging = mkdtempSync(join(dirname(destination), '.delivery-init-'));
  try {
    copyAllowed(source, staging);
    const businessFile = join(staging, 'src/config/business.ts');
    let business = readFileSync(businessFile, 'utf8');
    business = patchLeaves(business, 'business', input.business || {});
    business = setExportValue(business, 'business', ['isDemo'], true);
    writeFileSync(businessFile, business);
    if (input.metadata) {
      const file = join(staging, 'src/config/pageMetadata.ts');
      writeFileSync(
        file,
        patchLeaves(readFileSync(file, 'utf8'), 'pageMetadata', input.metadata),
      );
    }
    if (input.contact) {
      const file = join(staging, 'src/config/website.ts');
      writeFileSync(
        file,
        setExportValue(
          readFileSync(file, 'utf8'),
          'website',
          ['contact'],
          input.contact,
        ),
      );
    }
    const privacyFile = join(staging, 'src/config/privacy.ts');
    let privacy = readFileSync(privacyFile, 'utf8');
    privacy = setExportValue(privacy, 'privacy', ['clientApproved'], false);
    writeFileSync(privacyFile, privacy);
    const packageName =
      'client-' +
      (input.business?.name || 'website')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    for (const file of ['package.json', 'package-lock.json']) {
      const path = join(staging, file),
        data = JSON.parse(readFileSync(path, 'utf8'));
      data.name = packageName;
      if (data.packages?.['']) data.packages[''].name = packageName;
      writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
    }
    // Generated from safe defaults, never copied from the source environment.
    writeFileSync(
      join(staging, '.env.local'),
      `SITE_URL=\nALLOW_INDEXING=false\nWEBSITE_PACKAGE=${input.package || 'business'}\nPUBLIC_FORMSPREE_FORM_ID=\nPUBLIC_TURNSTILE_SITE_KEY=\n`,
    );
    if (existsSync(destination)) throw new Error('Destination already exists');
    renameSync(staging, destination);
    return { created: true, package: input.package || 'business' };
  } finally {
    if (existsSync(staging)) rmSync(staging, { recursive: true, force: true });
  }
}
