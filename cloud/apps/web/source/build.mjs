// Builds the docs, plugin directory, download, privacy, terms, 404 and sitemap pages: node source/build.mjs
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Marked } from 'marked'
import { createHighlighter } from 'shiki'

const HERE = import.meta.dirname
const WEB = join(HERE, '..')
const PLUGINS = join(WEB, '../../../resources/plugins')
const BUILT_IN = ['dracula', 'moth', 'ember-icons', 'material-icons', 'catppuccin-icons']
const pluginFolder = (id) => BUILT_IN.includes(id) ? `launch/eoinforker.${id}` : `directory/${id}`
const SITE = 'https://ceruden.com'
const REPO = 'https://github.com/eoinforker/ceruden'
// Set to the published tag, such as 'v1.4.214', to turn the download page and install guide over to installers.
const RELEASE = 'v1.4.226'
const SIGNED = false
const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const slugOf = (s) =>
  s.toLowerCase().replace(/<[^>]+>|&\w+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const plain = (html) =>
  html.replace(/<[^>]+>/g, ' ').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'").replaceAll('&amp;', '&').replace(/\s+/g, ' ').replace(/ ([.,:;!?)])(?=\s|$)/g, '$1').trim()
const write = (path, text) => {
  mkdirSync(dirname(join(WEB, path)), { recursive: true })
  writeFileSync(join(WEB, path), text)
}

const home = readFileSync(join(WEB, 'index.html'), 'utf8')
const between = (from, to) => home.slice(home.indexOf(from), home.indexOf(to))
const absolute = (s) =>
  s.replaceAll('href="./', 'href="/').replaceAll('src="./', 'src="/').replace(/href="#(run|den|work)"/g, 'href="/#$1"')
    .replaceAll('href="#top"', 'href="/"')
const NAV = absolute(between('    <a class="skip"', '    <main'))
const FOOT = absolute(between('    <footer', '  </body>'))
const version = (file) => home.match(new RegExp(`${file.replace('.', '\\.')}\\?v=(\\d+)`))?.[1]
const asset = (file, v = version(file)) => `/${file}${v ? `?v=${v}` : ''}`

function page({ title, description, path, body, css = [], js = [], og = 'og-workspace.jpg?v=2', current, foot = true, index = true }) {
  const nav = current ? NAV.replaceAll(`<a href="${current}">`, `<a href="${current}" aria-current="page">`) : NAV
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    ${index ? `<link rel="canonical" href="${SITE}${path}" />` : '<meta name="robots" content="noindex" />'}
    <meta name="theme-color" content="#17a0df" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Ceruden" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${SITE}${path}" />
    <meta property="og:image" content="${SITE}/assets/${og}" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=3" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2" />
    <link rel="preload" href="/assets/fonts/Newsreader-Headline.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/assets/fonts/Geist-Latin.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="${asset('den.css', Math.max(Number(version('den.css') ?? 0), 9))}" />
    <link rel="stylesheet" href="${asset('foot.css')}" />
${css.map((f) => `    <link rel="stylesheet" href="/${f}" />\n`).join('')}    <script src="${asset('base.js')}" defer></script>
${foot ? `    <script src="${asset('dots.js')}" defer></script>\n` : ''}${js.map((f) => `    <script src="/${f}"${f === 'system.js' ? '' : ' defer'}></script>\n`).join('')}  </head>
  <body id="top">
${nav}${body}
${foot ? FOOT : ''}  </body>
</html>
`
}

/* Code colours: the site forbids inline styles, so each colour becomes a class. */
const INK = { c1: ['comment'], c2: ['keyword', 'storage'], c3: ['string'], c4: ['constant.numeric', 'constant.language'], c5: ['entity.name.function', 'support.function'], c6: ['entity.name.tag', 'support.type.property-name', 'variable.other.readwrite.alias'] }
const code = await createHighlighter({
  langs: ['bash', 'yaml', 'json'],
  themes: [{ name: 'ink', type: 'dark', fg: '#ffffff', bg: '#000000', settings: [{ settings: { foreground: '#ffffff' } }, ...Object.entries(INK).map(([k, scope]) => ({ scope, settings: { foreground: `#00000${k[1]}` } }))] }]
})
const COPY = '<button type="button" class="copy" data-copy aria-label="Copy"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15"/></svg></button>'
function block(text, lang) {
  const known = ['bash', 'yaml', 'json'].includes(lang)
  const inner = known
    ? code.codeToTokensBase(text, { lang, theme: 'ink' }).map((line) => line.map((t) => {
        const k = /^#00000([1-6])$/.exec(t.color ?? '')?.[1]
        return k ? `<i class="c${k}">${esc(t.content)}</i>` : esc(t.content)
      }).join('')).join('\n')
    : esc(text)
  return `<div class="code"><pre tabindex="0"><code>${inner}</code></pre>${COPY}</div>`
}

/* Keys read as Ctrl by default; docs.js swaps in the Mac symbols. */
const MAC = { Mod: '⌘', Shift: '⇧', Alt: '⌥', Enter: '↩', Ctrl: '⌃' }
const mac = (k) => k.split('+').map((x) => MAC[x] ?? x).join('')
const win = (k) => k.replace('Mod', 'Ctrl')
const key = (k) => `<kbd data-mac="${mac(k)}">${win(k)}</kbd>`
const KEYS = [
  ['Find your way', [['Search everything', 'Mod+K'], ['Go to a file', 'Mod+P'], ['Search in files', 'Mod+Shift+F'], ['Show or hide the left sidebar', 'Mod+B'], ['Show or hide the right sidebar', 'Mod+L'], ['File explorer', 'Mod+Shift+E'], ['Source control', 'Mod+Shift+G']]],
  ['Start something', [['New workspace', 'Mod+N'], ['New terminal', 'Mod+T'], ['New browser tab', 'Mod+Shift+B'], ['Dictate', 'Mod+E']]],
  ['Tabs and panes', [['Split right', 'Mod+D', 'Mod+Shift+D'], ['Split down', 'Mod+Shift+D', 'Alt+Shift+D'], ['Fill the window with one pane', 'Mod+Shift+Enter'], ['Close a tab', 'Mod+W'], ['Reopen a closed tab', 'Mod+Shift+T']]],
  ['Review', [['Next change', 'F7'], ['Previous change', 'Shift+F7'], ['Leave a comment', 'Mod+Shift+A'], ['Annotate a page', 'Mod+Shift+C', 'Alt+Shift+N']]]
]
const keysTable = () => KEYS.map(([name, rows]) => `<h2>${name}</h2>\n<div class="table"><table><thead><tr><th>What it does</th><th>Mac</th><th>Windows and Linux</th></tr></thead><tbody>${rows.map(([what, m, w]) => `<tr><td>${what}</td><td><kbd>${mac(m)}</kbd></td><td><kbd>${win(w ?? m)}</kbd></td></tr>`).join('')}</tbody></table></div>`).join('\n')

