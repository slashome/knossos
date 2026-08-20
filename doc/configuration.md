# Configuration

`knossos` reads a single JSON file, `knossos.config.json` by default, looked up from the
directory you run the command in (override with `--config`).

**Every path in the file is relative to the config file itself**, not to the working
directory. A config in `example/` that says `"pagesDir": "site/app/pages"` means
`example/site/app/pages`.

## Top level

| Field | Required | Default | Meaning |
| --- | --- | --- | --- |
| `title` | no | `"Knossos"` | Page title and `<title>`. |
| `uiLanguage` | no | `"fr"` | Language knossos' own interface opens in. |
| `environments` | **yes** | — | Link bases. A switcher appears when there is more than one. |
| `params` | no | `[]` | Shared identifier inputs shown in the filter bar. |
| `languages` | no | `[]` | Locales of the mapped routes. A switcher appears when there is more than one. |
| `defaultLanguage` | no | first language | The locale the map opens on. |
| `apps` | **yes** | — | The apps to scan. A switcher appears when there is more than one. |

`environments` and `apps` must both be non-empty arrays, otherwise the config is rejected.

## `environments[]`

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | **yes** | Label on the switcher. Must be unique across environments. |
| `base` | **yes** | Origin prepended to every link, e.g. `https://example.com`. |
| `params` | no | This environment's identifier values, keyed by `params[].key`. |
| `extends` | no | Name of another environment to inherit identifiers from. |

Rejected at load time: a missing `name` or `base`, a duplicate `name`, an `extends` naming
an unknown environment, a cycle in the `extends` chain, and a key in `params` that is not
declared in the top-level `params`.

The final URL of a link is `environment.base + app.basePath + route`.

## `params[]`

The shared identifiers. They are global — one input per key, reused by every app — and each
environment keeps its own values, so switching environment restores that environment's
identifiers, including the ones you typed.

| Field | Required | Meaning |
| --- | --- | --- |
| `key` | **yes** | Referenced by `environments[].params` and `apps[].groups[].params`. |
| `label` | **yes** | Text of the input's label. |
| `default` | no | Fallback value for environments that do not set the key. |

### Resolution order

Values are layered, weakest first:

1. the shared `params[].default`,
2. the chain of environments named by `extends`, walked from the furthest ancestor down,
3. the environment's own `params`.

So a `Preprod` that extends `Production` inherits every production identifier and overrides
only what it redeclares. All values are coerced to strings; an absent one becomes `""`.

A route parameter with no value is **not** turned into a link — the row shows the raw
`:param` so it is obvious something is missing. Fill the input and the route becomes
clickable, with the value URL-encoded.

## `uiLanguage`

