# Scanners

Route discovery is pluggable. One scanner per `framework` value, one file each in
`src/scanners/`. A scanner's only job is to answer *"which routes does this app have?"*;
grouping, labelling, sorting and rendering are shared downstream, in `src/scan.js`.

```js
// src/scanners/<framework>.js
export async function scanPages(app, rootDir) → [{ route, groupKey, label?, badges }]
```

| Field | Meaning |
| --- | --- |
| `route` | Normalised path, `:param` syntax, leading slash. |
| `routes` | Alternative to `route`: one path per language, keyed by code. |
| `groupKey` | Group this page belongs to, or `null` to let `scan.js` derive it. |
| `label` | Label read from the code; it wins over the config's `labels`. |
| `badges` | Optional strings rendered as pills next to the label. |

A scanner returns **either** `route` — one path shown in every language — **or** `routes`,
when the app declares translated paths. `scan.js` normalises the two: the default
language's path becomes the page's identity for grouping, labelling and sorting, and the
per-language map travels alongside for the switcher.

The third argument carries the resolved locales, `{ languages, defaultLanguage }`; scanners
with no notion of locale simply ignore it.

`app` is the raw entry from the config, `rootDir` the directory holding the config file —
resolve every path against it. Throw an `Error` with a message naming the app when
something is missing; the CLI surfaces it as is.

Both `[param]` and `:param` are accepted in inputs; `normalize()` (exported by
`manifest.js`) converts `[param]` to `:param` and `[...rest]` to `:rest*`.

## `nuxt` (default)

File-based routing. Every `.vue` file under `pagesDir` is a page.

```json
{ "name": "Site", "framework": "nuxt", "pagesDir": "site/app/pages" }
```

- `pages/index.vue` → `/`, `pages/about.vue` → `/about`
- `pages/philosophers/[id].vue` → `/philosophers/:id`
- `pages/docs/[...slug].vue` → `/docs/:slug*`
- a trailing `index` segment is dropped
- the group key is the first directory, or `_root` for a file at the top level

Each file is read to look for its `definePageMeta({ … })` block, which supplies two things:

- `layout` — any value other than `default` becomes a `layout <name>` badge;
- `title` — used as the page's label, ahead of the config's `labels`. This is where a
  page's human name belongs; the config is only a fallback for pages that declare none.

```vue
<script setup lang="ts">
definePageMeta({ layout: 'admin', title: 'Création d’un philosophe' })
</script>
```

### Titles held as i18n keys

Apps that translate their page titles do not put the text in the page — they put a key, and
resolve it at runtime. Two app fields let knossos do the same:

```json
{
  "framework": "nuxt",
  "pagesDir": "app/pages",
  "labelKey": "labelKey",
  "translations": "app/translations/{lang}.json"
}
```

`labelKey` names the metadata field holding the key; `translations` points at the locale
files, `{lang}` being substituted with each declared language, so labels follow the language
switcher just like paths do. Without `{lang}`, a single file is read and the label is not
translated.

A breadcrumb trail runs general → specific, so when the field appears several times in the
block the **last** occurrence is the one naming this page:

```js
definePageMeta({
  layout: 'admin',
  breadcrumb: [
    { labelKey: 'forms.breadcrumb', to: '/forms' },
    { labelKey: 'formEditor.breadcrumb', to: '' },   // ← this one
  ],
})
```

Interpolated keys (`` `foo.${type}` ``) cannot be resolved without running the app and are
skipped. A literal `title` outranks a key. A key that is missing from a locale file falls
back to the default language and is reported:

```
knossos: app "Workspace": "/certificates/:id" has no "de" translation for "certificate.title.update"
```

Detection is textual, not a parse: `definePageMeta` is a compiler macro, so the block is
matched with a regular expression and only string literals are seen. A title or layout
computed at runtime, or built from a variable, stays invisible — declare it inline. Should
the block not be found at all, the search falls back to the whole file, which keeps layouts
visible in pages whose metadata is too complex for the block match.

The scanner throws when `pagesDir` is missing from the config, and when the directory holds
no `.vue` file at all.

## `module`

Code-declared routes: the app already exports its route table, so knossos reads it directly
— no script to add, no manifest to keep in sync.

```json
{
  "name": "Back-office",
  "framework": "module",
  "module": "back-office/src/router/index.ts",
  "export": "allRoutes",
  "fields": { "route": "path", "label": "name", "groupBy": "file" }
}
```

| Field | Required | Default | Meaning |
| --- | --- | --- | --- |
| `module` | **yes** | — | Path to the module holding the routes. |
| `export` | no | `default` | Named export to read. |
| `fields.route` | no | `path` | Field holding the path. |
| `fields.label` | no | — | Field holding a default label. |
| `fields.groupBy` | no | — | Field whose **first path segment** becomes the group key. |

`fields` values are dotted paths, so a route table storing localised paths under
`paths.fr` is read with `"route": "paths.fr"`.

To map every locale at once rather than pinning one, put `{lang}` in the path and declare
the languages ([configuration.md](configuration.md#languages)):

```json
{ "fields": { "route": "paths.{lang}" }, "basePath": "/{lang}" }
```

Each declared code is substituted in turn, so a route table of `InternationalizedRoute`
objects yields one path per language and the page gains a language switcher. A code with no
matching path is reported and falls back to the default language.

`groupBy` is typically the component file: `"moderation/QuotesQueue.vue"` puts the route in
the `moderation` group. Without it, `scan.js` falls back to the first route segment.

**TypeScript modules** (`.ts`, `.mts`, `.cts`) are executed through `tsx`, fetched on demand
with `npx -y tsx`, because such route tables usually rely on extensionless imports that
native ESM cannot resolve. The subprocess runs with the config directory as its working
directory and times out after 60 seconds. JavaScript modules are imported directly, with a
cache-busting query so each scan sees the current file.

Two consequences: the module is **evaluated**, so it must be free of side effects worth
worrying about (it should be a data file); and each scan of a TypeScript module costs a
subprocess, which is what you feel on reload. Pinning `tsx` as a devDependency of the
scanned project avoids the fetch.

The scanner throws when `module` is missing, when the export is not a non-empty array, and
when an entry's `route` field is not a string (the message names the offending index).

## `manifest`

The escape hatch for anything the other two cannot reach: the app emits JSON by whatever
means, knossos reads it.

```json
{ "name": "Legacy", "framework": "manifest", "manifest": "build/knossos.routes.json" }
```

```json
{
  "routes": [
    { "route": "/quotes/[id]", "group": "quotes", "label": "Détail", "badges": ["legacy"] }
  ]
}
```

A bare array works too. Only `route` is required; `group`, `label` and `badges` are
optional. This is the one scanner that needs the app to produce something, so it is also
the one that can go stale — prefer `nuxt` or `module` when either fits.

## Adding a scanner

1. Write `src/scanners/<framework>.js` exporting `scanPages(app, rootDir)`.
2. Register it in the `SCANNERS` map at the top of `src/scan.js`.
3. Document its config fields here.

Nothing else changes: an unknown `framework` is already rejected with the list of supported
values, and everything after route discovery is common.
