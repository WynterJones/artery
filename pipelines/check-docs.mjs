// The docs have to match the engine. Fails when something shipped isn't written up, when a page
// names something that doesn't exist, or when site/docs/ wasn't rebuilt after an edit.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDocs, articleMarkdown } from '../scripts/build-docs.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => path.join(root, ...p);
const has = (...p) => fs.existsSync(at(...p));
const { nav, articles } = loadDocs(root);
const errors = [];
const fail = (where, why) => errors.push(`${where}: ${why}`);
const all = articles.map((a) => a.md).join('\n');

// Shipped, so it needs a mention.
const wasm = await WebAssembly.compile(fs.readFileSync(at('studio/assets/artery.wasm')));
const wasmNames = WebAssembly.Module.exports(wasm).map((e) => e.name).filter((n) => n.startsWith('artery_'));
const sdkFiles = fs.readdirSync(at('sdk')).filter((f) => f.endsWith('.js'));
const tools = fs.readFileSync(at('justfile'), 'utf8').match(/dist\/artery[a-z0-9-]*/g).map((t) => t.slice(5));
const word = (name) => new RegExp(`(?<![\\w-])${name.replace('.', '\\.')}(?![\\w-])`);
for (const name of new Set([...wasmNames, ...sdkFiles, ...tools])) {
  if (!word(name).test(all)) fail('docs', `${name} isn't mentioned in any article`);
}

// Written up, so it needs to exist.
for (const name of new Set(all.match(/\bartery_[a-z0-9_]+\b/g))) {
  if (!wasmNames.includes(name) && !['artery_core', 'artery_wasm'].includes(name)) fail('docs', `${name} isn't a WASM export`);
}
const pages = new Map(articles.map((a) => [a.url, a.sections.map((s) => s.id)]));
pages.set('/docs/', []);
for (const cat of nav.categories) pages.set(`/docs/${cat.id}/`, []);
const linkOk = (href, own) => {
  const [url, hash] = href.split('#');
  const page = url.split('?')[0];
  if (page && !pages.has(page)) return page.startsWith('/docs/') ? false : has('site', page.endsWith('/') ? `${page}index.html` : page);
  if (hash === undefined) return true;
  return (page ? pages.get(page) : own).includes(hash);
};
const banned = /;|\b(seamless|powerful|unlock|supercharge|elevate|effortless|game-changing|revolutionary|delve|tapestry|vibrant|streamline|cutting-edge|next-gen|empower|leverage)/i;
for (const a of articles) {
  const file = `docs/${a.key}.md`;
  const prose = a.md.replace(/^```[\s\S]*?^```/gm, '');
  for (const [, href] of prose.matchAll(/\]\(([^)]+)\)/g)) {
    if (!href.startsWith('https://') && !linkOk(href, a.sections.map((s) => s.id))) fail(file, `broken link ${href}`);
  }
  for (const [, p] of prose.matchAll(/`((?:sdk|core|wasm|cli|studio|pipelines|relay|demos|scripts)\/[^`\s<*]+)`/g)) {
    if (!has(p)) fail(file, `${p} doesn't exist`);
  }
  for (const [, names, mod] of a.md.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"][^'"]*\/([\w-]+\.js)['"]/g)) {
    if (!sdkFiles.includes(mod)) continue;
    const own = fs.readFileSync(at('sdk', mod), 'utf8');
    const src = own + [...own.matchAll(/export \* from '\.\/([\w-]+\.js)'/g)].map((m) => fs.readFileSync(at('sdk', m[1]), 'utf8')).join('\n');
    for (const n of names.split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
      if (mod !== 'index.js' && !new RegExp(`export\\s+(?:async\\s+)?(?:function\\*?|class|const|let)\\s+${n}\\b|export\\s*\\{[^}]*\\b${n}\\b`).test(src)) fail(file, `${mod} doesn't export ${n}`);
    }
  }
  const slip = `${a.title} ${a.summary} ${prose.replace(/`[^`]*`/g, '')}`.match(banned);
  if (slip) fail(file, `don't write "${slip[0]}"`);
  const built = `site/docs/${a.key}.md`;
  if (!has(built) || fs.readFileSync(at(built), 'utf8') !== articleMarkdown(a)) fail(file, 'changed since the site was built. Run `just site`');
}
const listed = new Set(articles.map((a) => `${a.key}.md`));
for (const cat of fs.readdirSync(at('docs'), { withFileTypes: true }).filter((d) => d.isDirectory())) {
  for (const f of fs.readdirSync(at('docs', cat.name))) {
    if (f.endsWith('.md') && !listed.has(`${cat.name}/${f}`)) fail(`docs/${cat.name}/${f}`, "isn't in docs/nav.json");
  }
}
for (const [old, to] of Object.entries(nav.moved)) if (!pages.has(`/docs/${to}/`)) fail('docs/nav.json', `#${old} moved to a missing article, ${to}`);

if (errors.length) {
  console.error(`check-docs: ${errors.length} problems\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`check-docs: ${articles.length} articles cover ${wasmNames.length} WASM exports, ${sdkFiles.length} SDK files and ${new Set(tools).size} tools. Every link resolves.`);
