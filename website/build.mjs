// Builds the site into ../_site. The docs pages come from the Markdown files
// in ../docs, so the website and GitHub always say the same.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Marked } from 'marked'

process.chdir(import.meta.dirname)
const out = '../_site'
const site = 'https://lakshitha1629.github.io/Castnody/'
const repo = 'https://github.com/lakshitha1629/Castnody'
const author = { '@type': 'Person', name: 'Lakshitha Perera', url: 'https://lakshitha1629.github.io/' }
const { version } = JSON.parse(readFileSync('../server/package.json', 'utf8'))

const docs = [
  {
    file: 'INSTALL.md', slug: 'install', label: 'Installation',
    title: 'Install a live streaming server on Linux | Castnody',
    description: 'Install Castnody on a Linux server with one command. Covers requirements, HTTPS, ports, updates, backups and common problems.',
  },
  {
    file: 'USER_GUIDE.md', slug: 'user-guide', label: 'User guide',
    title: 'User guide: encoders, signed links, viewers | Castnody',
    description: 'Connect an encoder, choose who can watch, set limits, and understand stream statuses and viewer numbers in Castnody.',
  },
  {
    file: 'RTMP_TO_HLS.md', slug: 'rtmp-to-hls', label: 'RTMP to HLS',
    title: 'How to turn RTMP into HLS on your own server | Castnody',
    description: 'Why browsers need HLS, how to convert an RTMP stream with FFmpeg or a self-hosted server, and which encoder settings matter.',
  },
  {
    file: 'EMBED.md', slug: 'embed-live-stream', label: 'Put a stream on a website',
    title: 'How to put a live stream on your website | Castnody',
    description: 'Play an HLS live stream on any web page with a short piece of code. Includes autoplay, private links and fixes for common problems.',
  },
  {
    file: 'API.md', slug: 'api', label: 'API and webhooks',
    title: 'Live streaming REST API and webhooks | Castnody',
    description: 'Create streams, read viewer numbers, make expiring playback links and receive signed webhooks with the Castnody REST API.',
  },
]

const css = readFileSync('site.css', 'utf8')
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/** Dates of the first and latest commit of a file */
function dates(file) {
  const log = execFileSync('git', ['log', '--follow', '--format=%cI', '--', file], { encoding: 'utf8' }).trim().split('\n')
  const now = new Date().toISOString()
  return { created: log.at(-1) || now, changed: log[0] || now }
}

function layout({ path, title, description, type = 'website', data, head = '', body, root = '../'.repeat(path.split('/').length - 1) }) {
  const nav = (slug) => `${root}docs/${slug}/`
  const meta = path === null ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${site}${path}">
<meta property="og:url" content="${site}${path}">`
  const json = data ? `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>` : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
${meta}
<meta name="theme-color" content="#081324">
<meta property="og:site_name" content="Castnody">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${site}media/share.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Castnody, live streaming on your own server">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="preload" href="${root}figtree.woff2" as="font" type="font/woff2" crossorigin>
${head}<style>
@font-face{font-family:Figtree;font-weight:300 900;font-display:swap;src:url(${root}figtree.woff2) format("woff2")}
${css}</style>
${json}
</head>
<body>
<header><div class="wrap">
  <a class="name" href="${root || './'}"><img src="${root}favicon.svg" width="34" height="34" alt="">castnody</a>
  <a class="optional" href="${root}#features">Features</a>
  <a href="${root}docs/">Docs</a>
  <a class="optional" href="${nav('api')}">API</a>
  <a class="optional" href="https://github.com/sponsors/lakshitha1629">Sponsor</a>
  <a class="gh" href="${repo}">GitHub</a>
  <a class="btn main" href="${root}#install">Install</a>
</div></header>

<main class="wrap">
${body}
</main>

<footer><div class="wrap">
  <nav aria-label="Documentation"><strong>Documentation</strong>
    ${docs.map((d) => `<a href="${nav(d.slug)}">${d.label}</a>`).join('\n    ')}
  </nav>
  <nav aria-label="Project"><strong>Project</strong>
    <a href="${repo}">Source code</a>
    <a href="${repo}/releases">Releases</a>
    <a href="${repo}/issues">Report a problem</a>
    <a href="https://github.com/sponsors/lakshitha1629">Sponsor</a>
  </nav>
  <p>Castnody ${version}. Free software under AGPL-3.0.<br>Made by <a href="${author.url}">${author.name}</a>.</p>
</div></footer>
</body>
</html>
`
}

const slugify = (text) => text.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-')

const marked = new Marked({
  renderer: {
    heading({ tokens, depth, text }) {
      return `<h${depth} id="${slugify(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`
    },
    link({ href, tokens }) {
      const [file, hash] = href.split('#')
      const doc = docs.find((d) => d.file === file)
      if (doc) href = `../${doc.slug}/${hash ? `#${hash}` : ''}`
      else if (file && !/^https?:/.test(file)) href = new URL(file, `${repo}/blob/main/docs/`).href
      return `<a href="${href}">${this.parser.parseInline(tokens)}</a>`
    },
    code({ text }) {
      return `<pre tabindex="0"><code>${escape(text)}</code></pre>\n`
    },
  },
  hooks: {
    // Wide tables scroll on their own instead of making the page wider.
    postprocess: (html) => html.replaceAll('<table>', '<div class="table" tabindex="0"><table>').replaceAll('</table>', '</table></div>'),
  },
})

