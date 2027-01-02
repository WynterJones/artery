#!/usr/bin/env node
// Build the Artery static site.
// 1. Bundle the styles and content-hash site assets into site/assets/artery-<hash>.{css,js}
// 2. Rewrites asset URLs across all HTML pages in site/
// 3. Syncs studio/ -> site/studio/ so /studio/ serves the live 60 FPS WebGL2 + Bloodlang workbench
// 4. Makes both starters and puts them at /play/, so they can be tried before anyone installs a thing

import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDocs } from './build-docs.mjs';
import { buildPages, menu } from './build-pages.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const siteDir = path.join(rootDir, 'site');
const studioSrcDir = path.join(rootDir, 'studio');
const siteStudioDir = path.join(siteDir, 'studio');
const assetsDir = path.join(siteDir, 'assets');

// These are versioned in place, outside both generated trees. Keep the relative
// player import (cels-apps.js?v=5) and the reference engine independent of Studio.
for (const asset of [
  'cels/cels-player.js', 'cels/cels-runtime.wasm', 'cels/cels-apps.js',
  'cels/artery-hero.cels.json', 'cels/artery.wasm',
  'cels/artery-hero.webp', 'cels/m41-raw.webp', 'cels/m41-rim.webp',
  'rabbit/rabbit-host.js', 'rabbit/rabbit-runtime.wasm', 'rabbit/popups.css',
]) {
  const file = path.join(siteDir, asset);
  if (!fs.statSync(file).size) throw new Error(`Empty homepage asset: ${asset}`);
}

function sha10(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
}

// The shared sheet includes narrow-screen overrides for the reference cards.
const cssBuf = Buffer.concat(['artery-docs.css', 'artery.css', 'artery-home.css', 'artery-pages.css']
  .map(name => fs.readFileSync(path.join(siteDir, 'src', name))));
const jsBuf = fs.readFileSync(path.join(siteDir, 'src', 'artery.js'));
const cssHash = sha10(cssBuf);
const jsHash = sha10(jsBuf);
// Only the homepage loads the beating heart.
const heartBuf = fs.readFileSync(path.join(siteDir, 'src', 'artery-heart.js'));
const heartHash = sha10(heartBuf);

const cssName = `artery-${cssHash}.css`;
const jsName = `artery-${jsHash}.js`;
const heartName = `artery-heart-${heartHash}.js`;

fs.mkdirSync(assetsDir, { recursive: true });

// The playable 2D scene: the packed art keeps its hashed names, the modules share one hashed folder.
const pierSrc = path.join(rootDir, 'demos', 'pier-walk');
const pierDir = path.join(assetsDir, 'pier');
const pierModules = [
  path.join(pierSrc, 'pier-walk.js'), path.join(pierSrc, 'art-kit.js'),
  path.join(rootDir, 'sdk', 'artery-2d.js'), path.join(rootDir, 'sdk', 'artery-juice.js'),
].map(file => ({ name: path.basename(file), body: fs.readFileSync(file) }));
const pierHash = sha10(Buffer.concat(pierModules.map(m => m.body)));
fs.rmSync(pierDir, { recursive: true, force: true });
fs.cpSync(path.join(pierSrc, 'kit'), pierDir, { recursive: true });
fs.mkdirSync(path.join(pierDir, pierHash));
for (const m of pierModules) fs.writeFileSync(path.join(pierDir, pierHash, m.name), m.body);

// The live demos on the engine pages. They import the starters' own files, so only these few are copied.
const demoSrc = path.join(rootDir, 'pages', 'demos');
const demoDir = path.join(assetsDir, 'demo');
const demoModules = fs.readdirSync(demoSrc).filter((name) => name.endsWith('.js')).sort();
const demoHash = sha10(Buffer.concat(demoModules.map((name) => fs.readFileSync(path.join(demoSrc, name)))));
fs.rmSync(demoDir, { recursive: true, force: true });
fs.mkdirSync(path.join(demoDir, demoHash), { recursive: true });
for (const name of demoModules) fs.copyFileSync(path.join(demoSrc, name), path.join(demoDir, demoHash, name));

