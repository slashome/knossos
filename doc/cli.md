# CLI

```sh
knossos [serve]          # serve the route map (default command)
knossos build            # write a static HTML snapshot
knossos --help           # -h
knossos --version        # -v
```

| Option | Alias | Default | Applies to |
| --- | --- | --- | --- |
| `--config <path>` | `-c` | `./knossos.config.json` | both |
| `--port <port>` | `-p` | `5757` | `serve` |
| `--out <path>` | `-o` | `./knossos.html` | `build` |

Any other argument is rejected with `unknown argument: … (see knossos --help)`.

## `serve` — the live map

The HTTP handler rebuilds the page on **every request**: it re-reads the config file,
re-runs the scanners against the filesystem, and re-renders. Add, rename or delete a route
and a browser reload shows it — no restart, no watcher.

Two consequences worth knowing:

- Editing `knossos.config.json` also takes effect on reload, since the config is re-read
  too.
- A scan error after startup does not kill the server: the request answers **HTTP 500**
  with `knossos: <message>` in plain text. Fix the cause, reload.

Startup itself is fail-fast — the page is built once *before* `listen`, so a broken config
or an empty `pagesDir` fails immediately instead of serving a 500 to the first visitor.

The cost of a reload is the cost of a scan. It is a directory walk for `nuxt` and
`manifest`; the `module` scanner adds a `npx tsx` subprocess for TypeScript modules, which
dominates (order of a second).

## `build` — the frozen snapshot

`knossos build` runs the same chain once and writes a single self-contained HTML file. It
has no runtime dependency: open it from disk, mail it, publish it. It is a snapshot, so it
goes stale as soon as a route changes — re-run the command.

`knossos.html` is in the repository's `.gitignore`.

## The mode tag

Both commands share `src/template.html`, so the page states which one produced it, in the
footer:

| Tag | Meaning |
| --- | --- |
| `Mode : SERVE` | Served live. Reloading the page re-scans the routes. |
| `Mode : BUILD` | Frozen snapshot. Re-run `knossos build` to refresh it. |

The mode travels in the injected data (`DATA.mode`), set by `buildPage()` in
`src/cli.js`.

## Duplicate route warnings

Two pages can resolve to the same route — `about.vue` sitting next to `about/index.vue` is
the classic case. Both rows show up on the map, and in the app the route is ambiguous, so
knossos reports it:

```
knossos: app "Site": "/about" is declared by more than one page
```

## Stale label warnings

Both commands report config `labels` that no longer earn their place — keys matching no
scanned route, and keys the code now supersedes. See
[configuration.md](configuration.md#labels).

They are printed **once per run**, not per request: in `serve` mode they come from the
start-up scan, so a reload does not repeat them. Restart to re-check after editing the
config.

## Exit behaviour

`bin/knossos.js` reports a failure as `knossos: <message>` on stderr and exits with code
`1` — a missing config file, invalid JSON, a failed validation, or a scanner that found
nothing. Messages name the offending app and path, for example:

```
knossos: no pages found in /…/example/site/app/pages (app "Site")
```
