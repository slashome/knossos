import { scanPages as scanNuxt } from './scanners/nuxt.js'
import { scanPages as scanManifest } from './scanners/manifest.js'
import { scanPages as scanModule } from './scanners/module.js'
import { UI, DEFAULT_UI_LANGUAGE } from './i18n.js'

// One scanner per framework. A scanner receives (app, rootDir) and returns
// [{ route, groupKey|null, label?, badges }]; everything else (grouping,
// labels, sorting) is shared below, so adding a framework means one file here.
const SCANNERS = {
  nuxt: scanNuxt,
  manifest: scanManifest,
  module: scanModule,
}

// Labels and group names that knossos derives itself are interface text, so they
// follow the interface language. They are computed here for sorting and for the
// no-JS case, and flagged `auto` so the page can recompute them when the reader
// switches language — the same rule lives in the template.
function defaultLabel(route, t) {
  if (route === '/') return t.home
  const last = route.split('/').filter(Boolean).pop()
  return last.startsWith(':') ? t.detail : last.replace(/-/g, ' ')
}

function defaultGroupName(key, t) {
  return key === '_root' ? t.root : key.charAt(0).toUpperCase() + key.slice(1).replace(/-/g, ' ')
}

function dynamicCount(route) {
  return (route.match(/:/g) || []).length
}

// Kept in step with the pattern the template uses to substitute values: a param
// name is alphanumeric, and a catch-all's trailing `*` is not part of the name.
function routeParams(route) {
  return (route.match(/:[A-Za-z0-9_]+/g) ?? []).map((match) => match.slice(1))
}

// A route names what it needs (`:id`); the config declares what the reader types
// (`userId`). The group's `params` bridges the two, and writing it by hand is
// boilerplate whenever the group is named after its entity — so the bridge is
// inferred: the group key, singularised and camel-cased, plus the segment name.
// `users` + `:id` → `userId`. A segment already named like a declared identifier
// resolves to itself, which covers `:region` and `:resultId`. Only names that
// are actually declared are accepted, so a wrong guess resolves to nothing and
// gets reported rather than pointing at an identifier that does not exist.
function inferParamKey(groupKey, param, declared) {
  const entity = (groupKey.endsWith('s') ? groupKey.slice(0, -1) : groupKey)
    .replace(/-([a-z])/g, (_, c) => c.toUpperCase())
  const guess = entity + param.charAt(0).toUpperCase() + param.slice(1)
  if (declared.has(guess)) return guess
  if (declared.has(param)) return param
  return null
}

