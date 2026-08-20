# knossos documentation

The [top-level README](../README.md) is the quick tour. These pages are the reference.

- **[CLI](cli.md)** — `serve` vs `build`, options, exit behaviour, the mode tag.
- **[Configuration](configuration.md)** — every field of `knossos.config.json`, the
  validation rules, how identifier values are resolved per environment, and the two
  independent language settings: `uiLanguage` for knossos' own interface, `languages` for
  the routes it maps.
- **[Scanners](scanners.md)** — the three built-in scanners, the shared pipeline that turns
  their output into the page, and how to add one.
- **[The example app](example.md)** — a guided tour of `example/`, which runs as is.

## Tests

```sh
npm test          # node --test, no dependencies
```

The suite builds throwaway projects in a temp directory — a config plus the pages or
manifest each case needs — and asserts on the scan output rather than on the HTML, so it
covers the scanners, the label precedence rules, the diagnostics, config validation and
argument parsing without depending on the repo's own `example/`.

## How it fits together

```
knossos.config.json ──▶ loadConfig ──▶ scan ──▶ render ──▶ HTML
   (src/config.js)                  (src/scan.js)  (src/render.js)
                                        │
                                        └─▶ one scanner per app (src/scanners/)
                                            nuxt · module · manifest
```

`loadConfig` validates the file and resolves environment identifiers. `scan` calls the
scanner named by each app's `framework`, then applies the shared grouping, labelling and
sorting. `render` injects the resulting data into `src/template.html`, which does all the
interaction client-side. Nothing is cached: in `serve` mode the whole chain runs again on
every request.
