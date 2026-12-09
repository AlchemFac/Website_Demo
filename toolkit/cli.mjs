#!/usr/bin/env node
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import policy from './delivery.config.mjs';
import { makeReport, printReport, saveReport, issue } from './lib/report.mjs';

const root = process.cwd(),
  [command = 'help', ...args] = process.argv.slice(2);
const allowed = {
  init: ['out', 'input', 'dry-run'],
  check: ['profile', 'package', 'external-links'],
  performance: ['profile', 'path', 'runs'],
  'verify-live': ['url', 'profile', 'release-id'],
  handover: [],
  secrets: [],
};
const options = {};
let activeProfile = 'demo',
  activePackage;
try {
  if (command === 'help' || command === '--help' || args.includes('--help')) {
    console.log(
      'Delivery toolkit: init --out NEW_DIRECTORY [--input PUBLIC_JSON] [--dry-run]; check --profile demo|preview|release [--package starter|business]; performance [--path /] [--runs 3]; verify-live --url HTTPS_ORIGIN --profile preview|release [--release-id SHA]; handover; secrets. No command deploys or submits inquiries.',
    );
  } else {
    if (!Object.hasOwn(allowed, command)) throw new Error('Unknown command');
    for (let n = 0; n < args.length; n++) {
      const key = args[n].slice(2);
      if (
        !args[n].startsWith('--') ||
        !allowed[command].includes(key) ||
        Object.hasOwn(options, key)
      )
        throw new Error('Unknown option');
      if (key === 'dry-run' || key === 'external-links') options[key] = true;
      else {
        if (!args[n + 1] || args[n + 1].startsWith('--'))
          throw new Error('Missing option');
        options[key] = args[++n];
      }
    }
    const profile =
      options.profile || (command === 'verify-live' ? 'preview' : 'demo');
    if (!['demo', 'preview', 'release'].includes(profile))
      throw new Error('Invalid profile');
    activeProfile = profile;
    if (options.package) {
      if (!['starter', 'business'].includes(options.package))
        throw new Error('Invalid package');
      process.env.WEBSITE_PACKAGE = options.package;
      activePackage = options.package;
    }
    let report;
    if (command === 'init') {
      if (!options.out) throw new Error('A new target directory is required');
      const input = options.input
        ? JSON.parse(await readFile(resolve(options.input), 'utf8'))
        : {};
      const { initializeProject } = await import('./lib/initialize.mjs');
      initializeProject(root, resolve(options.out), input, options['dry-run']);
      report = makeReport(command, profile, [
        issue(
          'manual',
          'initialization',
          options['dry-run']
            ? 'Dry run complete; no files were created.'
            : 'Created a separate project with demo/noindex defaults and blank provider identifiers. Complete public copy and approvals before release.',
        ),
      ]);
      // A dry run must not create even a report directory in the source.
    } else if (command === 'secrets') {
      const { scanSecrets } = await import('./checks/secrets.mjs');
      const result = await scanSecrets(root);
      report = {
        ...makeReport(command, profile, result.issues),
        findings: result.findings,
      };
    } else {
      const { loadConfiguration } = await import('./lib/config.mjs');
      const config = await loadConfiguration(root);
      activePackage = config.websitePackage;
      if (command === 'handover') {
        const { generateHandover } = await import('./handover/generate.mjs');
        await generateHandover(root, config);
        report = makeReport(command, profile, [
          issue(
            'manual',
            'handover',
            'Generated .delivery/handover/CLIENT_GUIDE.md from public fields only. Keep account and recovery records outside the repository.',
          ),
        ]);
      } else {
        const { configurationIssues } =
          await import('./checks/configuration.mjs');
        const issues = configurationIssues(
          command === 'verify-live'
            ? { ...config, contactMode: 'direct' }
            : config,
          root,
          profile,
        );
        if (issues.some((i) => i.severity === 'error'))
          report = makeReport(command, profile, issues);
        else if (command === 'verify-live') {
          if (!options.url || profile === 'demo')
            throw new Error(
              'Supply an approved URL and preview or release profile',
            );
          const { verifyDeployment } = await import('./checks/deployment.mjs');
          report = makeReport(command, profile, [
            ...issues,
            ...(await verifyDeployment(
              config,
              options.url,
              profile,
              options['release-id'],
            )),
          ]);
        } else {
          const { buildProject, artifactIssues } =
            await import('./checks/build.mjs');
          const built = await buildProject(root, config);
          issues.push(...built.issues);
          if (!built.issues.length)
            issues.push(...(await artifactIssues(built.directory, config)));
          if (issues.some((i) => i.severity === 'error'))
            report = makeReport(command, profile, issues);
          else {
            const { serveBuild } = await import('./lib/server.mjs');
            const server = await serveBuild(built.directory);
            try {
              if (command === 'check') {
                const { browserIssues } = await import('./checks/browser.mjs');
                report = makeReport(command, profile, [
                  ...issues,
                  ...(await browserIssues(server.url, config, {
                    ...policy,
                    externalLinks: Boolean(options['external-links']),
                  })),
                ]);
              } else {
                const { performanceReport } =
                  await import('./checks/performance.mjs');
                const result = await performanceReport(server.url, {
                  ...(options.path ? { paths: [options.path] } : {}),
                  ...(options.runs ? { runs: Number(options.runs) } : {}),
                });
                report = {
                  ...makeReport(command, profile, [
                    ...issues,
                    ...result.issues,
                  ]),
                  measurements: result.measurements,
                  environment: result.environment,
                };
              }
            } finally {
              await server.close();
            }
          }
        }
      }
      report.package = config.websitePackage;
    }
    if (command !== 'init')
      await saveReport(
        root,
        report,
        report.package ? '-' + report.package : '',
      );
    printReport(report);
    process.exitCode = report.status === 'failed' ? 1 : 0;
  }
} catch {
  if (command !== 'init' && Object.hasOwn(allowed, command)) {
    const failed = makeReport(command, activeProfile, [
      issue(
        'error',
        'operation',
        'Operation failed; no automated pass is claimed. Check public configuration, tools and network access in a trusted terminal.',
      ),
    ]);
    try {
      await saveReport(root, failed, activePackage ? '-' + activePackage : '');
    } catch {
      /* report writing also failed; the CLI still exits 1 */
    }
  }
  // Neither arbitrary loader exceptions nor CLI input values are safe diagnostics.
  console.error(
    'ERROR delivery: Operation failed. Check documented options, public configuration, browser/tool installation and network access. No input or environment values were printed.',
  );
  process.exitCode = 1;
}
