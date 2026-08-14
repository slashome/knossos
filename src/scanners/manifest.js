import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

export function normalize(path) {
  return path
    .replace(/\[\.\.\.(\w+)\]/g, ':$1*')
    .replace(/\[(\w+)\]/g, ':$1')
}

/**
 * Framework-agnostic scanner: the app emits a JSON manifest of its routes
 * (see README) and knossos reads it. Manifest shape:
 *   { "routes": [{ "route": "/[slug]/presentation", "group": "organization",
 *                  "label": "Présentation", "badges": [] }] }
 * `route` accepts both :param and [param] syntaxes. Only `route` is required.
 */
export async function scanPages(app, rootDir) {
  if (!app.manifest) throw new Error(`app "${app.name}" (manifest) needs a "manifest" file path`)
  const manifestPath = resolve(rootDir, app.manifest)

  let raw
  try {
    raw = await readFile(manifestPath, 'utf8')
  } catch {
    throw new Error(`manifest not found: ${manifestPath} (app "${app.name}")`)
  }

  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    throw new Error(`invalid JSON in ${manifestPath}: ${error.message}`)
  }

  const routes = Array.isArray(parsed) ? parsed : parsed.routes
  if (!Array.isArray(routes) || routes.length === 0) {
    throw new Error(`no routes in ${manifestPath} (app "${app.name}")`)
  }

  return routes.map((entry, index) => {
    if (!entry.route) throw new Error(`route #${index} in ${manifestPath} is missing "route"`)
    return {
      route: normalize(entry.route),
      groupKey: entry.group ?? null,
      label: entry.label,
      badges: entry.badges ?? [],
    }
  })
}