export async function scanApp(app, rootDir, context = {}) {
  const framework = app.framework ?? 'nuxt'
  const scanner = SCANNERS[framework]
  if (!scanner) {
    const known = Object.keys(SCANNERS).join(', ')
    throw new Error(`app "${app.name}": unknown framework "${framework}" (supported: ${known})`)
  }

  const languages = context.languages ?? []
  const defaultLanguage = context.defaultLanguage ?? null
  const t = UI[context.uiLanguage ?? DEFAULT_UI_LANGUAGE]
  const scanned = await scanner(app, rootDir, context)

  // A scanner returns either one `route` for every language, or one `routes`
  // entry per language. Downstream everything keys off the default language's
  // path, so grouping, labels and sorting stay stable when the map is switched.
  const missingTranslations = []
  const pages = scanned.map((page) => {
    let resolved = page
    if (page.routes) {
      const fallback = page.routes[defaultLanguage] ?? Object.values(page.routes)[0]
      for (const { code } of languages) {
        if (!page.routes[code]) missingTranslations.push({ route: fallback, language: code })
      }
      resolved = { ...resolved, route: fallback, i18n: page.routes }
    }
    // Same treatment for translated labels: the default language names the page,
    // the others travel for the switcher.
    if (page.labels) {
      const fallback = page.labels[defaultLanguage] ?? Object.values(page.labels)[0]
      for (const { code } of languages) {
        if (!page.labels[code]) {
          missingTranslations.push({ route: resolved.route, language: code, key: page.labelKey })
        }
      }
      resolved = { ...resolved, label: fallback, i18nLabels: page.labels }
    }
    return resolved
  })
  const labels = app.labels ?? {}
  const groupsConfig = app.groups ?? {}
  const groups = new Map()

  for (const page of pages) {
    const groupKey = page.groupKey ?? (page.route === '/' ? '_root' : page.route.split('/')[1]) ?? '_root'
    if (!groups.has(groupKey)) {
      const groupConfig = groupsConfig[groupKey] ?? {}
      groups.set(groupKey, {
        key: groupKey,
        name: groupConfig.name ?? defaultGroupName(groupKey, t),
        ...(groupConfig.name ? {} : { auto: true }),
        map: groupConfig.params ?? {},
        pages: [],
      })
    }
    // The code is the default source of truth: a label declared by the scanner
    // (`definePageMeta({ title })`, a route table's name field) wins over the
    // config, which only fills in for pages that declare nothing.
    const declared = page.label ?? labels[page.route]
    groups.get(groupKey).pages.push({
      p: page.route,
      l: declared ?? defaultLabel(page.route, t),
      ...(declared ? {} : { auto: true }),
      badges: page.badges ?? [],
      // Only carried when the app actually has per-language paths or labels.
      ...(page.i18n ? { i18n: page.i18n } : {}),
      ...(page.i18nLabels ? { i18nLabels: page.i18nLabels } : {}),
    })
  }

  for (const group of groups.values()) {
    group.pages.sort(
      (a, b) => dynamicCount(a.p) - dynamicCount(b.p) || a.p.localeCompare(b.p),
    )
  }

  // An explicit mapping always wins; inference only fills the gaps. What still
  // resolves to nothing would render as a dead link, so it is reported once per
  // group and param rather than per route — one missing `:id` in a group of ten
  // routes is one problem, not ten.
  const declaredParams = new Set(context.paramKeys ?? [])
  const unmapped = new Map()
  for (const group of groups.values()) {
    const resolved = { ...group.map }
    for (const page of group.pages) {
      for (const param of routeParams(page.p)) {
        if (resolved[param]) continue
        const inferred = inferParamKey(group.key, param, declaredParams)
        if (inferred) {
          resolved[param] = inferred
          continue
        }
        const id = `${group.key}:${param}`
        const seen = unmapped.get(id)
        if (seen) seen.routes++
        else unmapped.set(id, { group: group.key, param, route: page.p, routes: 1 })
      }
    }
    group.map = resolved
  }
  const unmappedParams = [...unmapped.values()]

  const sorted = [...groups.values()].sort((a, b) => {
    if (a.key === '_root') return -1
    if (b.key === '_root') return 1
    return a.name.localeCompare(b.name)
  })

  // Config labels are keyed by route, so they drift silently when a route is
  // renamed. Report the ones that match nothing, and the ones the code already
  // supersedes — both are dead weight to delete from the config.
  const labelByRoute = new Map(pages.map((page) => [page.route, page.label]))
  const staleLabels = Object.keys(labels).flatMap((route) => {
    if (!labelByRoute.has(route)) return [{ route, reason: 'orphan' }]
    return labelByRoute.get(route) ? [{ route, reason: 'superseded' }] : []
  })

  // Two files can resolve to one route (`about.vue` next to `about/index.vue`),
  // which shows up as a duplicated row and, in the app, as an ambiguous route.
  const seen = new Set()
  const duplicates = new Set()
  for (const { route } of pages) {
    if (seen.has(route)) duplicates.add(route)
    seen.add(route)
  }
  const duplicateRoutes = [...duplicates]

  return {
    name: app.name,
    basePath: app.basePath ?? '',
    groups: sorted,
    staleLabels,
    missingTranslations,
    duplicateRoutes,
    unmappedParams,
  }
}

export async function scan(config) {
  const context = {
    languages: config.languages,
    defaultLanguage: config.defaultLanguage,
    uiLanguage: config.uiLanguage,
    // Inference only accepts identifiers the config actually declares.
    paramKeys: (config.params ?? []).map((param) => param.key),
  }
  return {
    title: config.title,
    environments: config.environments,
    params: config.params,
    languages: config.languages,
    defaultLanguage: config.defaultLanguage,
    uiLanguage: config.uiLanguage,
    ui: UI,
    apps: await Promise.all(config.apps.map((app) => scanApp(app, config.rootDir, context))),
  }
}
