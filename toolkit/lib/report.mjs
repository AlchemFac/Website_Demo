import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

export function issue(severity, field, message) {
  return { severity, field, message };
}
export function makeReport(command, profile, issues = []) {
  return {
    command,
    profile,
    generatedAt: new Date().toISOString(),
    status: issues.some((i) => i.severity === 'error') ? 'failed' : 'completed',
    approval:
      'Automated checks are not client approval or a complete launch certification.',
    issues,
  };
}
export async function saveReport(root, report, suffix = '') {
  const directory = resolve(root, '.delivery/reports');
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, `${report.command}-${report.profile}${suffix}.json`),
    JSON.stringify(report, null, 2) + '\n',
  );
  await writeFile(
    join(directory, 'latest.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
}
export function printReport(report) {
  for (const i of report.issues)
    console.log(`${i.severity.toUpperCase()} ${i.field}: ${i.message}`);
  console.log(`${report.command}: ${report.status}. ${report.approval}`);
}
