// Turn pages/*.md into the engine and feature pages, each with a markdown copy, and fill in the site menu.
// A page is words first: the same file is what people read, what search engines read and what agents fetch.
import fs from 'node:fs';
import path from 'node:path';
import { ORIGIN, crumbs, esc, plain, render, shell, slugify, between } from './build-docs.mjs';

// The order they're listed in. The first two are the engines, the rest is what comes with them.
export const PAGES = [
  '3d-engine', '2d-engine', 'starters', 'features',
  'features/picture-to-3d-character', 'features/enemy-ai', 'features/light-and-shadow', 'features/break-characters-apart',
  'features/art-to-game', 'features/automated-playtests', 'features/saves-and-replays',
];

const MENU = [['/3d-engine/', '3D Engine'], ['/2d-engine/', '2D Engine'], ['/features/', 'Features'], ['/starters/', 'Starters'], ['/#games', 'Games'], ['/docs/', 'Docs']];

// The switches each live demo has. A page lists the ones it wants.
const DEMOS = {
  engine3d: {
    label: 'The 3D engine, live. A stone hall with a lamp, a torch and a character',
    start: 'Start the 3D demo', size: '4 MB', hint: 'Drag to look around. Arrow keys work too.',
    camera: ['Camera', { eyes: 'Eyes', chase: 'Follow', watch: 'Fixed' }],
    who: ['Character', { guard: 'Guard', knight: 'Knight' }],
    move: ['Move', { idle: 'Stand', walk: 'Walk', jog: 'Jog', act: 'Attack' }],
    look: ['Pixels', { other: 'Chunky', sharp: 'Sharp' }],
    torch: ['Torch', true], lamps: ['Lamps', true], slow: ['Slow-mo', false],
    shoot: 'Shoot', burst: 'Blow apart',
  },
  engine2d: {
    role: 'img', // it plays itself and takes no keys
    label: 'The 2D engine, live. A pixel art hero plays through a yard and a flooded cellar',
    start: 'Start the 2D demo', size: '200 KB', hint: 'Move over the picture to carry a lamp. Press for a blast.',
    place: ['Room', { yard: 'Yard', cistern: 'Cellar' }],
    time: ['Light', { night: 'Moon', dark: 'Dark', dusk: 'Dusk' }],
    lamps: ['Lamps', true], shadows: ['Shadows', true], glow: ['Glow', true], rain: ['Rain', true], water: ['Water', true],
    again: 'Start over',
  },
  minds: {
    label: 'Three guards in a stone hall, seen from above. Each guard’s light shows what they can see. The way out is at the top',
    start: 'Sneak past them', size: '200 KB', hint: 'Get to the door at the top. Tap where you want to go, or use the arrow keys. Hold Shift to run.',
    lit: ['Lantern', true], low: ['Crouch', false],
    noise: 'Clap', order: 'Give up!', again: 'Start over',
    chips: { gunner: 'Gunner', brute: 'Brute', scout: 'Scout' },
  },
};

const button = (cls, attrs, text) => `<button type="button" class="btn btn-ghost btn-sm${cls}" ${attrs}>${esc(text)}</button>`;

function demo({ demo: name, controls, preset = '', poster, alt }) {
  const all = DEMOS[name], set = Object.fromEntries(preset.split(' ').filter(Boolean).map((p) => p.split(':')));
  const groups = [], toggles = [], presses = [];
  for (const key of controls.split(' ')) {
    const c = all[key];
    if (!c) throw new Error(`the ${name} demo has no "${key}" control`);
    if (typeof c === 'string') presses.push(button(' demo-do', `data-do="${key}"`, c));
    else if (typeof c[1] === 'boolean') toggles.push(button('', `data-do="${key}" aria-pressed="${set[key] ? set[key] === 'on' : c[1]}"`, c[0]));
    else {
      const on = set[key] ?? Object.keys(c[1])[0];
      groups.push(`<div class="demo-group" role="group" aria-label="${c[0]}"><span aria-hidden="true">${c[0]}</span><div>${Object.entries(c[1])
        .map(([v, text]) => button('', `data-do="${key}" data-value="${v}" aria-pressed="${v === on}"`, text)).join('')}</div></div>`);
    }
  }
  const chips = all.chips ? `<dl class="demo-moods">${Object.entries(all.chips).map(([id, text]) => `<div><dt>${text}</dt><dd data-guard="${id}">At their post</dd></div>`).join('')}</dl>` : '';
  return `<div class="demo" data-demo="${name}" data-state="idle"${preset ? ` data-preset="${preset}"` : ''}>
  <div class="demo-stage">
    <canvas tabindex="0" role="${all.role ?? 'application'}" aria-label="${esc(all.label)}"></canvas>
    <img class="demo-poster" src="/img/engine/${poster}.webp" srcset="/img/engine/${poster}-720.webp 720w, /img/engine/${poster}.webp 1280w" sizes="(max-width: 960px) 94vw, 840px" alt="${esc(alt)}" width="1280" height="800" fetchpriority="high" decoding="async" />
    <div class="demo-go"><button type="button" class="btn btn-primary" data-start>${all.start}</button><span>${all.size}</span></div>
  </div>
  <div class="demo-side">
    ${chips}<div class="demo-controls">
      ${groups.join('\n      ')}
      ${toggles.length ? `<div class="demo-group demo-switches" role="group" aria-label="Switches"><span aria-hidden="true">Switches</span><div>${toggles.join('')}</div></div>` : ''}
      <div class="demo-presses">${presses.join('')}</div>
    </div>
    <p class="demo-say" data-say role="status">${all.hint}</p>
  </div>
</div>`;
}

