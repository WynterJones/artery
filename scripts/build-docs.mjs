// Turn docs/ into the /docs/ pages, a markdown copy of each article, docs.md, the sitemap and the
// article list in llms.txt. docs/nav.json sets the order. One file per article, so nothing drifts.
import fs from 'node:fs';
import path from 'node:path';

export const ORIGIN = 'https://artery.wynter.ai';

export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const plain = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[`*]/g, '');
export const slugify = (s) => plain(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function inline(src) {
  return src.split(/(`[^`]+`)/).map((bit) => {
    if (bit.startsWith('`') && bit.length > 2) {
      // Long code wraps on a phone. Short code stays on one line.
      return `<code${bit.length > 24 ? ' class="code-sig"' : ''}>${esc(bit.slice(1, -1))}</code>`;
    }
    return esc(bit).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }).join('').replace(/\[((?:(?!\]\().)+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
}

const cells = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());

function table(rows) {
  const head = cells(rows[0]);
  const body = rows.slice(2).map((row) => {
    const c = cells(row);
    if (c.length !== head.length) throw new Error(`table row has ${c.length} cells, not ${head.length}: ${row}`);
    // Wide text gets its own line when the table stacks on a phone. Short facts sit beside their label.
    const tds = c.map((v, i) => (i === 0
      ? `<td class="col-key">${inline(v)}</td>`
      : `<td data-label="${esc(plain(head[i]))}"${plain(v).length > 26 ? ' class="col-span"' : ''}>${inline(v)}</td>`));
    return `<tr>${tds.join('')}</tr>`;
  });
  return `<div class="table-shell" tabindex="0" role="region" aria-label="${esc(plain(head.join(', ')))}"><table class="cmp-table"><thead><tr>${
    head.map((h) => `<th scope="col">${inline(h)}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div>`;
}

// The subset of markdown these docs use. Anything else throws, so a page can't quietly render wrong.
export function render(md) {
  const lines = md.split('\n');
  const html = [];
  const sections = [];
  let i = 0;
  const take = (test) => {
    const out = [];
    while (i < lines.length && test(lines[i])) out.push(lines[i++]);
    return out;
  };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.startsWith('```')) {
      i++;
      const code = take((l) => !l.startsWith('```'));
      if (i === lines.length) throw new Error('a code block never closes');
      i++;
      html.push(`<pre class="code-block" tabindex="0"><code>${esc(code.join('\n'))}</code></pre>`);
    } else if (line.startsWith('## ')) {
      const text = line.slice(3);
      const id = slugify(text);
      if (sections.some((s) => s.id === id)) throw new Error(`two sections are called "${text}"`);
      sections.push({ id, text: plain(text) });
      html.push(`<h2 id="${id}">${inline(text)}</h2>`);
      i++;
    } else if (line.startsWith('|')) {
      html.push(table(take((l) => l.startsWith('|'))));
    } else if (line.startsWith('- ')) {
      html.push(`<ul>${take((l) => l.startsWith('- ')).map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`);
    } else if (/^\d+\. /.test(line)) {
      html.push(`<ol>${take((l) => /^\d+\. /.test(l)).map((l) => `<li>${inline(l.replace(/^\d+\. /, ''))}</li>`).join('')}</ol>`);
    } else if (/^(#|>|\s|<|\*|!)/.test(line)) {
      throw new Error(`markdown these docs don't support: ${line}`);
    } else {
      html.push(`<p>${inline(take((l) => l.trim() && !/^(```|## |\||- |\d+\. )/.test(l)).join(' '))}</p>`);
    }
  }
  return { html: html.join('\n'), sections };
}

export function loadDocs(root) {
  const dir = path.join(root, 'docs');
  const nav = JSON.parse(fs.readFileSync(path.join(dir, 'nav.json'), 'utf8'));
  const articles = [];
  for (const cat of nav.categories) {
    for (const group of cat.groups) {
      group.items = group.articles.map((slug) => {
        const key = `${cat.id}/${slug}`;
        const m = fs.readFileSync(path.join(dir, `${key}.md`), 'utf8').match(/^---\ntitle: (.+)\nsummary: (.+)\n---\n([\s\S]+)$/);
        if (!m) throw new Error(`docs/${key}.md needs a title and a summary`);
        const a = { key, url: `/docs/${key}/`, title: m[1], summary: m[2], md: m[3].trim(), cat, group };
        try { Object.assign(a, render(a.md)); } catch (e) { throw new Error(`docs/${key}.md: ${e.message}`); }
        articles.push(a);
        return a;
      });
    }
  }
  return { nav, articles };
}

const chevron = '<svg class="docs-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';

function sidebar(nav, here, catId) {
  const cats = nav.categories.map((cat) => {
    const groups = cat.groups.map((g) => `<p class="docs-group" id="nav-${cat.id}-${slugify(g.title)}">${esc(g.title)}</p><ul aria-labelledby="nav-${cat.id}-${slugify(g.title)}">${g.items.map((a) => {
      const on = a.key === here?.key;
      const subs = on && a.sections.length > 1
        ? `<ul class="docs-sections" aria-label="On this page">${a.sections.map((s) => `<li><a href="#${s.id}">${esc(s.text)}</a></li>`).join('')}</ul>` : '';
      return `<li><a class="docs-link-row" href="${a.url}"${on ? ' aria-current="page"' : ''}>${esc(a.title)}</a>${subs}</li>`;
    }).join('')}</ul>`).join('');
    return `<details${cat.id === catId ? ' open' : ''}><summary>${chevron}<span>${esc(cat.title)}</span></summary><div class="docs-cat">${groups}</div></details>`;
  }).join('\n');
  return `<nav class="docs-nav" id="docs-nav" popover aria-label="Documentation">
<a class="docs-link-row docs-home" href="/docs/"${here || catId ? '' : ' aria-current="page"'}>All docs</a>
${cats}
</nav>`;
}

export function shell(template, { title, description, url, md, jsonld, body, nav, image = '/og.png' }) {
  const slots = {
    TITLE: esc(title), DESCRIPTION: esc(description), URL: ORIGIN + url, MD: md,
    JSONLD: JSON.stringify(jsonld).replace(/</g, '\\u003c'), IMAGE: ORIGIN + image, NAV: nav, BODY: body,
  };
  return template.replace(/\{\{([A-Z]+)\}\}/g, (_, k) => {
    if (slots[k] === undefined) throw new Error(`docs/template.html asks for ${k}`);
    return slots[k];
  });
}

const author = { '@type': 'Person', name: 'Wynter Jones', url: 'https://wynter.ai' };
export const crumbs = (...list) => ({
  '@type': 'BreadcrumbList',
  itemListElement: list.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: ORIGIN + url })),
});
const absolute = (md) => md.replace(/\]\(\//g, `](${ORIGIN}/`);

export const articleMarkdown = (a) => `# ${a.title}\n\n${a.summary}\n\n${absolute(a.md)}\n`;

/** Rewrite the part of a file between two markers, and leave the rest alone. */
export function between(site, file, open, close, text) {
  const full = path.join(site, file);
  const src = fs.readFileSync(full, 'utf8');
  const a = src.indexOf(open);
  const b = src.indexOf(close);
  if (a < 0 || b < a) throw new Error(`${file} lost its ${open} marker`);
  fs.writeFileSync(full, `${src.slice(0, a + open.length)}\n${text}\n${src.slice(b)}`);
}

export function buildDocs(root) {
  const site = path.join(root, 'site');
  const out = path.join(site, 'docs');
  const { nav, articles } = loadDocs(root);
  const template = fs.readFileSync(path.join(root, 'docs', 'template.html'), 'utf8');
  const pages = [];
  const write = (rel, text) => {
    const file = path.join(site, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    if (rel.endsWith('.html')) pages.push(rel);
  };
  fs.rmSync(out, { recursive: true, force: true });

  const cards = nav.categories.map((cat) => `<section class="card docs-card"><h2><a href="/docs/${cat.id}/">${esc(cat.title)}</a></h2><p>${esc(cat.summary)}</p>${
    cat.groups.map((g) => `<h3>${esc(g.title)}</h3><ul>${g.items.map((a) => `<li><a href="${a.url}">${esc(a.title)}</a></li>`).join('')}</ul>`).join('')}</section>`).join('\n');
  write('docs/index.html', shell(template, {
    title: 'Artery Docs: build 2D and 3D browser games',
    description: 'Set up Artery, draw 2D and 3D scenes, add sound, saves and multiplayer, turn paintings into game art and ship it.',
    url: '/docs/', md: '/docs.md',
    jsonld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Artery Docs', url: `${ORIGIN}/docs/`, author },
    nav: sidebar(nav, null, ''),
    body: `<div class="docs-intro" data-moved="${esc(JSON.stringify(nav.moved))}"><h1 class="hero-title">Artery Docs</h1><p class="lead">New here? <a href="/docs/start/setup/">Set up Artery</a>, then <a href="/docs/start/new-game/">start a game</a>.</p></div><div class="docs-cards">${cards}</div>`,
  }));

  for (const cat of nav.categories) {
    write(`docs/${cat.id}/index.html`, shell(template, {
      title: `${cat.title} | Artery Docs`, description: cat.summary, url: `/docs/${cat.id}/`, md: '/docs.md',
      jsonld: { '@context': 'https://schema.org', ...crumbs(['Docs', '/docs/'], [cat.title, `/docs/${cat.id}/`]) },
      nav: sidebar(nav, null, cat.id),
      body: `<article class="card docs-article"><nav class="docs-crumbs" aria-label="Breadcrumb"><ol><li><a href="/docs/">Docs</a></li><li aria-current="page">${esc(cat.title)}</li></ol></nav><h1>${esc(cat.title)}</h1><p class="docs-summary">${esc(cat.summary)}</p>${
        cat.groups.map((g) => `<h2 id="${slugify(g.title)}">${esc(g.title)}</h2><ul class="docs-list">${g.items.map((a) => `<li><a href="${a.url}">${esc(a.title)}</a><span>${esc(a.summary)}</span></li>`).join('')}</ul>`).join('')}</article>`,
    }));
  }

  articles.forEach((a, i) => {
    const graph = [
      { '@type': 'TechArticle', headline: a.title, description: a.summary, url: ORIGIN + a.url, author },
      crumbs(['Docs', '/docs/'], [a.cat.title, `/docs/${a.cat.id}/`], [a.title, a.url]),
    ];
    if (a.key === 'reference/faq') {
      graph.push({ '@type': 'FAQPage', mainEntity: a.md.split(/^## /m).slice(1).map((qa) => {
        const [q, ...rest] = qa.split('\n');
        return { '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: plain(rest.join(' ')).trim() } };
      }) });
    }
    const step = (b, label, cls) => (b ? `<a class="${cls}" href="${b.url}"><span>${label}</span>${esc(b.title)}</a>` : '');
    write(`docs/${a.key}/index.html`, shell(template, {
      title: `${a.title} | Artery Docs`, description: a.summary, url: a.url, md: `/docs/${a.key}.md`,
      jsonld: { '@context': 'https://schema.org', '@graph': graph },
      nav: sidebar(nav, a, a.cat.id),
      body: `<article class="card docs-article"><nav class="docs-crumbs" aria-label="Breadcrumb"><ol><li><a href="/docs/">Docs</a></li><li><a href="/docs/${a.cat.id}/">${esc(a.cat.title)}</a></li><li><a href="/docs/${a.cat.id}/#${slugify(a.group.title)}">${esc(a.group.title)}</a></li></ol></nav>
<h1>${esc(a.title)}</h1><p class="docs-summary">${esc(a.summary)}</p>
${a.html}</article>
<nav class="docs-pager" aria-label="More articles">${step(articles[i - 1], 'Previous', 'is-prev')}${step(articles[i + 1], 'Next', 'is-next')}</nav>`,
    }));
    write(`docs/${a.key}.md`, articleMarkdown(a));
  });

  write('docs.md', `# Artery Docs\n\nEvery article in one file. Read them one at a time at ${ORIGIN}/docs/.\n\n${nav.categories.map((cat) => `# ${cat.title}\n\n${cat.summary}\n\n${
    cat.groups.flatMap((g) => g.items).map((a) => `## ${a.title}\n\n${a.summary}\n\n${absolute(a.md).replace(/^## /gm, '### ')}`).join('\n\n')}`).join('\n\n')}\n`);

  between(site, 'sitemap.xml', '<!-- docs -->', '<!-- /docs -->', ['/docs/', ...nav.categories.map((c) => `/docs/${c.id}/`), ...articles.map((a) => a.url)]
    .map((u) => `  <url><loc>${ORIGIN}${u}</loc><priority>${u === '/docs/' ? '0.9' : '0.6'}</priority></url>`).join('\n'));
  between(site, 'llms.txt', '<!-- docs -->', '<!-- /docs -->', nav.categories.map((cat) => `\n### ${cat.title}\n\n${
    cat.groups.flatMap((g) => g.items).map((a) => `- [${a.title}](${ORIGIN}/docs/${a.key}.md): ${a.summary}`).join('\n')}`).join('\n'));
  return pages;
}