function write(path, text) {
  mkdirSync(dirname(join(out, path)), { recursive: true })
  writeFileSync(join(out, path), text)
}

function breadcrumbs(...items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [['Castnody', ''], ...items].map(([name, path], i) => (
      { '@type': 'ListItem', position: i + 1, name, item: site + path })),
  }
}

rmSync(out, { recursive: true, force: true })
mkdirSync(out)
cpSync('../docs/media', join(out, 'media'), { recursive: true })
// The README shows the GIF. The website has the video.
rmSync(join(out, 'media/demo.gif'))
cpSync('../web/public/favicon.svg', join(out, 'favicon.svg'))
cpSync('node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2', join(out, 'figtree.woff2'))

const pages = []

const home = {
  path: '',
  title: 'Castnody: self-hosted live streaming server, RTMP to HLS',
  description: 'Free, open-source control panel for live video. RTMP in from any encoder, HLS out to any website, phone or TV, on your own server.',
}
write('index.html', layout({
  ...home,
  head: '<link rel="preload" href="media/demo-poster.webp" as="image" type="image/webp" fetchpriority="high">\n',
  body: readFileSync('home.html', 'utf8'),
  data: {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        '@id': `${site}#software`,
        name: 'Castnody',
        url: site,
        description: home.description,
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'Linux',
        softwareVersion: version,
        license: 'https://www.gnu.org/licenses/agpl-3.0.html',
        image: `${site}media/share.jpg`,
        screenshot: `${site}media/stream.png`,
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
        author,
        sameAs: repo,
      },
      {
        '@type': 'VideoObject',
        name: 'Castnody demo: from a new stream to a viewer’s phone',
        description: 'A stream is created, goes live, plays on a website and a phone, and gets a private link.',
        thumbnailUrl: `${site}media/demo-poster.jpg`,
        uploadDate: dates('../docs/media/castnody-demo.mp4').created,
        duration: 'PT1M31S',
        contentUrl: `${site}media/castnody-demo.mp4`,
      },
    ],
  },
}))
pages.push({ path: '', changed: dates('home.html').changed })

for (const doc of docs) {
  const path = `docs/${doc.slug}/`
  const source = `../docs/${doc.file}`
  const { created, changed } = dates(source)
  const links = docs.map((d) => `<a href="../${d.slug}/"${d === doc ? ' aria-current="page"' : ''}>${d.label}</a>`)
  write(`${path}index.html`, layout({
    ...doc, path, type: 'article',
    body: `<div class="doc">
<nav class="side" aria-label="Docs"><a href="../">All docs</a>${links.join('')}</nav>
<article>
${marked.parse(readFileSync(source, 'utf8'))}<p class="edit"><a href="${repo}/edit/main/docs/${doc.file}">Suggest a change to this page</a></p>
</article>
</div>`,
    data: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'TechArticle',
          headline: doc.title.split(' | ')[0],
          description: doc.description,
          url: site + path,
          image: `${site}media/share.jpg`,
          datePublished: created,
          dateModified: changed,
          author,
          about: { '@id': `${site}#software` },
        },
        breadcrumbs(['Docs', 'docs/'], [doc.label, path]),
      ],
    },
  }))
  pages.push({ path, changed })
}

write('docs/index.html', layout({
  path: 'docs/',
  title: 'Documentation: install, stream, embed and API | Castnody',
  description: 'Guides for running your own live streaming server with Castnody: installation, encoders, embedding a stream, and the REST API.',
  body: `<div class="doc-list">
<h1>Documentation</h1>
<ul>
${docs.map((d) => `<li><a href="${d.slug}/">${d.label}</a><p>${d.description}</p></li>`).join('\n')}
</ul>
</div>`,
  data: { '@context': 'https://schema.org', ...breadcrumbs(['Docs', 'docs/']) },
}))
pages.push({ path: 'docs/', changed: pages.map((p) => p.changed).sort((a, b) => new Date(a) - new Date(b)).at(-1) })

write('404.html', layout({
  // Served for any address, so relative links would break.
  path: null, root: '/Castnody/',
  title: 'Page not found | Castnody',
  description: 'This page does not exist.',
  body: `<div class="doc-list"><h1>Page not found</h1>
<p>The address may be mistyped, or the page has moved. Try the <a href="/Castnody/docs/">documentation</a> or the <a href="/Castnody/">front page</a>.</p></div>`,
}))

write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${site}${p.path}</loc><lastmod>${p.changed}</lastmod></url>`).join('\n')}
</urlset>
`)

// Stop the deploy if a page links to something that isn't there.
const broken = []
for (const file of readdirSync(out, { recursive: true }).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(join(out, file), 'utf8')
  for (const [, link] of html.matchAll(/\s(?:href|src|poster)="([^"]+)"/g)) {
    const url = new URL(link, new URL(file.replaceAll('\\', '/').replace('index.html', ''), site))
    if (!url.href.startsWith(site)) continue
    let target = join(out, url.pathname.slice('/Castnody/'.length))
    if (url.pathname.endsWith('/')) target = join(target, 'index.html')
    const ok = existsSync(target) && (!url.hash || readFileSync(target, 'utf8').includes(`id="${url.hash.slice(1)}"`))
    if (!ok) broken.push(`${file}: ${link}`)
  }
}
if (broken.length) {
  console.error(`Broken links:\n${broken.join('\n')}`)
  process.exit(1)
}
console.log(`Built ${pages.length} pages`)
