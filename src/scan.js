import { scanPages as scanNuxt } from './scanners/nuxt.js'
import { scanPages as scanManifest } from './scanners/manifest.js'
import { scanPages as scanModule } from './scanners/module.js'

// One scanner per framework. A scanner receives (app, rootDir) and returns
// [{ route, groupKey|null, label?, badges }]; everything else (grouping,
// labels, sorting) is shared below, so adding a framework means one file here.
const SCANNERS = {
  nuxt: scanNuxt,
  manifest: scanManifest,
  module: scanModule,
}

function defaultLabel(route) {
  if (route === '/') return 'Accueil'
  const last = route.split('/').filter(Boolean).pop()
  return last.startsWith(':') ? 'Détail' : last.replace(/-/g, ' ')
}

function dynamicCount(route) {
  return (route.match(/:/g) || []).length
}

export async function scanApp(app, rootDir) {
  const framework = app.framework ?? 'nuxt'
  const scanner = SCANNERS[framework]
  if (!scanner) {
    const known = Object.keys(SCANNERS).join(', ')
    throw new Error(`app "${app.name}": unknown framework "${framework}" (supported: ${known})`)
  }

  const pages = await scanner(app, rootDir)
  const labels = app.labels ?? {}
  const groupsConfig = app.groups ?? {}
  const groups = new Map()

  for (const page of pages) {
    const groupKey = page.groupKey ?? (page.route === '/' ? '_root' : page.route.split('/')[1]) ?? '_root'
    if (!groups.has(groupKey)) {
      const groupConfig = groupsConfig[groupKey] ?? {}
      groups.set(groupKey, {
        key: groupKey,
        name:
          groupConfig.name ??
          (groupKey === '_root'
            ? 'Racine'
            : groupKey.charAt(0).toUpperCase() + groupKey.slice(1).replace(/-/g, ' ')),
        map: groupConfig.params ?? {},
        pages: [],
      })
    }
    groups.get(groupKey).pages.push({
      p: page.route,
      l: labels[page.route] ?? page.label ?? defaultLabel(page.route),
      badges: page.badges ?? [],
    })
  }

  for (const group of groups.values()) {
    group.pages.sort(
      (a, b) => dynamicCount(a.p) - dynamicCount(b.p) || a.p.localeCompare(b.p),
    )
  }

  const sorted = [...groups.values()].sort((a, b) => {
    if (a.key === '_root') return -1
    if (b.key === '_root') return 1
    return a.name.localeCompare(b.name)
  })

  return {
    name: app.name,
    basePath: app.basePath ?? '',
    groups: sorted,
  }
}

export async function scan(config) {
  return {
    title: config.title,
    environments: config.environments,
    params: config.params,
    apps: await Promise.all(config.apps.map((app) => scanApp(app, config.rootDir))),
  }
}