const agents = [...new Map([...home.matchAll(/<li><img src="\.\/(assets\/agents\/[^"]+)"[^>]*>([^<]+)<\/li>/g)].map(([, src, name]) => ({ src: `/${src}`, name })).map((a) => [a.name, a])).values()]
const agentGrid = () => `<ul class="agent-grid">${agents.map((a) => `<li><img src="${a.src}" width="28" height="28" alt="" loading="lazy" />${a.name}</li>`).join('')}</ul>`

const GROUPS = [
  ['Workspaces and projects', ['open', 'status', 'worktree', 'workspace', 'repo', 'project', 'file', 'search', 'reference', 'window']],
  ['Agents and terminals', ['terminal', 'agent', 'agent-context', 'chat', 'claude-teams', 'orchestration', 'mcp', 'skills', 'account', 'terminal-daemon']],
  ['Bots and schedules', ['bot', 'automations', 'google', 'gmail', 'calendar', 'contacts', 'drive', 'docs', 'sheets']],
  ['Browser', null],
  ['Issues', ['linear', 'jira']],
  ['Computer and phone', ['computer', 'emulator', 'speech']],
  ['Servers and other computers', ['serve', 'host', 'environment', 'pair', 'vm', 'ports', 'profile', 'diagnostics']],
  ['Plugins', ['plugin']]
]
const HOSTED = new Set(['auth', 'slack', 'artifacts'])
function commandList() {
  const all = JSON.parse(readFileSync(join(HERE, 'commands.json'), 'utf8')).filter((c) => !HOSTED.has(c.p.split(' ')[0]) && !(c.p === 'skills share'))
  const named = new Set(GROUPS.flatMap(([, list]) => list ?? []))
  return GROUPS.map(([name, list]) => {
    const rows = all.filter((c) => (list ? list.includes(c.p.split(' ')[0]) : !named.has(c.p.split(' ')[0])))
    return `<h3>${name}</h3>\n<div class="cmds">${rows.map((c) => `<details><summary><code>${esc(c.p)}</code><span>${esc(c.s.replace(/\ban Ceruden\b/g, 'a Ceruden'))}</span></summary><div class="code"><pre tabindex="0"><code>${esc([c.u, ...(c.e?.length ? ['', ...c.e] : [])].join('\n'))}</code></pre></div></details>`).join('')}</div>`
  }).join('\n')
}

const WIDTHS = { 'app-sizes': 2416, 'fast-window': 2360, 'app-phone': 2360, 'studio-cloud-dark': 2784, 'fast-window-dark': 2360 }
const HEIGHTS = { 'app-sizes': 787, 'fast-window': 952, 'app-phone': 952, 'studio-cloud-dark': 787, 'fast-window-dark': 952 }
const shot = (name, sizes) => `src="/assets/screens/${name}-1440.webp" srcset="/assets/screens/${name}-1440.webp 1440w, /assets/screens/${name}.webp?v=4 ${WIDTHS[name] ?? 2880}w" sizes="${sizes}" width="1440" height="${HEIGHTS[name] ?? 900}"`
let pictures = 0
const marked = new Marked({
  renderer: {
    heading({ tokens, depth, text }) {
      const custom = /\s*\{#([\w-]+)\}$/.exec(text)
      const inner = this.parser.parseInline(tokens).replace(/\s*\{#[\w-]+\}$/, '')
      return `<h${depth} id="${custom?.[1] ?? slugOf(inner)}">${inner}</h${depth}>\n`
    },
    code: ({ text, lang }) => `${block(text, lang)}\n`,
    link({ href, tokens }) {
      const inner = this.parser.parseInline(tokens)
      if (/^https?:/.test(href)) { return `<a href="${href}" target="_blank" rel="noopener">${inner}</a>` }
      if (href.startsWith('/')) { return `<a href="${href}">${inner}</a>` }
      const [to, hash] = href.split('#')
      links.push([current, to, hash])
      return `<a href="/docs/${to === 'index' ? '' : to}${hash ? `#${hash}` : ''}">${inner}</a>`
    },
    image: ({ href, text }) => `<figure><a href="/assets/screens/${href}.webp?v=4" target="_blank" aria-label="Open the full size picture: ${esc(text)}"><img ${shot(href, '(max-width: 860px) 100vw, 760px')} alt="${esc(text)}" ${pictures++ ? 'loading="lazy"' : 'fetchpriority="high"'} /></a></figure>`,
    blockquote({ tokens }) { return `<aside class="note">${this.parser.parse(tokens)}</aside>\n` },
    table(token) {
      const cell = (c, tag) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`
      return `<div class="table"><table><thead><tr>${token.header.map((c) => cell(c, 'th')).join('')}</tr></thead><tbody>${token.rows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`).join('')}</tbody></table></div>\n`
    }
  }
})
const links = []
let current = ''
function md(text) {
  let html = marked.parse(text.replace(/\{([A-Z]\w*(?:\+\w+)*)\}/g, (_, k) => key(k)))
  return html.replace(/<p><figure>/g, '<figure>').replace(/<\/figure><\/p>/g, '</figure>')
}
function render(text) {
  const out = []
  const re = /^@(?:(cards|tabs)\n([\s\S]*?)^@end|(agents|commands|keys))$/gm
  let at = 0
  for (const m of text.matchAll(re)) {
    out.push(md(text.slice(at, m.index)))
    at = m.index + m[0].length
    if (m[3] === 'agents') { out.push(agentGrid()) }
    if (m[3] === 'commands') { out.push(commandList()) }
    if (m[3] === 'keys') { out.push(keysTable()) }
    if (m[1] === 'cards') {
      out.push(`<div class="cards">${[...m[2].matchAll(/^- \[(.+?)\]\((.+?)\) (.+)$/gm)].map(([, t, u, d]) => { links.push([current, u]); return `<a href="/docs/${u}"><b>${esc(t)}</b><span>${esc(d)}</span></a>` }).join('')}</div>`)
    }
    if (m[1] === 'tabs') {
      const parts = m[2].split(/^-- (.+)$/m).slice(1)
      const names = parts.filter((_, i) => i % 2 === 0)
      const id = `t${out.length}-${slugOf(names[0])}`
      out.push(`<div class="tabs" data-tabs><div class="tab-list" role="tablist">${names.map((n, i) => `<button type="button" role="tab" id="${id}-${i}" aria-controls="${id}-p${i}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''} data-os="${slugOf(n)}">${n}</button>`).join('')}</div>${names.map((_, i) => `<div class="tab" role="tabpanel" id="${id}-p${i}" aria-labelledby="${id}-${i}"${i ? ' hidden' : ''}>${md(parts[i * 2 + 1])}</div>`).join('')}</div>`)
    }
  }
  out.push(md(text.slice(at)))
  return out.join('\n').replace(/<(h[23])>([^<]+)<\/\1>/g, (_, h, t) => `<${h} id="${slugOf(t)}">${t}</${h}>`)
}

/* Docs */
const TREE = [
  ['Get started', ['index', 'why-ceruden', 'faq', 'install', 'first-session', 'workspaces', 'switching']],
  ['Agents', ['agents', 'chat', 'sessions', 'memory', 'mcp', 'usage', 'queue']],
  ['Review and ship', ['review', 'ship', 'issues', 'browser']],
  ['Bots', ['bots', 'connectors', 'schedules', 'bot-safety']],
  ['Run anywhere', ['remote', 'ssh', 'cloud-computers', 'server', 'fast-window', 'phone']],
  ['Reference', ['commands', 'ceruden-yaml', 'secrets', 'shortcuts', 'terminal', 'plugins']],
  ['Help', ['privacy', 'troubleshooting']]
]
const docs = {}
for (const file of readdirSync(HERE).filter((f) => /^docs-\d+\.md$/.test(f)).sort()) {
  for (const part of readFileSync(join(HERE, file), 'utf8').replace(/^@released\n([\s\S]*?)^@source\n([\s\S]*?)^@done\n/gm, RELEASE ? '$1' : '$2').split(/^=== /m).filter(Boolean)) {
    const [head, ...rest] = part.split('\n')
    const [slug, title] = head.split(' | ')
    current = slug
    pictures = 0
    const [lead, ...body] = rest.join('\n').trim().split('\n\n')
    const html = render(body.join('\n\n'))
    docs[slug] = { slug, title, lead, html, leadHtml: md(lead), toc: [...html.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)].map(([, id, t]) => [id, t]) }
  }
}
const order = TREE.flatMap(([, list]) => list)
for (const slug of Object.keys(docs)) { if (!order.includes(slug)) { throw new Error(`${slug} is not in the docs menu`) } }
const url = (slug) => `/docs/${slug === 'index' ? '' : slug}`
const SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>'
const tree = (here) => TREE.map(([name, list]) => `<div><b>${name}</b>${list.map((s) => `<a href="${url(s)}"${s === here ? ' aria-current="page"' : ''}>${docs[s].title}</a>`).join('')}</div>`).join('')
for (const slug of order) {
  const d = docs[slug]
  const i = order.indexOf(slug)
  const step = (s, label, cls) => (s ? `<a class="${cls}" href="${url(s)}"><span>${label}</span><b>${docs[s].title}</b></a>` : '<span></span>')
  const group = TREE.find(([, list]) => list.includes(slug))[0]
  write(`docs/${slug}.html`, page({
    title: slug === 'index' ? 'Ceruden docs' : `${d.title} | Ceruden docs`, description: plain(d.leadHtml).slice(0, 170), path: url(slug), current: '/docs/',
    css: ['docs/docs.css'], js: ['docs/docs.js'], foot: false,
    body: `    <div class="docs">
      <aside class="side">
        <button type="button" class="find" data-find aria-label="Search the docs">${SEARCH}<span>Search</span><kbd>/</kbd></button>
        <button type="button" class="where" aria-expanded="false" aria-controls="tree" data-tree><span>${group}</span><b>${d.title}</b></button>
        <nav class="tree" id="tree" aria-label="Docs">${tree(slug)}</nav>
      </aside>
      <main id="main">
        <article>
          <h1>${d.title === 'Overview' ? 'Ceruden docs' : d.title}</h1>
          <div class="lead">${d.leadHtml}</div>
${d.html}
          <nav class="steps" aria-label="More pages">${step(order[i - 1], 'Back', 'prev')}${step(order[i + 1], 'Next', 'next')}</nav>
          <p class="edit"><a href="${REPO}/edit/main/cloud/apps/web/source" target="_blank" rel="noopener">Suggest a change</a><a href="${REPO}/issues" target="_blank" rel="noopener">Report a problem</a></p>
        </article>
      </main>
      ${d.toc.length > 1 ? `<nav class="toc" aria-label="On this page"><b>On this page</b>${d.toc.map(([id, t]) => `<a href="#${id}">${plain(t)}</a>`).join('')}</nav>` : ''}
    </div>
    <dialog class="search" data-search aria-label="Search the docs"><form method="dialog"><label>${SEARCH}<input type="search" placeholder="Search the docs" aria-label="Search the docs" autocomplete="off" spellcheck="false" /></label><button value="close">Esc</button></form><div class="hits" role="listbox" aria-label="Results"></div></dialog>
`
  }))
}
for (const [from, to, hash] of links) {
  if (!docs[to]) { throw new Error(`${from} links to a missing page: ${to}`) }
  if (hash && !docs[to].html.includes(`id="${hash}"`)) { throw new Error(`${from} links to a missing heading: ${to}#${hash}`) }
}
const sections = order.flatMap((slug) => {
  const d = docs[slug]
  const chunks = d.html.replace(/<div class="cmds">/g, '<div>').split(/(?=<h[23] id=")/)
  return chunks.map((chunk, i) => {
    const h = /^<h[23] id="([^"]+)">([\s\S]*?)<\/h[23]>/.exec(chunk)
    return { u: url(slug) + (h ? `#${h[1]}` : ''), p: d.title, h: h ? plain(h[2]) : '', x: `${i ? '' : `${plain(d.leadHtml)} `}${plain(chunk.replace(/^<h[23][\s\S]*?<\/h[23]>/, ''))}`.slice(0, 9000) }
  }).filter((s) => s.x || s.h)
})
write('docs/index.js', `window.cerudenDocs = ${JSON.stringify(sections)}\n`)

/* Plugins */
const KIND = { panels: 'Panels', themes: 'Themes', more: 'Icons and languages' }
const ORDER = ['toolbox', 'scratchpad', 'agent-board', 'system-monitor', 'den-run', 'cerulean', 'moth', 'dracula', 'catppuccin', 'tokyo-night', 'rose-pine', 'gruvbox', 'nord', 'ayu', 'one-dark-pro', 'kanagawa', 'everforest', 'ember-icons', 'material-icons', 'catppuccin-icons', 'more-languages']
const plugins = ORDER.map((id) => {
  const m = JSON.parse(readFileSync(join(PLUGINS, pluginFolder(id), 'ceruden-plugin.json'), 'utf8'))
  const c = m.contributes
  return { id, ...m, kind: c.themes ? 'themes' : c.panels ? 'panels' : 'more', worker: Boolean(m.worker ?? m.main ?? c.workers), languages: (c.syntaxes ?? []).map((l) => l.title) }
})
const picture = (p, s, big) => `<img src="/assets/plugins/${p.id}/${s.path.split('/').pop().replace(/\.webp$/, big ? '.webp' : '-s.webp')}?v=2" width="${big ? 1600 : 800}" height="${big ? 1000 : 500}" alt="${esc(s.alt)}"${big ? '' : ' loading="lazy"'} />`
const mark = (p, size) => `<img class="p-icon" src="/assets/plugins/${p.id}/icon.webp" width="${size}" height="${size}" alt="" />`
const card = (p) => `<a class="p-card" href="/plugins/${p.id}/">${picture(p, p.cover ?? p.screenshots[0])}<span class="p-id">${mark(p, 48)}<span><b>${esc(p.name)}</b><em>${esc(p.description)}</em></span></span></a>`
write('plugins/index.html', page({
  title: 'Plugins | Ceruden', description: 'A short list of plugins for Ceruden, each one made or tuned by us and tested in the app.', path: '/plugins/', current: '/plugins/', css: ['plugins/plugins.css?v=3'],
  body: `    <main id="main" class="wrap p-list">
      <header class="p-top"><h1><span class="line"><span>Plugins worth</span></span> <span class="line"><span>installing.</span></span></h1><p>We make a few and keep the list short. Every picture here is the plugin running in Ceruden.</p></header>
${Object.entries(KIND).map(([k, name]) => `      <section aria-labelledby="${k}"><h2 id="${k}">${name}</h2><div class="p-grid p-${k}">${plugins.filter((p) => p.kind === k).map(card).join('\n')}</div></section>`).join('\n')}
      <section class="p-make"><h2>Make your own.</h2><p>A theme is one small file. A panel is a page of code that sits in the sidebar.</p><a class="btn btn-cream" href="/docs/plugins">Read how</a></section>
    </main>
`
}))
const ACCESS = {
  data: ['Only data', 'It has no code. It can’t read your files or use the network.'],
  panel: ['Runs in a sandbox', 'It can’t read your files or use the network.'],
  worker: ['Runs code on your computer', 'It needs this to see your running agents or how busy your computer is. Ceruden asks you before it starts.']
}
const WHERE = { themes: 'Choose it in <b>Settings → Appearance</b>.', panels: 'Open it from the right sidebar.', more: 'Choose it in <b>Settings → Appearance</b>.', 'more-languages': 'Open a matching file and it’s highlighted.' }
for (const p of plugins) {
  const folder = `resources/plugins/${pluginFolder(p.id)}`
  const address = `${REPO}/tree/main/${folder}`
  const [access, detail] = ACCESS[p.kind !== 'panels' ? 'data' : p.worker ? 'worker' : 'panel']
  const own = p.author?.name ?? p.author
  const next = plugins[(ORDER.indexOf(p.id) + 1) % plugins.length]
  write(`plugins/${p.id}/index.html`, page({
    title: `${p.name} | Ceruden plugins`, description: p.description, path: `/plugins/${p.id}/`, current: '/plugins/', css: ['plugins/plugins.css?v=3'], js: ['plugins/plugins.js'],
    body: `    <main id="main" class="wrap p-one">
      <a class="p-back" href="/plugins/">All plugins</a>
      <header>${mark(p, 104)}<div><h1>${esc(p.name)}</h1><p>${esc(p.description)}</p></div></header>
      <div class="p-shots" data-shots><div class="p-stage">${p.screenshots.map((s, i) => `<figure${i ? ' hidden' : ''}>${picture(p, s, true)}</figure>`).join('')}</div>${p.screenshots.length > 1 ? `<div class="p-tabs" role="group" aria-label="Versions">${p.screenshots.map((s, i) => `<button type="button" aria-pressed="${i === 0}">${esc(s.caption ?? s.alt)}</button>`).join('')}</div>` : ''}</div>
      <div class="p-info">
        ${BUILT_IN.includes(p.id) ? `<section><h2>Use it</h2><ol><li>It comes with Ceruden, so there’s nothing to install.</li><li>${WHERE[p.kind]}</li></ol></section>` : `<section><h2>Install</h2><ol><li>In Ceruden, open <b>Settings → Plugins</b>.</li><li>Find <b>${esc(p.name)}</b> and select <b>${p.kind === 'panels' ? 'Review &amp; install' : 'Install'}</b>.</li><li>${WHERE[p.id] ?? WHERE[p.kind]}</li></ol></section>`}
        <dl><div><dt>Access</dt><dd><b>${access}</b>${detail}</dd></div>${p.languages.length ? `<div><dt>Languages</dt><dd>${esc(p.languages.join(', '))}</dd></div>` : ''}${typeof own === 'string' && own ? `<div><dt>Made by</dt><dd>${esc(own)}</dd></div>` : ''}<div><dt>Version</dt><dd>${p.version}</dd></div><div><dt>License</dt><dd>${esc(p.license.replaceAll(' AND ', ', '))}</dd></div><div><dt>Source</dt><dd><a href="${address}" target="_blank" rel="noopener">View on GitHub</a></dd></div></dl>
      </div>
      <a class="p-next" href="/plugins/${next.id}/"><span>Next</span>${mark(next, 40)}<b>${esc(next.name)}</b></a>
    </main>
`
  }))
}

/* Download, pricing, privacy, terms, 404 */
const PHONE = '<p class="get-phone">Ceruden runs on a computer. Open <b>ceruden.com/download</b> on your Mac, Windows or Linux machine.</p>'
const file = (name) => `${REPO}/releases/download/${RELEASE}/${name}`
const INSTALLERS = [
  ['macos', 'Mac with Apple silicon', 'M1 or later, macOS 13.4 or later', 'ceruden-macos-arm64.dmg'],
  ['macos', 'Mac with Intel', 'macOS 13.4 or later', 'ceruden-macos-x64.dmg'],
  ['windows', 'Windows', '64-bit Intel or AMD', 'ceruden-windows-setup.exe'],
  ['linux', 'Linux', 'AppImage, 64-bit Intel or AMD', 'ceruden-linux.AppImage']
]
const FAST = [
  ['Mac with Apple silicon', 'ceruden-chats-mac-arm64.zip'],
  ['Mac with Intel', 'ceruden-chats-mac-x64.zip'],
  ['Windows', 'ceruden-chats-windows-x64.zip'],
  ['Linux', 'ceruden-chats-linux-x64.tar.gz']
]
const OPEN_IT = `@tabs
-- macOS
1. Open the file and drag Ceruden to **Applications**, then open it.
${SIGNED ? '' : `2. macOS says it can’t check the app. Choose **Done**.
3. Go to **System Settings → Privacy & Security**, scroll down and choose **Open Anyway**.`}
-- Windows
1. Run the file you downloaded.
${SIGNED ? '' : '2. If Windows says it protected your PC, select **More info**, then **Run anyway**.'}
-- Linux
\`\`\`bash
chmod +x ceruden-linux.AppImage && ./ceruden-linux.AppImage
\`\`\`
@end`
const QUICK_INSTALL = `<section class="get-quick" aria-label="One-line installers">
        <div class="tabs" data-tabs>
          <div class="tab-list" role="tablist" aria-label="Install method">
            <button type="button" role="tab" id="qi-0" aria-controls="qi-p0" aria-selected="true" data-os="macos linux">macOS / Linux curl</button>
            <button type="button" role="tab" id="qi-1" aria-controls="qi-p1" aria-selected="false" tabindex="-1" data-os="windows">Windows PowerShell</button>
            <button type="button" role="tab" id="qi-2" aria-controls="qi-p2" aria-selected="false" tabindex="-1" data-os="homebrew">Homebrew</button>
            <button type="button" role="tab" id="qi-3" aria-controls="qi-p3" aria-selected="false" tabindex="-1" data-os="direct">Direct download</button>
          </div>
          <div class="tab" role="tabpanel" id="qi-p0" aria-labelledby="qi-0">
            ${block('curl -fsSL https://ceruden.com/install.sh | bash', 'bash')}
            <p class="qi-note">Detects Apple Silicon, Intel Mac or Linux x64 (.AppImage / .deb) over HTTPS and verifies SHA-256 checksums. Pin a tag with <code>CERUDEN_VERSION=${RELEASE}</code> or inspect <a href="/install.sh">install.sh</a>.</p>
          </div>
          <div class="tab" role="tabpanel" id="qi-p1" aria-labelledby="qi-1" hidden>
            ${block('irm https://ceruden.com/install.ps1 | iex', 'text')}
            <p class="qi-note">Downloads and verifies the 64-bit Windows installer over HTTPS (runs on Windows x64 and ARM64). Inspect <a href="/install.ps1">install.ps1</a>.</p>
          </div>
          <div class="tab" role="tabpanel" id="qi-p2" aria-labelledby="qi-2" hidden>
            ${block('brew tap eoinforker/ceruden https://github.com/eoinforker/ceruden && brew install --cask ceruden', 'bash')}
            <p class="qi-note">macOS Apple Silicon &amp; Intel cask. View <a href="${REPO}/blob/main/Casks/ceruden.rb" target="_blank" rel="noopener">Casks/ceruden.rb</a> or <a href="${REPO}/blob/main/Casks/README.md" target="_blank" rel="noopener">tap instructions</a>.</p>
          </div>
          <div class="tab" role="tabpanel" id="qi-p3" aria-labelledby="qi-3" hidden>
            <div class="qi-direct">${INSTALLERS.map(([, name, , f]) => `<a class="btn btn-glass btn-sm" href="${file(f)}">${name}</a>`).join('')}<a class="qi-all" href="#direct-downloads">All packages &amp; checksums ↓</a></div>
            <p class="qi-note">Published release <code>${RELEASE}</code>, plus Linux <code>.deb</code>, <code>.rpm</code>, and <code>SHA256SUMS.txt</code> below.</p>
          </div>
        </div>
      </section>`
if (RELEASE) { write('download.html', page({
  title: 'Download Ceruden', description: 'Start free, with no account or API key needed to try. 1-line installers and direct downloads for macOS, Windows and Linux.', path: '/download', css: ['plugins/plugins.css?v=3', 'docs/docs.css'], js: ['system.js', 'docs/docs.js'],
  body: `    <main id="main" class="wrap get">
      <header class="p-top"><h1><span class="line"><span>Get Ceruden.</span></span></h1><p>Start free, with no account or API key needed to try. Free and open source for macOS, Windows and Linux.</p>${PHONE}</header>
      ${QUICK_INSTALL}
      <ul class="get-files" id="direct-downloads">${INSTALLERS.map(([os, name, detail, f]) => `<li data-for="${os}"><div><b>${name}</b><span>${detail}</span></div><a class="btn btn-glass" href="${file(f)}" aria-label="Download for ${name}">Download</a></li>`).join('')}</ul>
      <p class="get-more">Not sure which Mac you have? Open <b>Apple menu → About This Mac</b>. On Linux you can also get a <a href="${file(`ceruden_${RELEASE.slice(1)}_amd64.deb`)}">.deb</a> or <a href="${file(`ceruden-${RELEASE.slice(1)}.x86_64.rpm`)}">.rpm</a>. There are no builds for Windows or Linux on ARM yet.</p>
      ${RELEASE === 'v1.4.224' ? `<p class="get-more"><b>Want something lighter?</b> The fast window is a small second app with your chats, bots, changes, files and terminals. It is a preview. Get it for ${FAST.map(([name, f]) => `<a href="${file(f)}">${name}</a>`).join(', ')}, or <a href="/docs/fast-window">see what it does</a>.</p>` : '<p class="get-more">Ceruden opens in its <a href="/docs/fast-window">fast window</a> with the full workspace one click away.</p>'}
      <div class="get-in">
        <div class="get-open"><h2>Open it the first time</h2>${SIGNED ? '' : '<p>These first builds aren’t signed with Apple or Microsoft yet, so your computer warns you once.</p>'}${render(OPEN_IT)}</div>
        <aside class="get-need"><h2>Then</h2><ul><li>Start free right away, with no account or API key needed to try</li><li>Bring Claude Code, Codex, Grok, Gemini or 30+ more agents whenever you’re ready</li><li><a href="/docs/first-session">Run your first agents</a></li></ul><p><a href="${file('SHA256SUMS.txt')}">Checksums for ${RELEASE}</a></p><p><a href="/docs/install#build-it-yourself">Build it yourself</a></p></aside>
      </div>
      <img class="get-shot" ${shot('studio-cloud-dark', '(max-width: 1248px) 100vw, 1200px')} alt="Ceruden dark studio workbench with workspaces, agent chats and diffs side by side" loading="lazy" />
    </main>
`
})) } else { write('download.html', page({
  title: 'Download Ceruden', description: 'Ceruden is free and open source. Build it for macOS, Windows or Linux with four commands.', path: '/download', css: ['plugins/plugins.css?v=3', 'docs/docs.css'], js: ['system.js', 'docs/docs.js'],
  body: `    <main id="main" class="wrap get">
      <header class="p-top"><h1><span class="line"><span>Get Ceruden.</span></span></h1><p>Free and open source, for macOS, Windows and Linux. Installers aren’t ready yet, so for now you build it yourself. Four commands, a few minutes.</p>${PHONE}</header>
      <div class="get-in">
        <div class="get-steps">
${[['Get the code', 'git clone https://github.com/eoinforker/ceruden.git'], ['Go into it', 'cd ceruden'], ['Install what it needs', 'pnpm install'], ['Start it', 'pnpm dev']].map(([t, c], i) => `          <section><h2><span>${i + 1}</span>${t}</h2>${block(c, 'bash')}</section>`).join('\n')}
        </div>
        <aside class="get-need"><h2>You’ll need</h2><ul><li>git</li><li>Node 24 and pnpm 12</li><li>macOS 13.4 or later, Windows, or Linux</li><li>A coding agent, such as Claude Code or Codex</li></ul><p><a href="/docs/install">Full steps for your system</a></p><p><a href="${REPO}/releases" target="_blank" rel="noopener">Watch for installers on GitHub</a></p></aside>
      </div>
      <img class="get-shot" ${shot('studio-cloud-dark', '(max-width: 1248px) 100vw, 1200px')} alt="Ceruden dark studio workbench with workspaces, agent chats and diffs side by side" loading="lazy" />
    </main>
`
})) }
const planChoice = '<label><span>Plan</span><select name="plan"><option value="cloud">Cloud, $15 a month</option><option value="pro">Pro, $39 a month</option><option value="team">Team, $45 a person</option></select></label>'
const listForm = (to, label, choosesPlan = false) => `<form class="join" method="post" action="${to}"><label><span>Email</span><input type="email" name="email" autocomplete="email" maxlength="254" placeholder="you@example.com" required /></label>${choosesPlan ? planChoice : ''}<label class="join-extra" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off" /></label><button class="btn btn-cream" type="submit">${label}</button></form>`
const PLAN_NAMES = ['Free', 'Cloud', 'Pro', 'Team']
const YES = '<span class="yes" role="img" aria-label="Yes">✓</span>'
const NO = '<span class="no" role="img" aria-label="No">–</span>'
const every = (value) => PLAN_NAMES.map(() => value)
const COMPARE = [
  ['Agents', [
    ['Agents at once', ['No limit', ...Array(3).fill('No limit')]],
    ['Claude Code, Codex and the rest', every(YES)],
    ['Your own AI plan or key, nothing added', every(YES)],
    ['Bots with memory', every(YES)],
    ['Schedules', every('No limit')],
    ['Projects', every('No limit')]
  ]],
  ['Where agents run', [
    ['Your own computer', every(YES)],
    ['Your own server or cloud account', every(YES)],
    ['Computers we run for you', [NO, YES, YES, YES]]
  ]],
  ['Cloud computers', [
    ['On at once', [NO, '5', '10', '10 each']],
    ['Biggest size', [NO, ...Array(3).fill('8 cores, 16 GB')]],
    ['Kept asleep, ready to wake', [NO, '10', '25', '25 each']],
    ['Hours a month on 2 cores, 4 GB', [NO, '400', '1,200', '1,000 each']],
    ['Hours a month on 4 cores, 8 GB', [NO, '200', '600', '500 each']],
    ['Hours a month on 8 cores, 16 GB', [NO, '100', '300', '250 each']],
    ['When hours run out', [NO, ...Array(3).fill('Pauses')]]
  ]],
  ['Shipping', [
    ['GitHub, GitLab, Linear and Jira', every(YES)],
    ['Review, checks and pull requests', every(YES)],
    ['Built-in browser', every(YES)],
    ['iPhone and Android simulators on your computer', every(YES)],
    ['Phone app', every(YES)],
    ['Plugins', every(YES)]
  ]],
  ['Safety', [
    ['Ask before risky actions', every(YES)],
    ['Scoped team sharing (Viewer, Chats, Collaborator)', every(YES)],
    ['Zero telemetry by default', every(YES)],
    ['Open source, MIT licensed', every(YES)],
    ['Use at work', every(YES)]
  ]],
  ['Billing', [
    ['Price', ['$0', '$15 a month', '$39 a month', '$45 a person']],
    ['One bill for everyone', [NO, NO, NO, YES]]
  ]]
]
const compareTable = `<table class="vs"><caption>Compare every plan.</caption><thead><tr><th scope="col">Feature</th>${PLAN_NAMES.map((name) => `<th scope="col">${name}</th>`).join('')}</tr></thead>${COMPARE.map(([group, rows]) => `<tbody><tr class="vs-group"><th scope="colgroup" colspan="5">${group}</th></tr>${rows.map(([name, cells]) => `<tr><th scope="row">${name}</th>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>`).join('')}</table>`
const planCard = ({ name, price, unit, line, points, button }) => `<section class="tier tier-${name.toLowerCase()}"><div class="tier-top"><h2>${name}</h2><strong>${price}</strong><span>${unit}</span></div><p>${line}</p><ul>${points.map((point) => `<li>${point}</li>`).join('')}</ul>${button}</section>`
const joinButton = '<a class="btn btn-line" href="#founding">Join the list</a>'
write('pricing.html', page({
  title: 'Pricing | Ceruden', description: 'Ceruden is free on your computer and free with your own server or cloud. Ceruden Cloud will start at $15 a month, and the founding list is open.', path: '/pricing', current: '/pricing', css: ['plugins/plugins.css?v=3'],
  body: `    <main id="main" class="wrap cost">
      <header class="p-top"><h1><span class="line"><span>Free on your machines.</span></span> <span class="line"><span>Cloud when you want it.</span></span></h1><p>Run as many agents as your computer can handle, for nothing. Want them to keep going with your laptop shut? We’ll run the computer.</p></header>
      <div class="tiers">
        ${planCard({ name: 'Free', price: '$0', unit: 'forever', line: 'On your computer, or your own server or cloud.', points: ['<b>No limit</b> on agents or schedules', '<b>Every</b> feature and plugin', '<b>One free cloud computer</b> with your own InstaBox account'], button: '<a class="btn btn-cream" href="/download">Get Ceruden</a>' })}
        ${planCard({ name: 'Cloud', price: '$15', unit: 'a month', line: 'For work that carries on overnight.', points: ['<b>No limit</b> on agents or schedules', '<b>5</b> computers at once', 'Up to <b>8 cores, 16 GB</b> each', 'Up to <b>400</b> working hours <small>With 2 cores. 200 with 4, 100 with 8.</small>'], button: joinButton })}
        ${planCard({ name: 'Pro', price: '$39', unit: 'a month', line: 'For agents that work day and night.', points: ['<b>No limit</b> on agents or schedules', '<b>10</b> computers at once', 'Up to <b>8 cores, 16 GB</b> each', 'Up to <b>1,200</b> working hours <small>With 2 cores. 600 with 4, 300 with 8.</small>'], button: joinButton })}
        ${planCard({ name: 'Team', price: '$45', unit: 'a person, a month', line: 'For people building together.', points: ['<b>No limit</b> on agents or schedules', '<b>10</b> computers at once each', 'Up to <b>8 cores, 16 GB</b> each', 'Up to <b>1,000</b> working hours a person, shared <small>With 2 cores. 500 with 4, 250 with 8.</small>'], button: joinButton })}
      </div>
      <section class="join-band" id="founding"><div><h2>Be first into Ceruden Cloud.</h2><p>Cloud, Pro and Team aren’t open yet. Join the founding list and we’ll email you when they are. No card and no charge.</p></div><div>${listForm('/founding', 'Join the founding list', true)}<small>We’ll only email you about Ceruden Cloud. <a href="/privacy">Privacy</a></small></div></section>
      ${compareTable}
      <section class="bill bill-three"><h2>What the hours get you.</h2><p>Several agents can share one computer, and it sleeps half an hour after they finish, so nights off cost you nothing.</p><ol>
        <li><h3>Cloud: about 18 hours every working day</h3><p>On 2 cores, 4 GB. On 4 cores, 8 GB, it’s about 9 hours.</p></li>
        <li><h3>Pro: day and night, all month</h3><p>One 2-core, 4 GB computer that never stops, with over 450 hours left. On 4 cores, 8 GB, it’s about 20 hours a day.</p></li>
        <li><h3>Team: about 45 hours each, every working day</h3><p>Spread over several 2-core, 4 GB computers. On 4 cores, 8 GB, it’s about 22 hours.</p></li>
      </ol></section>
      <section class="bill"><h2>How billing will work.</h2><ol>
        <li><h3>You pay for the computer</h3><p>Your agents use the Claude or ChatGPT plan you already have, or your own key. We add nothing on top.</p></li>
        <li><h3>Hours count while it’s on</h3><p>A computer goes to sleep half an hour after your agents finish. Asleep, it costs you no hours.</p></li>
        <li><h3>You know the number</h3><p>Your plan says how many hours you get, not a percentage of an allowance you can’t see.</p></li>
        <li><h3>The bill never grows</h3><p>When your hours run out, computers pause until next month or until you move up a plan.</p></li>
      </ol></section>
      <section class="asks"><h2>Fair questions.</h2>
        <div><h3>What do I still pay for?</h3><p>Your agents. Claude Code, Codex and the rest use the plan or key you already have. We don’t resell them or add a fee.</p></div>
        <div><h3>Will Ceruden use up my plan faster?</h3><p>Not in short chats. We sent the same messages to Claude Code and Codex with and without Ceruden, and it sent less each time. <a href="/docs/usage#uses-no-more-of-your-plan">See the figures</a></p></div>
        <div><h3>Can non-technical teammates join without a heavy setup?</h3><p>Yes. Share a bot or workspace with a scoped invite link (Viewer, Chats or Collaborator). PMs and designers get a clean chat, preview and approval view while engineers keep full worktrees and terminals. <a href="/docs/why-ceruden#role-based-team-sharing">How team roles work</a></p></div>
        <div><h3>How does Ceruden stay fast as workspaces grow?</h3><p>Ceruden pairs a native Rust fast window (~160 MB idle RAM) with a pure-Node headless engine, opening the full Studio workbench only when you ask for it. <a href="/docs/faq">Read the FAQ</a></p></div>
        <div><h3>How many agents can I run at once?</h3><p>As many as the computer can handle. Several agents can share one cloud computer, each in its own copy of the project.</p></div>
        <div><h3>What counts as a working hour?</h3><p>An hour with a 4-core, 8 GB computer switched on. A 2-core, 4 GB one counts half and an 8-core, 16 GB one counts double, so pick the size each job needs.</p></div>
        <div><h3>Do I lose my work when it sleeps?</h3><p>No. Your files stay on the computer, and it wakes when you open the workspace. If you cancel, we keep them for 30 days so you can take them with you.</p></div>
        <div><h3>Do I need the cloud at all?</h3><p>No. The free app does everything on your own computer. You can also bring your own server, or your own account with a cloud provider.</p></div>
        <div><h3>Can I cancel?</h3><p>Anytime. Your plan runs to the end of the month you paid for, and the free app keeps working.</p></div>
        <div><h3>Can you take it away later?</h3><p>No. It’s <a href="${REPO}/blob/main/LICENSE" target="_blank" rel="noopener">MIT licensed</a>, so the version you have is yours to keep, change and share.</p></div>
        <div><h3>How do you make money?</h3><p>We don’t yet. Ceruden Cloud is how we plan to: computers we run, for people who’d rather not look after their own.</p></div>
      </section>
    </main>
`
}))
for (const [name, title, text, form] of [
  ['founding-joined', 'You’re on the list.', 'We’ll email you when Ceruden Cloud is ready to try. Nothing to pay until then.', ''],
  ['founding-left', 'You’re off the list.', 'Your email address has been deleted.', ''],
  ['founding-leave', 'Leave the list.', 'Enter the email address you joined with and we’ll delete it.', listForm('/founding/leave', 'Delete my email')],
  ['founding-retry', 'That didn’t go through.', 'Check the email address, wait a minute and try once more.', listForm('/founding', 'Join the founding list', true)]
]) {
  write(`${name}.html`, page({
    title: `${title.replace(/\.$/, '')} | Ceruden`, description: text, path: `/${name}`, current: '', css: ['plugins/plugins.css?v=3'],
    body: `    <main id="main" class="wrap cost list-page"><header class="p-top"><h1><span class="line"><span>${title}</span></span></h1><p>${text}</p>${form}${name === 'founding-joined' ? '<p><a href="/founding-leave">Changed your mind?</a></p>' : ''}<a class="btn btn-glass" href="/download">Get the free app</a></header></main>
`
  }))
}
for (const [name, title, description] of [
  ['privacy', 'Privacy', 'What Ceruden keeps on your computer, what it sends elsewhere, and how to turn it off.'],
  ['terms', 'Terms', 'What you can do with Ceruden, what you are responsible for, and what we don’t promise.']
]) {
  current = `${name}-page`
  const text = readFileSync(join(HERE, `${name}.md`), 'utf8').split('\n').slice(2).join('\n')
  write(`${name}.html`, page({
    title: `${title} | Ceruden`, description, path: `/${name}`, css: ['docs/docs.css'],
    body: `    <main id="main" class="legal-page"><article><h1>${title}</h1>${md(text)}</article></main>
`
  }))
}
write('404.html', page({
  title: 'Page not found | Ceruden', description: 'That page is not here.', path: '/404', css: ['plugins/plugins.css?v=3'], index: false,
  body: `    <main id="main" class="lost wrap"><div class="lost-mark" aria-hidden="true"><svg viewBox="0 0 64 64"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M24 22 L16 10 L8 26.8 V30 L32 54 L56 30 V26.8 L48 10 L40 22" stroke-width="8"/><path d="M18.8 29.6 q3.2 3 6.4 0 M38.8 29.6 q3.2 3 6.4 0" stroke-width="4"/><path class="nose" d="M28.8 40.8 H35.2 L32 45 Z" stroke-width="2.8"/></g></svg></div><h1>Page not found.</h1><p>The page moved, or it was never here.</p><div class="btns"><a class="btn btn-cream" href="/">Go home</a><a class="btn btn-glass" href="/docs/">Read the docs</a></div></main>
`
}))

/* Plugin pictures, sitemap, robots, llms */
for (const p of plugins) { for (const s of p.screenshots) { if (!existsSync(join(PLUGINS, pluginFolder(p.id), s.path))) { throw new Error(`${p.id} is missing ${s.path}`) } } }
const posts = readdirSync(join(WEB, 'blog')).filter((f) => f.endsWith('.html') && !['index.html', 'post.html'].includes(f)).map((f) => `/blog/${f}`)
const all = ['/', '/pricing', '/download', ...order.map(url), '/plugins/', ...ORDER.map((id) => `/plugins/${id}/`), '/blog/', ...posts, '/brand/', '/privacy', '/terms']
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`)
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)
console.log(`${order.length} docs, ${plugins.length} plugins, ${all.length} pages in the sitemap`)
