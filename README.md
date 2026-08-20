# knossos

The city of the labyrinth — a live map of your frontend pages.

`knossos` scans your frontend apps' routes and serves a hierarchical, clickable
route map: pages grouped by domain, environment switcher, shared identifier inputs that turn
dynamic routes (`:id`) into working links, and a text filter. The scan runs on every page
reload, so the map is always in sync with your file-based routing — no snapshot to regenerate.

## Install

```sh
pnpm add -D knossos
```

## Usage

```sh
knossos              # serve the map on http://localhost:5757
knossos -p 8080      # custom port
knossos --frozen     # serve the start-up scan, without re-scanning on reload
knossos build        # write a static knossos.html snapshot
knossos --help
```

`knossos` looks for an `knossos.config.json` next to where you run it (override with `--config`).

## Configuration

```jsonc
{
  "title": "Atlas Agora",
  // Language of knossos' own interface: "fr" (default) or "en". A switcher in the
  // page lets the reader change it; this only sets the one it opens on.
  "uiLanguage": "fr",
  // Link bases; a switcher shows up when there is more than one.
  // "params" holds this environment's identifier defaults; "extends" inherits
  // them from another environment and only overrides what it redeclares.
  "environments": [
    { "name": "Local", "base": "https://agora.local", "params": { "philosopherId": "1" } },
    {
      "name": "Production",
      "base": "https://agora-quotes.example.com",
      "params": { "philosopherId": "42" }
    },
    {
      "name": "Preprod",
      "base": "https://preprod.agora-quotes.example.com",
      "extends": "Production",
      "params": { "philosopherId": "7" }
    }
  ],
  // Shared identifier inputs, shown in the global filter bar. "default" is the
  // fallback used by any environment that does not set the param itself.
  "params": [
    { "key": "philosopherId", "label": "ID philosophe", "default": "" }
  ],
  // Locales of the mapped routes. Optional: omit for a single-locale app.
  // Routes are grouped, labelled and sorted by the default language.
  "languages": [
    { "code": "fr", "label": "Français" },
    { "code": "en", "label": "English" }
  ],
  "defaultLanguage": "fr",
  "apps": [
    {
      "name": "Site",
      "framework": "nuxt",             // scanner to use (only "nuxt" for now)
      "pagesDir": "site/app/pages",       // relative to the config file
      "basePath": "",                     // appended to the environment base
      // Optional per-group settings, keyed by first route segment
      // ("_root" for top-level pages). "params" maps a route param
      // to one of the shared identifiers above.
      "groups": {
        "philosophers": {
          "name": "Philosophes",
          "params": { "id": "philosopherId" }
        }
      },
      // Fallback labels for pages that declare none, keyed by route. Prefer
      // `definePageMeta({ title })` in the page itself — the code wins over this.
      "labels": {
        "/quotes/random": "Citation aléatoire"
      }
    }
  ]
}
```

Everything except `apps[].name`, `environments` and the scanner-specific fields (`pagesDir` for nuxt) is optional: groups
default to the first route segment, labels to the last one. Declare several apps to get an
app switcher.

Translated routes are supported through `{lang}`: `"basePath": "/{lang}"` switches the link
prefix, and `"fields": { "route": "paths.{lang}" }` reads one path per declared language, so
the same page shows as `/fr/avis-certifies` or `/en/certified-reviews` depending on the
switcher.

Page metadata is read from the code: `definePageMeta({ layout: '…' })` gives a layout badge,
`definePageMeta({ title: '…' })` gives the page's label. That title wins over the config, so
`labels` is only there for pages that declare none — and knossos warns about config labels
that match no route or that the code already supersedes.

Identifier values are resolved per environment, weakest layer first: the shared
`params[].default`, then the chain of environments named by `extends`, then the
environment's own `params`. Each environment keeps its own set of inputs in the page, so
switching environment restores its identifiers — including the ones you typed.

See [`example/`](example/) for a full config together with the demo app it describes. It runs
as is, no install needed:

```sh
cd example && node ../bin/knossos.js
```

Its `Site` app exercises the `nuxt` scanner (13 pages, three of them badged from
`definePageMeta`), its `Back-office` app the `module` one.

## Frameworks

Route discovery is scanner-based (`src/scanners/`), one scanner per `framework` value:

- **`nuxt`** (default) — file-based routing: every `.vue` under `pagesDir` is a page.
- **`module`** — code-declared routes: the app exports an array of route objects and the
  config maps its fields; knossos extracts them itself (through `npx tsx` for TypeScript
  modules), so the app needs no script and no manifest:

  ```json
  { "framework": "module", "module": "src/router/index.ts", "export": "allRoutes",
    "fields": { "route": "paths.fr", "label": "name", "groupBy": "file" } }
  ```

  `fields.route` names the path field (`:param` and `[param]` both work), `fields.label`
  a default label (config `labels` override), and `fields.groupBy` a field whose first
  path segment becomes the group.
- **`manifest`** — last-resort escape hatch for anything else: the app emits a JSON
  manifest (`{ "routes": [{ "route": "/quotes/[id]", "group": "quotes" }] }`) by whatever
  means, and knossos reads it via `"manifest": "path/to/knossos.routes.json"`.

The scanner interface — `(app, rootDir) => [{ route, groupKey, label?, badges }]` — is the
extension point for other frameworks.

## Documentation

This README is the tour; [`doc/`](doc/) is the reference — [CLI](doc/cli.md),
[configuration](doc/configuration.md), [scanners](doc/scanners.md) and a walkthrough of the
[example app](doc/example.md).

## Why not Nuxt DevTools?

DevTools' Pages tab lists routes of one app in dev. `knossos` is for the map view: several
apps side by side, domain grouping, human labels, per-environment deep links with real
identifiers filled in — and it works without booting the app.

## License

MIT