// The two starters, made the same way anyone else makes one, so what people play is what they get.
const PLAY = [
  { at: 'first-person', kind: '--fps', slug: 'ember-keep', title: 'Ember Keep' },
  { at: 'side-scroller', kind: '--2d', slug: 'night-lamp', title: 'Night Lamp' },
];
const playDir = path.join(siteDir, 'play');
fs.rmSync(playDir, { recursive: true, force: true });
for (const p of PLAY) {
  const made = fs.mkdtempSync(path.join(os.tmpdir(), 'artery-play-'));
  execFileSync(path.join(rootDir, 'dist', 'artery-sdk'), [
    'init', '--sdk', path.join(rootDir, 'sdk'), '--dir', made, '--slug', p.slug, '--title', p.title, p.kind,
  ], { cwd: rootDir, stdio: ['ignore', 'ignore', 'inherit'] });
  fs.cpSync(path.join(made, 'site'), path.join(playDir, p.at), { recursive: true });
  fs.rmSync(made, { recursive: true, force: true });
  const page = path.join(playDir, p.at, 'index.html');
  const html = fs.readFileSync(page, 'utf8').replace('</head>', `  <link rel="canonical" href="https://artery.wynter.ai/play/${p.at}/">
  <script defer data-domain="artery.wynter.ai,all.wynter.ai" src="https://stats.wynter.ai/js/script.outbound-links.tagged-events.js"></script>
</head>`);
  fs.writeFileSync(page, html);
}

for (const existing of fs.readdirSync(assetsDir)) {
  if (/^artery-(heart-)?[0-9a-f]+\.(css|js)$/.test(existing) && ![cssName, jsName, heartName].includes(existing)) {
    fs.rmSync(path.join(assetsDir, existing), { force: true });
  }
}

fs.writeFileSync(path.join(assetsDir, cssName), cssBuf);
fs.writeFileSync(path.join(assetsDir, jsName), jsBuf);
fs.writeFileSync(path.join(assetsDir, heartName), heartBuf);

const htmlRelPaths = [
  'index.html',
  '404.html',
  ...buildDocs(rootDir),
  ...buildPages(rootDir),
  'terms/index.html',
  'privacy/index.html',
];

for (const rel of htmlRelPaths) {
  const full = path.join(siteDir, rel);
  let html = menu(fs.readFileSync(full, 'utf8'), rel);
  html = html
    .replace(/__DEMO__/g, demoHash)
    .replace(/__ARTERY_CSS__|\/assets\/artery-[0-9a-f]+\.css/g, `/assets/${cssName}`)
    .replace(/\/assets\/pier\/[0-9a-f]+\/pier-walk\.js/g, `/assets/pier/${pierHash}/pier-walk.js`)
    .replace(/\/assets\/artery-heart-(__HEART__|[0-9a-f]+)\.js/g, `/assets/${heartName}`)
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

// Stamp cache-busting query hash on studio/index.html & studio/src/*.js asset URLs in site/studio/
const studioAssetHasher = crypto.createHash('sha256');
function walkStudioAssets(dir) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (ent.name.startsWith('.') || ent.name === 'raw_glb' || ent.name === 'qa_previews') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkStudioAssets(full);
    else if (/\.(glb|wasm|jpg|jpeg|png|webp|js|css)$/i.test(ent.name)) {
      studioAssetHasher.update(ent.name);
      studioAssetHasher.update(fs.readFileSync(full));
    }
  }
}
walkStudioAssets(siteStudioDir);
const studioAssetRev = studioAssetHasher.digest('hex').slice(0, 10);

const siteStudioSrcDir = path.join(siteStudioDir, 'src');
for (const jf of fs.readdirSync(siteStudioSrcDir)) {
  if (!jf.endsWith('.js')) continue;
  const full = path.join(siteStudioSrcDir, jf);
  let txt = fs.readFileSync(full, 'utf8');
  txt = txt
    .replace(
      /from\s+['"]\.\/([a-z0-9-]+)\.js(?:\?v=[0-9a-f]+)?['"]/g,
      (_, dep) => `from './${dep}.js?v=${studioAssetRev}'`,
    )
    .replace(
      /(\.\/assets\/(?:models|tex|ui|brand)\/[^'"`\s?]+\.(?:glb|jpg|jpeg|png|webp))(?:\?v=[0-9a-f]+)?/g,
      `$1?v=${studioAssetRev}`,
    )
    .replace(
      /(\.\/assets\/artery\.wasm)(?:\?v=[0-9a-f]+)?/g,
      `$1?v=${studioAssetRev}`,
    );
  fs.writeFileSync(full, txt);
}

const studioCssHash = sha10(fs.readFileSync(path.join(studioSrcDir, 'style.css')));
const studioMainHash = studioAssetRev;
const studioHtmlPath = path.join(siteStudioDir, 'index.html');
let studioHtml = fs.readFileSync(studioHtmlPath, 'utf8');
studioHtml = studioHtml
  .replace(/href="\.\/style\.css(?:\?v=[0-9a-f]+)?"/, `href="./style.css?v=${studioCssHash}"`)
  .replace(/src="\.\/src\/main\.js(?:\?v=[0-9a-f]+)?"/, `src="./src/main.js?v=${studioMainHash}"`);
fs.writeFileSync(studioHtmlPath, studioHtml);

console.log(`Built Artery site -> /assets/${cssName}, /assets/${jsName}, synced /studio/ (css=${studioCssHash}, js=${studioMainHash})`);
