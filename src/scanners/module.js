import { spawnSync } from 'node:child_process'
import { writeFile, rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { normalize } from './manifest.js'

function get(object, path) {
  return path.split('.').reduce((value, key) => value?.[key], object)
}

async function loadRoutes(modulePath, exportName, rootDir) {
  if (/\.[mc]?ts$/.test(modulePath)) {
    // TypeScript route tables usually use extensionless imports that native
    // ESM cannot resolve, so extraction goes through tsx (fetched via npx).
    const dir = await mkdtemp(join(tmpdir(), 'knossos-'))
    const extractor = join(dir, 'extract.mts')
    await writeFile(
      extractor,
      `const mod = await import(${JSON.stringify(pathToFileURL(modulePath).href)})\n` +
      `process.stdout.write('\\n__KNOSSOS__' + JSON.stringify(mod[${JSON.stringify(exportName)}] ?? null))\n`,
    )
    try {
      const result = spawnSync('npx', ['-y', 'tsx', extractor], {
        cwd: rootDir,
        encoding: 'utf8',
        timeout: 60_000,
      })
      if (result.status !== 0) {
        throw new Error(`tsx extraction failed for ${modulePath}: ${(result.stderr || '').trim().split('\n').pop()}`)
      }
      const payload = result.stdout.split('__KNOSSOS__').pop()
      return JSON.parse(payload)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  const imported = await import(pathToFileURL(modulePath).href + `?t=${Date.now()}`)
  return imported[exportName] ?? null
}

/**
 * Code-declared routes: the app exports an array of route objects and the
 * config maps its fields — no script or manifest needed in the app.
 *   { "framework": "module", "module": "src/router/index.ts", "export": "allRoutes",
 *     "fields": { "route": "paths.fr", "label": "name", "groupBy": "file" } }
 * `route` accepts both :param and [param] syntaxes; `groupBy` names a field
 * whose first path segment becomes the group.
 */
export async function scanPages(app, rootDir) {
  if (!app.module) throw new Error(`app "${app.name}" (module) needs a "module" file path`)
  const fields = app.fields ?? {}
  const routeField = fields.route ?? 'path'
  const modulePath = resolve(rootDir, app.module)

  const routes = await loadRoutes(modulePath, app.export ?? 'default', rootDir)
  if (!Array.isArray(routes) || routes.length === 0) {
    throw new Error(`export "${app.export ?? 'default'}" of ${modulePath} is not a non-empty array (app "${app.name}")`)
  }

  return routes.map((entry, index) => {
    const route = get(entry, routeField)
    if (typeof route !== 'string') {
      throw new Error(`route #${index}: field "${routeField}" is not a string (app "${app.name}")`)
    }
    const groupSource = fields.groupBy ? get(entry, fields.groupBy) : null
    return {
      route: normalize(route),
      groupKey: typeof groupSource === 'string' ? groupSource.split('/')[0] : null,
      label: fields.label ? get(entry, fields.label) : undefined,
      badges: [],
    }
  })
}
