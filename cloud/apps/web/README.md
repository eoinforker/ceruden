# Ceruden Web (`cloud/apps/web`)

Static site for Ceruden: plain HTML, CSS and JavaScript with no dependencies and self-hosted fonts.

## Contents

- `base.js`, `den.css`, shared by the home page, blog and brand kit: navigation, entrances, the lit wordmark wall (`[data-relief]`) and design tokens
- `index.html`, `den.js`, home page
- `system.js`, puts the installer for your own computer first on the download page
- `demo.js`, `demo.css`, the interactive copy of the app on the home page. Its workspaces, chats and diffs are made up
- `blog/`, one static page per post. `post.html?post=<slug>` redirects old links
- `brand/`, logos, colors, type and the wall maker
- `tour.js`, `tour.css`, the four steps, feature rows, places and notes on the home page
- `scenes.css`, the six app scenes beside the feature lists
- `dots.js`, `foot.css`, pictures made of dots (`[data-dots]`) and the footer shared by the home page, blog and brand kit
- `source/`, the text of the docs, privacy and terms pages. `node source/build.mjs` turns it into `docs/`, `plugins/`, `download.html`, `privacy.html`, `terms.html`, `404.html`, `sitemap.xml` and `robots.txt`, reusing the header and footer of `index.html`. Run it after changing `source/`, `index.html` or a plugin in `resources/plugins`, and commit the result
- `docs/docs.css`, `docs/docs.js`, `plugins/plugins.css`, `plugins/plugins.js`, written by hand
- `assets/plugins/`, pictures of each plugin running
- `assets/screens/app-*.webp`, captures of the real app with demo data. Each has a `-1440` copy that pages load first
- `assets/mascots/*.webp`, the twenty companions
- `speculation.json`, asks the browser to fetch a page when someone is about to open it
- `_headers`, strict Content-Security-Policy and cache headers. Inline `style=""` is blocked, so set per-element values with classes or from JS. Files in `assets/` are cached for a year, so give changed files a new name
- `index.md`, `llms.txt`, plain text descriptions of the product
- `install.sh`, `install.ps1`, HTTPS-only one-line installers for macOS/Linux and Windows fetching published GitHub Releases with SHA-256 verification

## Local preview

```bash
python3 -m http.server 4173 --bind 127.0.0.1 --directory cloud/apps/web
```

## Deployment

Deploy this directory as **Cloudflare Workers Static Assets** (which applies `_headers` automatically). Keep account and project configuration and credentials outside this directory.