The language of knossos' own chrome — subtitle, section headings, search placeholder, mode
tag, empty state. Not to be confused with [`languages`](#languages), which is about the
routes being mapped.

```jsonc
"uiLanguage": "en"
```

Available: `fr` (default), `en`. An unknown code is rejected with the list of the ones
knossos translates.

There is **one language control** in the page, top right, and it drives everything at once:
the routes, their labels and the interface. What it offers depends on the config — the
locales of [`languages`](#languages) when they are declared, knossos' own otherwise.

`uiLanguage` therefore plays two roles: the language the page opens in when no route locale
is declared, and the fallback for the chrome when the reader picks a content language
knossos does not translate. Selecting *Deutsch* on an app that maps German routes shows the
German paths with the interface in `uiLanguage`.

That menu also holds the theme button. **Dark is the default**, light is opt-in, and the
choice is remembered in `localStorage` — so it survives reloads and applies to `build`
snapshots too. There is no config key for it: the theme belongs to whoever reads the page,
not to the project.

Labels knossos derives itself are interface text and follow the switcher: `/` shows as
*Accueil* or *Home*, a route ending in a parameter as *Détail* or *Details*, the top-level
group as *Racine* or *Root*. Labels you wrote — in `definePageMeta({ title })`, a route
table, or the config's `labels` — are yours and are never translated.

Adding a language is a single entry in `src/i18n.js`; nothing else references the strings.

## `languages[]`

For apps whose routes are translated — `/fr/avis-certifies` and
`/en/certified-reviews` being the same page. Declare the locales once and they become the
choices of the page's language control; leave the key out and knossos knows nothing about
locales, which is the right setting for a single-locale app.

```jsonc
"languages": [
  { "code": "fr", "label": "Français" },
  { "code": "en", "label": "English" }
],
"defaultLanguage": "fr"
```

`code` is required and must be unique; `label` defaults to the uppercased code. A bare
string is accepted as shorthand for `{ "code": … }`. `defaultLanguage` must name a declared
code and defaults to the first one.

The default language is the map's backbone: routes are **grouped, labelled and sorted** by
their default-language path, so switching language re-labels the links without reshuffling
the page. `labels` keys are therefore written in the default language too.

Two places consume the selected language, both through the `{lang}` placeholder:

| Where | Example | Effect |
| --- | --- | --- |
| `apps[].basePath` | `"/{lang}"` | Link prefix follows the switcher: `/fr`, `/en`… |
| `apps[].fields.route` (`module` scanner) | `"paths.{lang}"` | One path read per declared language. |

Using `{lang}` without declaring `languages` is an error, not a silent no-op. A route
missing a translation falls back to its default-language path, and knossos warns once per
run:

```
knossos: app "Commercial": "/:slug/presentation" has no "pt" path
```

Scanners with no notion of locale (`nuxt`, `manifest`) return one path per route, shown as
is in every language — so a `basePath` of `/{lang}` still switches the prefix of an app
whose paths are not translated.

## `apps[]`

| Field | Required | Default | Meaning |
| --- | --- | --- | --- |
| `name` | **yes** | — | Label on the app switcher. |
| `framework` | no | `"nuxt"` | Which scanner to use: `nuxt`, `module` or `manifest`. |
| `basePath` | no | `""` | Path segment appended to the environment base, e.g. `/admin`. |
| `groups` | no | `{}` | Per-group settings, keyed by group key. |
| `labels` | no | `{}` | Human labels, keyed by route. |

The remaining fields are scanner-specific — `pagesDir`, `module`/`export`/`fields`,
`manifest` — and are documented in [scanners.md](scanners.md).

### `groups`

Keyed by the group key the scanner produced (for `nuxt`, the first route segment, or
`_root` for top-level pages).

```jsonc
"groups": {
  "philosophers": {
    "name": "Philosophes",          // defaults to the capitalised key ("Racine" for _root)
    "params": { "id": "philosopherId" }  // route param → shared identifier key
  }
}
```

`params` connects a route's `:id` to an input. **It is inferred when the group is named
after its entity, so most groups need no entry at all**: the group key is singularised and
camel-cased, then the segment name is appended.

| Group | Route | Inferred | Requires `params` |
| --- | --- | --- | --- |
| `users` | `/users/:id` | `userId` | no |
| `form-templates` | `/form-templates/:id` | `formTemplateId` | no |
| `rankings` | `/rankings/:region` | `region` — a segment named like a declared identifier fills itself | no |
| `print` | `/print/:reportId` | — nothing declares `printReportId` or `reportId` | **yes** |

Only identifiers `params` actually declares are accepted, so a wrong guess resolves to
nothing rather than to an identifier that does not exist. An explicit mapping always wins,
and it is still needed when the segment carries no clue — or when one group holds two
entities behind the same `:id`, since the mapping is per group:

```jsonc
"groups": {
  "print": { "params": { "reportId": "adminReportId" } }
}
```

A segment nothing fills would render as a dead link, so knossos says so on stderr, once
per group and param rather than once per route:

```
knossos: app "Workspace": nothing fills ":reportId" in group "print" (e.g. "/print/:reportId") — add groups.print.params
```

### `labels`

**The code is the default source of a page's label; `labels` is only a fallback.** Prefer
declaring the title where the page is defined:

```vue
<script setup lang="ts">
definePageMeta({ title: 'Détail d’un philosophe' })
</script>
```

Resolution order, strongest first:

1. the label the scanner read from the code — `definePageMeta({ title })` for `nuxt`, the
   field named by `fields.label` for `module`, `label` for `manifest`;
2. `labels[route]` from the config, for pages that declare nothing;
3. a fallback derived from the route — `/` becomes `Accueil`, a dynamic last segment
   becomes `Détail`, otherwise the last segment with dashes turned into spaces.

Config labels are keyed by the **normalised route** — the one displayed, with `:param`
rather than `[param]`:

```jsonc
"labels": { "/quotes/random": "Citation aléatoire" }
```

Being keyed by route, they duplicate the routing and drift silently when a route is
renamed. knossos reports the ones worth deleting, once per run, on stderr:

```
knossos: app "Site": label "/quotes/rnd" matches no scanned route
knossos: app "Site": label "/philosophers/create" already declared in the page
```

`matches no scanned route` means the key is dead — it names nothing and displays nothing.
`already declared in the page` means the code now carries the title and the config entry is
ignored. Both are safe to remove.

## Ordering

You do not control it, and it is stable: inside a group, pages are sorted by number of
dynamic segments first (static routes on top), then alphabetically; groups are sorted by
name, except `_root`, which always comes first.
