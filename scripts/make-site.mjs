import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Writes update.json, index.html and the installer into `out`, ready to upload. */
export function makeSite({ version, installer, siteUrl, out }) {
  if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) throw new Error(`bad version: ${version}`);
  if (!siteUrl.startsWith('https://')) throw new Error('the site URL must use https');
  const base = siteUrl.replace(/\/+$/, '');
  const file = basename(installer);
  const size = statSync(installer).size;
  const sha256 = createHash('sha256').update(readFileSync(installer)).digest('hex');
  const url = `${base}/downloads/${encodeURIComponent(file)}`;

  mkdirSync(join(out, 'downloads'), { recursive: true });
  copyFileSync(installer, join(out, 'downloads', file));
  writeFileSync(
    join(out, 'update.json'),
    JSON.stringify({ version, url, notes: `Astro ${version}`, sha256 }, null, 2),
  );
  writeFileSync(
    join(out, 'index.html'),
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Astro downloads</title>
<style>
  body { margin: 0; padding: 3rem 1.5rem; background: #141414; color: #e8e8e8; font: 16px/1.5 system-ui, sans-serif; }
  main { max-width: 36rem; margin: 0 auto; }
  a { color: #ff9a62; }
  code { overflow-wrap: anywhere; }
  .note { color: #b4b4b4; }
</style>
</head>
<body>
<main>
<h1>Astro</h1>
<p>Version ${escapeHtml(version)} for Windows, ${(size / 1048576).toFixed(0)} MB.</p>
<p><a href="downloads/${encodeURIComponent(file)}">Download ${escapeHtml(file)}</a></p>
<p class="note">SHA-256: <code>${sha256}</code></p>
<p class="note">This build is not code-signed, so Windows SmartScreen will warn before it runs. Compare the SHA-256 above with the downloaded file first.</p>
</main>
</body>
</html>
`,
  );
  return { url, sha256, size };
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}`) {
  const arg = (name) => {
    const i = process.argv.indexOf(`--${name}`);
    if (i < 0 || !process.argv[i + 1]) throw new Error(`missing --${name}`);
    return process.argv[i + 1];
  };
  const result = makeSite({
    version: arg('version'),
    installer: arg('installer'),
    siteUrl: arg('site-url'),
    out: arg('out'),
  });
  console.log(`site written; installer ${result.size} bytes, sha256 ${result.sha256}`);
}
