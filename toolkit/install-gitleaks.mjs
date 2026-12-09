import { createHash } from 'node:crypto';
import {
  mkdir,
  writeFile,
  rm,
  mkdtemp,
  chmod,
  copyFile,
} from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';

export const gitleaksVersion = '8.24.3';
export async function installGitleaks(root) {
  const platforms = { linux: 'linux', darwin: 'darwin', win32: 'windows' },
    architectures = { x64: 'x64', arm64: 'arm64' };
  if (!platforms[process.platform] || !architectures[process.arch])
    throw new Error(
      'Install the pinned Gitleaks release for this platform manually',
    );
  const directory = resolve(root, '.delivery/bin');
  await mkdir(directory, { recursive: true });
  const temporary = await mkdtemp(join(directory, 'download-'));
  const extension = process.platform === 'win32' ? 'zip' : 'tar.gz';
  const archive = `gitleaks_${gitleaksVersion}_${platforms[process.platform]}_${architectures[process.arch]}.${extension}`;
  const base = `https://github.com/gitleaks/gitleaks/releases/download/v${gitleaksVersion}/`;
  try {
    const fetchFile = async (name) => {
      const response = await fetch(new URL(name, base), {
        signal: AbortSignal.timeout(60000),
      });
      if (!response.ok) throw new Error('Gitleaks download failed');
      return Buffer.from(await response.arrayBuffer());
    };
    const checksums = (
      await fetchFile(`gitleaks_${gitleaksVersion}_checksums.txt`)
    ).toString('utf8');
    const expected = checksums
      .split('\n')
      .find((line) => line.trim().endsWith(' ' + archive))
      ?.trim()
      .split(/\s+/)[0];
    const data = await fetchFile(archive);
    if (
      !expected ||
      createHash('sha256').update(data).digest('hex') !== expected
    )
      throw new Error('Gitleaks checksum mismatch');
    const archivePath = join(temporary, archive);
    await writeFile(archivePath, data);
    const name = process.platform === 'win32' ? 'gitleaks.exe' : 'gitleaks';
    const extract = spawnSync(
      'tar',
      ['-xf', archivePath, '-C', temporary, name],
      { encoding: 'utf8' },
    );
    if (extract.status !== 0)
      throw new Error('Use a compatible tar tool or install Gitleaks manually');
    const binary = join(directory, name);
    await copyFile(join(temporary, name), binary);
    await chmod(binary, 0o700);
    return binary;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await installGitleaks(process.cwd());
    console.log(
      'Installed the pinned, checksum-verified Gitleaks CLI in .delivery/bin.',
    );
  } catch {
    console.error(
      'Gitleaks installation failed. Check outbound access, platform/tar support and the official release checksums; no download was executed without verification.',
    );
    process.exitCode = 1;
  }
}