const image = ([src, alt, size, caption], eager) => {
  const [w, h] = size.split('x'), small = src.replace(/\.webp$/, '-720.webp');
  return `<figure class="kit-picture"><img src="${src}" srcset="${small} 720w, ${src} ${w}w" sizes="(max-width: 960px) 94vw, 620px" alt="${esc(alt)}" width="${w}" height="${h}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" />${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
};
const parts = (s) => s.split('|').map((p) => p.trim());
const link = (s, cls) => { const [text, href] = parts(s); return `<a class="btn ${cls}" href="${href}">${esc(text)}</a>`; };
const ask = (text) => { const at = text.indexOf('\n'); return [text.slice(0, at).trim(), text.slice(at).trim()]; };

/** One `## ` section. What's in it decides how it's laid out. */
function section(md, i) {
  const [heading, rest] = ask(md), id = slugify(heading), band = `section-band${i % 2 ? '' : ' alt'}`;
  const pictures = [...rest.matchAll(/^<!-- picture: (.+) -->$/gm)].map((m) => image(parts(m[1])));
  const [intro, ...cards] = rest.replace(/^<!--.*-->$/gm, '').split(/^### /m).map((s) => s.trim());
  const head = `<h2 id="${id}" class="section-title">${esc(heading)}</h2>`;
  const open = (cls) => `<section class="${band} ${cls}" aria-labelledby="${id}"><div class="wrap">`;
  if (heading === 'Questions') {
    return `${open('kit-ask')}${head}<div class="kit-answers">${cards.map(ask).map(([q, a]) => `<details><summary>${esc(q)}</summary>${render(a).html}</details>`).join('')}</div></div></section>`;
  }
  const code = intro.match(/```[\s\S]+?\n```/)?.[0], words = render(code ? intro.replace(code, '') : intro).html;
  const grid = cards.length ? `<div class="kit-cards">${cards.map(ask).map(([h, b]) => `<article class="card"><h3>${render(h).html.replace(/<\/?p>/g, '')}</h3>${render(b).html}</article>`).join('')}</div>` : '';
  const side = [...pictures, code ? render(code).html : ''].join('');
  if (side) return `${open('kit-split')}<div class="kit-words">${head}${words}</div><div class="kit-side">${side}</div>${grid}</div></section>`;
  return `${open('kit-plain')}<div class="kit-words">${head}${words}</div>${grid}</div></section>`;
}

export function loadPages(root) {
  return PAGES.map((key) => {
    const m = fs.readFileSync(path.join(root, 'pages', `${key}.md`), 'utf8').match(/^---\n([\s\S]+?)\n---\n([\s\S]+)$/);
    if (!m) throw new Error(`pages/${key}.md needs its settings between two --- lines`);
    const p = { key, url: `/${key}/`, md: m[2].trim(), ...Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()])) };
    for (const need of ['title', 'name', 'h1', 'summary', 'lead', 'primary', 'next']) if (!p[need]) throw new Error(`pages/${key}.md needs a ${need}`);
    return p;
  });
}

