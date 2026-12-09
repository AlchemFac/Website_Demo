import process from 'node:process';
import { loadConfiguration } from '../toolkit/lib/config.mjs';
import { validateLaunch } from '../src/lib/launch-validation.ts';

const demo = process.argv.includes('--demo');
if (process.argv.slice(2).some((arg) => arg !== '--demo')) {
  console.error(
    'ERROR command: Use npm run validate, or npm run validate -- --demo.',
  );
  process.exit(1);
}
try {
  const config = await loadConfiguration(process.cwd());
  const issues = validateLaunch(config, process.cwd(), demo, {
    contactRequired: config.contactMode !== 'direct',
  });
  console.log(
    demo
      ? 'Demo review — not a production launch approval.'
      : 'Production pre-launch validation (offline).',
  );
  for (const issue of issues)
    console.log(
      `${issue.severity.toUpperCase()} ${issue.field}: ${issue.message}`,
    );
  const errors = issues.filter((i) => i.severity === 'error').length;
  console.log(
    `${errors} error(s), ${issues.length - errors} warning(s). ${errors ? 'Resolve errors before launch.' : 'Automated checks passed; manual launch review remains required.'}`,
  );
  process.exitCode = errors ? 1 : 0;
} catch {
  console.error(
    'ERROR configuration: Could not load local configuration/assets. Check WEBSITE_PACKAGE, src/config imports and TypeScript syntax; run npm run check. No configuration values were printed.',
  );
  process.exitCode = 1;
}
