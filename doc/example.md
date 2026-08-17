# The example app

`example/` is a runnable demo — *Atlas Agora*, a fictional philosophy-quotes product. It
exists so the config in the README can be checked against something real, and so the two
main scanners are exercised on every change.

```sh
cd example
node ../bin/knossos.js          # http://localhost:5757
node ../bin/knossos.js build    # writes example/knossos.html (gitignored)
```

No install step: the `.vue` files are never compiled and the app is never booted, knossos
only reads them.

```
example/
├── knossos.config.json
├── site/app/pages/              → app "Site", framework "nuxt"
│   ├── index.vue                → /
│   ├── about.vue                → /about
│   ├── philosophers/
│   │   ├── index.vue            → /philosophers
│   │   ├── create.vue           → /philosophers/create        [layout admin]
│   │   ├── [id].vue             → /philosophers/:id
│   │   └── [id]/
│   │       ├── edit.vue         → /philosophers/:id/edit      [layout admin]
│   │       └── quotes.vue       → /philosophers/:id/quotes
│   ├── quotes/                  → /quotes, /quotes/random [layout admin], /quotes/:id
│   ├── schools/                 → /schools, /schools/:id
│   └── themes/[slug].vue        → /themes/:slug
└── back-office/src/router/
    └── index.ts                 → app "Back-office", framework "module"
```

13 pages in 5 groups for `Site`, 3 routes in 2 groups for `Back-office`.

## What each part demonstrates

**Two scanners side by side.** `Site` uses `nuxt` — the tree above *is* the route table.
`Back-office` uses `module`: `index.ts` exports `allRoutes`, and the config maps its fields
(`path` → route, `name` → label, `file` → group). Being a `.ts` file, it is read through
`npx tsx`, which is why the first scan takes about a second.

**`basePath`.** `Back-office` declares `"basePath": "/admin"`, so its routes link to
`<base>/admin/moderation/quotes` while `Site` links to `<base>/moderation/…`-free paths at
the root.

**Nested dynamic routes.** `philosophers/[id].vue` and `philosophers/[id]/` coexist, which
is legal in Nuxt and produces `/philosophers/:id` alongside `/philosophers/:id/edit`.

**Layout badges.** Three pages declare `definePageMeta({ layout: 'admin' })` and get a
`layout admin` pill.

**Labels living in the code.** Every `Site` page but one declares its own
`definePageMeta({ title })`, and `Back-office` takes its labels from the `name` field of its
route table. What is left in the config is a single entry, `/quotes/random` — the one page
that declares no title, kept there to show the fallback path. Delete a title from a page and
knossos falls back to the route-derived label; add one where the config still has a key and
knossos tells you the key is now dead weight.

**Identifier plumbing.** Four shared identifiers are declared (`philosopherId`, `quoteId`,
`schoolId`, `themeSlug`). Each group maps its own route param to one of them, so `:id`
resolves to a philosopher under `Philosophes` and to a quote under `Citations`. Leave an
input empty and the matching routes stay unclickable on purpose.

**Environment inheritance.** `Local` and `Production` set their identifiers explicitly;
`Preprod` extends `Production` and redeclares only `philosopherId`, inheriting the rest.
Switch environments in the page and each keeps its own values.

## Keeping it honest

The demo is only useful while it matches the code. After touching a scanner, run it and
check the counts:

```sh
cd example && node ../bin/knossos.js build -o /tmp/atlas.html
grep -c '"p":"' /tmp/atlas.html    # 16 routes across both apps
```
