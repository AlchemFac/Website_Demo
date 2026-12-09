import { createServer } from 'node:http';
import { readFile, stat, realpath } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
const mime = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
};

export async function serveBuild(directory) {
  const root = await realpath(resolve(directory));
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(
        new URL(req.url, 'http://local.invalid').pathname,
      );
      let file = resolve(root, '.' + path);
      if (
        !(file === root || file.startsWith(root + sep)) ||
        path.includes('\0')
      )
        throw new Error();
      if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
      const actual = await realpath(file);
      if (!actual.startsWith(root + sep))
        throw new Error('Outside static root');
      const body = await readFile(actual);
      res.writeHead(path === '/404.html' ? 404 : 200, {
        'Content-Type': mime[extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/html' });
      res.end(
        await readFile(resolve(root, '404.html')).catch(() => 'Not found'),
      );
    }
  });
  await new Promise((done, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', done);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((done) => {
        server.close(done);
        server.closeAllConnections();
      }),
  };
}
