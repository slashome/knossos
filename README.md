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
knossos build        # write a static knossos.html snapshot
knossos --help
```

`knossos` looks for an `knossos.config.json` next to where you run it (override with `--config`).

## Configuration

```jsonc
{
  "title": "Atlas Agora",
  // Link bases; a switcher shows up when there is more than one.
  "environments": [
    { "name": "Local", "base": "https://agora.local" },
    { "name": "Production", "base": "https://agora-quotes.example.com" }
  ],
  // Shared identifier inputs, shown in the global filter bar.
  "params": [
    { "key": "philosopherId", "label": "ID philosophe", "default": "42" }
  ],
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
      // Optional human labels, keyed by route.
      "labels": {
        "/philosophers": "Liste des philosophes"
      }
    }
  ]
}
```

Everything except `apps[].name`, `environments` and the scanner-specific fields (`pagesDir` for nuxt) is optional: groups
default to the first route segment, labels to the last one. Declare several apps to get an
app switcher. Pages declaring `definePageMeta({ layout: '…' })` get a layout badge.

See [`example/knossos.config.json`](example/knossos.config.json) for a full real-world config.

## Frameworks

Route discovery is scanner-based (`src/scanners/`), one scanner per `framework` value:

- **`nuxt`** (default) — file-based routing: every `.vue` under `pagesDir` is a page.
- **`manifest`** — framework-agnostic: the app emits a JSON manifest of its routes and
  knossos reads it (`"manifest": "path/to/knossos.routes.json"`). Use it for apps whose
  routes are declared in code, or for any framework knossos doesn't know yet:

  ```json
  { "routes": [{ "route": "/[slug]/presentation", "group": "organization", "label": "Présentation" }] }
  ```

  Only `route` is required (`:param` and `[param]` both work); `label` is a default that
  config `labels` override. See [`example/generate-manifest.ts`](example/generate-manifest.ts)
  for a generator to drop into the app.

The scanner interface — `(app, rootDir) => [{ route, groupKey, label?, badges }]` — is the
extension point for other frameworks.

## Why not Nuxt DevTools?

DevTools' Pages tab lists routes of one app in dev. `knossos` is for the map view: several
apps side by side, domain grouping, human labels, per-environment deep links with real
identifiers filled in — and it works without booting the app.

## License

MIT
