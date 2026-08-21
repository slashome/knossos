# Changelog

## 0.2.0

### Added

- **Interface languages** — the page's own chrome is translated (`fr`, `en`), picked with
  `uiLanguage` and switchable from the menu. Labels knossos derives itself follow it.
- **Localized routes** — `languages` / `defaultLanguage` declare the locales of the mapped
  app; `{lang}` in `basePath` and in the `module` scanner's `fields.route` reads one path
  per language. A single control in the page switches routes, labels and chrome together.
- **Titles from the code** — the `nuxt` scanner reads `definePageMeta({ title })`, and
  resolves i18n keys through `labelKey` + `translations` for apps that store a key rather
  than the text. The code now outranks the config's `labels`, which is only a fallback.
- **Diagnostics** — config labels that match no route or that the code supersedes, routes
  claimed by two pages, and missing translations are reported once per run.
- **Dark theme by default**, light on demand, remembered in `localStorage`.
- **Identifiers are remembered** — what you type in the id fields survives a reload, per
  environment, like the theme. Only values that differ from the config's defaults are
  stored, so changing a default still takes effect.
- **Mode tag** — the page states whether it is served live or a frozen `build` snapshot.
- **Favicon** — a labyrinth mark, inlined in the page as a data URI so the report stays
  one standalone file.
- **Inferred identifier mapping** — a group named after its entity fills its route params
  by itself (`users` + `:id` → `userId`), and a segment named like a declared identifier
  fills itself (`:region`). `groups[].params` is now only for what carries no clue, and a
  param nothing fills is reported instead of rendering a dead link.
- **`serve --frozen`** — serves the start-up scan and stops re-scanning: reloads are
  identical, the scanners run once instead of per request, and the printed diagnostics
  describe exactly the map being served. The footer tag names the mode.
- **Tests** — `npm test`, 24 cases on `node --test`, no dependencies.
- **`doc/`** — CLI, configuration, scanners and a walkthrough of the runnable `example/`.

### Fixed

- Titles and labels containing `$&`, `` $` `` or `$'` corrupted the injected data and left
  a blank page: the replacements read them as patterns.
- A missing option value (`knossos -o`) surfaced as an unreadable Node error, and an
  invalid port was silently accepted.
- A busy port printed a stack trace instead of a one-line message.
- A `labelKey` containing regex metacharacters was not matched literally.
- A route param containing a digit or an underscore (`:id_2`) was truncated when the link
  was built, so it silently produced a wrong URL.
- `npx` missing or timing out was reported as a failure of the scanned module.
- Malformed `labels`, `groups`, `fields` or `params` failed deep inside a scanner rather
  than at config load.

### Changed

- The `example/` directory now ships the app its config describes, so it runs as is.
- Page reads are concurrent; the `labelKey` pattern is compiled once per scan.

## 0.1.0

Initial release — live hierarchical map of frontend pages, `nuxt`, `module` and `manifest`
scanners, environment switcher, shared identifiers, text filter.
