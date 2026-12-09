import { spawnSync } from 'node:child_process';
import { mkdir, readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { gitleaksVersion } from '../install-gitleaks.mjs';
import { issue } from '../lib/report.mjs';

export function sanitizedFindings(rows) {
  return rows.map((row) => ({
    rule: String(row.RuleID || 'unknown').slice(0, 120),
    file: String(row.File || '')
      .replaceAll('\\', '/')
      .slice(0, 300),
    line: Number(row.StartLine) || 0,
    commit: /^[a-f0-9]{40}$/i.test(row.Commit || '') ? row.Commit : undefined,
  }));
}
export async function scanSecrets(root, options = {}) {
  const run = options.run || spawnSync;
  const binary =
    options.binary ||
    process.env.GITLEAKS_BINARY ||
    resolve(
      root,
      '.delivery/bin',
      process.platform === 'win32' ? 'gitleaks.exe' : 'gitleaks',
    );
  if (!existsSync(binary))
    return {
      issues: [
        issue(
          'error',
          'secrets.tool',
          'Install the pinned OSS CLI with npm run delivery:secrets:install, or set GITLEAKS_BINARY. No scan was performed.',
        ),
      ],
      findings: [],
    };
  const version = run(binary, ['version'], {
    encoding: 'utf8',
    timeout: 10000,
  });
  if (version.status !== 0 || version.stdout?.trim() !== gitleaksVersion)
    return {
      issues: [
        issue(
          'error',
          'secrets.version',
          'The Gitleaks version differs from the pinned policy. Review and install the expected release.',
        ),
      ],
      findings: [],
    };
  const directory = resolve(root, '.delivery');
  await mkdir(directory, { recursive: true });
  const temp = await mkdtemp(join(directory, 'scan-'));
  const issues = [],
    findings = [];
  try {
    const tasks = [
      { mode: 'dir', name: 'working-tree', target: root },
      { mode: 'git', name: 'history', target: root },
    ];
    const artifactConfig = join(temp, 'artifacts.toml');
    await writeFile(artifactConfig, '[extend]\nuseDefault = true\n');
    for (const path of ['dist', '.delivery/build'])
      if (existsSync(resolve(root, path)))
        tasks.push({
          mode: 'dir',
          name: path === 'dist' ? 'production-artifacts' : 'qa-artifacts',
          target: resolve(root, path),
          config: artifactConfig,
        });
    if (tasks.length === 2)
      issues.push(
        issue(
          'manual',
          'secrets.artifacts',
          'Build artifacts were not present and were not scanned. Build before release scanning.',
        ),
      );
    for (const task of tasks) {
      const { mode } = task;
      if (mode === 'git') {
        const shallow = spawnSync(
          'git',
          ['rev-parse', '--is-shallow-repository'],
          { cwd: root, encoding: 'utf8' },
        );
        if (shallow.status !== 0 || shallow.stdout.trim() !== 'false') {
          issues.push(
            issue(
              'error',
              'secrets.history',
              'A full Git checkout is required for history scanning. No history pass is claimed.',
            ),
          );
          continue;
        }
      }
      const file = join(temp, task.name + '.json');
      const args = [
        mode,
        '--no-banner',
        '--redact=100',
        '--config',
        task.config || resolve(root, '.gitleaks.toml'),
        '--report-format',
        'json',
        '--report-path',
        file,
      ];
      if (mode === 'git') args.push('--log-opts=--all');
      args.push(task.target);
      const result = run(binary, args, {
        cwd: root,
        encoding: 'utf8',
        timeout: 180000,
        maxBuffer: 1024 * 1024,
      });
      if (![0, 1].includes(result.status)) {
        issues.push(
          issue(
            'error',
            'secrets.scan',
            'Secret scanning failed; raw tool output was suppressed. Review the pinned CLI and configuration.',
          ),
        );
        continue;
      }
      let rows;
      try {
        rows = JSON.parse(await readFile(file, 'utf8'));
        if (!Array.isArray(rows)) throw new Error();
      } catch {
        issues.push(
          issue(
            'error',
            'secrets.report',
            'Scanner results could not be read. No pass is claimed.',
          ),
        );
        continue;
      }
      findings.push(...sanitizedFindings(rows));
      if (result.status === 1 || rows.length)
        issues.push(
          issue(
            'error',
            `secrets.${task.name}`,
            'Potential credentials were detected. Review the sanitized file/rule locations privately. Do not print values, rotate automatically or rewrite history.',
          ),
        );
    }
    return { issues, findings };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