/** The page as plain markdown. */
export const pageMarkdown = (p) => `# ${p.h1}\n\n${p.lead}\n\n${[p.primary, p.second].filter(Boolean).map((l) => { const [text, href] = parts(l); return `- [${text}](${href})`; }).join('\n')}\n\n${p.md
  .replace(/^<!-- picture: (.+) -->$/gm, (_, s) => { const [src, alt] = parts(s); return `![${alt}](${src})`; })}\n`.replace(/\]\(\//g, `](${ORIGIN}/`);

function body(p, pages) {
  if (!p.md.startsWith('## ')) throw new Error(`pages/${p.key}.md has words before its first heading, and they wouldn't show`);
  const sections = p.md.split(/^## /m).slice(1).map(section).join('\n');
  const above = p.key.startsWith('features/') ? '<nav class="docs-crumbs" aria-label="Breadcrumb"><ol><li><a href="/features/">Features</a></li><li aria-current="page">' + esc(p.name) + '</li></ol></nav>' : '';
  const facts = p.facts ? `<dl class="kit-facts">${p.facts.split(';').map(parts).map(([big, small]) => `<div><dt>${esc(small)}</dt><dd>${esc(big)}</dd></div>`).join('')}</dl>` : '';
  const show = p.demo ? demo(p) : p.picture ? image(parts(p.picture), true) : '';
  const next = p.next.split(' ').map((k) => {
    const to = pages.find((o) => o.key === k);
    if (!to) throw new Error(`pages/${p.key}.md leads on to ${k}, which isn't a page`);
    return `<li><a href="${to.url}"><strong>${esc(to.name)}</strong><span>${esc(to.summary)}</span></a></li>`;
  }).join('');
  return `<div class="kit">
<section class="kit-hero tex-plate${p.demo ? ' has-demo' : ''}" aria-labelledby="kit-h1"><div class="wrap">
<div class="kit-top">${above}<h1 id="kit-h1" class="hero-title">${esc(p.h1)}</h1><p class="lead">${esc(p.lead)}</p>
<div class="hero-cta-row">${link(p.primary, 'btn-primary')}${p.second ? link(p.second, 'btn-ghost') : ''}</div></div>
${show}${facts}</div></section>
${sections}
<section class="section-band kit-next tex-sinew" aria-labelledby="kit-next"><div class="wrap"><h2 id="kit-next" class="section-title">Keep looking</h2><ul class="sdk-list">${next}</ul></div></section>
</div>${p.demo ? '\n<script type="module" src="/assets/demo/__DEMO__/frame.js"></script>' : ''}`;
}

export function buildPages(root) {
  const site = path.join(root, 'site'), pages = loadPages(root);
  const template = fs.readFileSync(path.join(root, 'docs', 'template.html'), 'utf8').replace(/(<main id="main">)[\s\S]*(<\/main>)/, '$1\n{{BODY}}\n  $2');
  // A page that's gone from the list goes from the site too
  const before = fs.readFileSync(path.join(site, 'sitemap.xml'), 'utf8').split('<!-- pages -->')[1]?.split('<!-- /pages -->')[0] ?? '';
  for (const [, key] of before.matchAll(/<loc>https:\/\/[^/]+\/([^<]+)\/<\/loc>/g)) {
    if (!PAGES.includes(key)) for (const old of [`${key}/index.html`, `${key}.md`]) fs.rmSync(path.join(site, old), { force: true });
  }
  for (const p of pages) {
    const dir = path.join(site, p.key), image = p.card ?? (p.poster ? `/img/engine/${p.poster}-card.jpg` : '/og.png');
    const graph = [
      { '@type': 'WebPage', name: p.h1, description: p.summary, url: ORIGIN + p.url, image: ORIGIN + image, isPartOf: { '@type': 'WebSite', name: 'Artery', url: `${ORIGIN}/` }, author: { '@type': 'Person', name: 'Wynter Jones', url: 'https://wynter.ai' } },
      crumbs(...[['Artery', '/'], p.key.startsWith('features/') && ['Features', '/features/'], [p.name, p.url]].filter(Boolean)),
    ];
    const asked = p.md.split(/^## /m).find((s) => s.startsWith('Questions\n'));
    if (asked) graph.push({ '@type': 'FAQPage', mainEntity: asked.split(/^### /m).slice(1).map(ask).map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: plain(a).replace(/\s+/g, ' ') } })) });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), shell(template, { title: p.title, description: p.summary, url: p.url, md: `/${p.key}.md`, image, jsonld: { '@context': 'https://schema.org', '@graph': graph }, nav: '', body: body(p, pages) }));
    fs.writeFileSync(path.join(site, `${p.key}.md`), pageMarkdown(p));
  }
  between(site, 'sitemap.xml', '<!-- pages -->', '<!-- /pages -->', pages.map((p) => `  <url><loc>${ORIGIN}${p.url}</loc><priority>${p.key.includes('/') ? '0.8' : '0.9'}</priority></url>`).join('\n'));
  between(site, 'llms.txt', '<!-- pages -->', '<!-- /pages -->', pages.map((p) => `- [${p.name}](${ORIGIN}/${p.key}.md): ${p.summary}`).join('\n'));
  return pages.map((p) => `${p.key}/index.html`);
}

/** Every page gets the same menu, with the one you're on marked. */
export function menu(html, rel) {
  const here = `/${rel.replace(/index\.html$/, '')}`, at = MENU.find(([href]) => here.startsWith(href))?.[0];
  const items = (list) => list.map(([href, text]) => `\n          <li><a href="${href}"${href === here ? ' aria-current="page"' : href === at ? ' aria-current="true"' : ''}>${text}</a></li>`).join('');
  const fill = (cls, list) => {
    const was = html;
    html = html.replace(new RegExp(`(<ul class="${cls}">)[\\s\\S]*?(\\s*</ul>)`), (_, open, close) => open + items(list) + close);
    if (was === html && !was.includes(`<ul class="${cls}">`)) throw new Error(`${rel} has no ${cls} menu`);
  };
  fill('nav-links', MENU);
  fill('mobile-nav-list', [...MENU, ['/studio/', 'Open 3D Studio'], ['https://github.com/WynterJones/artery', 'Get the code']]);
  return html;
}
