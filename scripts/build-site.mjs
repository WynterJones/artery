#!/usr/bin/env node
// Build Artery static site (/Users/wynterjones/Work/artery/site):
// 1. Content-hashes site/src/artery.{css,js} -> site/assets/artery-<hash>.{css,js}
// 2. Rewrites asset URLs across all HTML pages in site/
// 3. Syncs studio/ -> site/studio/ so /studio/ serves the live 60 FPS WebGL2 + Bloodlang workbench

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const siteDir = path.join(rootDir, 'site');
const studioSrcDir = path.join(rootDir, 'studio');
const siteStudioDir = path.join(siteDir, 'studio');
const assetsDir = path.join(siteDir, 'assets');

function sha10(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
}

const cssBuf = fs.readFileSync(path.join(siteDir, 'src', 'artery.css'));
const jsBuf = fs.readFileSync(path.join(siteDir, 'src', 'artery.js'));
const cssHash = sha10(cssBuf);
const jsHash = sha10(jsBuf);

const cssName = `artery-${cssHash}.css`;
const jsName = `artery-${jsHash}.js`;

fs.mkdirSync(assetsDir, { recursive: true });
for (const existing of fs.readdirSync(assetsDir)) {
  if (/^artery-[0-9a-f]+\.(css|js)$/.test(existing) && existing !== cssName && existing !== jsName) {
    fs.rmSync(path.join(assetsDir, existing), { force: true });
  }
}

fs.writeFileSync(path.join(assetsDir, cssName), cssBuf);
fs.writeFileSync(path.join(assetsDir, jsName), jsBuf);

const htmlRelPaths = [
  'index.html',
  '404.html',
  'docs/index.html',
  'terms/index.html',
  'privacy/index.html',
];

for (const rel of htmlRelPaths) {
  const full = path.join(siteDir, rel);
  let html = fs.readFileSync(full, 'utf8');
  html = html
    .replace(/__ARTERY_CSS__|\/assets\/artery-[0-9a-f]+\.css/g, `/assets/${cssName}`)
    .replace(/__ARTERY_JS__|\/assets\/artery-[0-9a-f]+\.js/g, `/assets/${jsName}`);
  fs.writeFileSync(full, html);
}

fs.rmSync(siteStudioDir, { recursive: true, force: true });
fs.cpSync(studioSrcDir, siteStudioDir, {
  recursive: true,
  filter: (src) => {
    const base = path.basename(src);
    return !base.startsWith('.DS_Store') && base !== 'raw_glb' && base !== 'qa_previews';
  },
});

// Stamp cache-busting query hash on studio/index.html entrypoint assets in site/studio/
const studioCssHash = sha10(fs.readFileSync(path.join(studioSrcDir, 'style.css')));
const studioMainHash = sha10(fs.readFileSync(path.join(studioSrcDir, 'src', 'main.js')));
const studioHtmlPath = path.join(siteStudioDir, 'index.html');
let studioHtml = fs.readFileSync(studioHtmlPath, 'utf8');
studioHtml = studioHtml
  .replace(/href="\.\/style\.css(?:\?v=[0-9a-f]+)?"/, `href="./style.css?v=${studioCssHash}"`)
  .replace(/src="\.\/src\/main\.js(?:\?v=[0-9a-f]+)?"/, `src="./src/main.js?v=${studioMainHash}"`);
fs.writeFileSync(studioHtmlPath, studioHtml);

console.log(`Built Artery site -> /assets/${cssName}, /assets/${jsName}, synced /studio/ (css=${studioCssHash}, js=${studioMainHash})`);
