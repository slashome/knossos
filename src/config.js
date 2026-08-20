import { readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { UI_LANGUAGES, DEFAULT_UI_LANGUAGE } from './i18n.js'

export const DEFAULT_CONFIG_FILE = 'knossos.config.json'

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Each environment carries its own identifier defaults. Layers, weakest first:
// the shared `params[].default`, then the chain of environments named by
// `extends` (a preprod inherits production's ids), then the environment's own
// `params`. Returns environments with a fully resolved `params` map.
function resolveEnvironments(environments, params) {
  const byName = new Map()
  for (const environment of environments) {
    if (!environment.name) throw new Error(`every environment needs a "name"`)
    if (!environment.base) throw new Error(`environment "${environment.name}" needs a "base"`)
    if (byName.has(environment.name)) {
      throw new Error(`duplicate environment name: "${environment.name}"`)
    }
    byName.set(environment.name, environment)
  }

  const declared = new Set(params.map((param) => param.key))
  const shared = Object.fromEntries(params.map((param) => [param.key, String(param.default ?? '')]))
  const resolved = new Map()

  function paramsOf(environment, chain) {
    if (resolved.has(environment.name)) return resolved.get(environment.name)
    if (chain.includes(environment.name)) {
      throw new Error(`circular "extends" between environments: ${[...chain, environment.name].join(' → ')}`)
    }

    let inherited = shared
    if (environment.extends) {
      const parent = byName.get(environment.extends)
      if (!parent) {
        throw new Error(
          `environment "${environment.name}" extends unknown environment "${environment.extends}"`,
        )
      }
      inherited = paramsOf(parent, [...chain, environment.name])
    }

    const own = environment.params ?? {}
    for (const key of Object.keys(own)) {
      if (!declared.has(key)) {
        throw new Error(`environment "${environment.name}" sets unknown param "${key}" (declare it in "params")`)
      }
    }

    const merged = { ...inherited }
    for (const [key, value] of Object.entries(own)) merged[key] = String(value ?? '')
    resolved.set(environment.name, merged)
    return merged
  }

  return environments.map((environment) => ({
    name: environment.name,
    base: environment.base,
    params: paramsOf(environment, []),
  }))
}

// Languages are optional: without them knossos knows nothing about locales and
// the `{lang}` placeholder is refused. `defaultLanguage` picks the one the map
// opens on, and the one routes are grouped, labelled and sorted by.
function resolveLanguages(config) {
  const declared = config.languages ?? []
  if (!Array.isArray(declared)) throw new Error(`"languages" must be an array`)
  if (declared.length === 0) {
    if (config.defaultLanguage) {
      throw new Error(`"defaultLanguage" is set but no language is declared in "languages"`)
    }
    return { languages: [], defaultLanguage: null }
  }

  const languages = declared.map((language) => {
    const code = typeof language === 'string' ? language : language.code
    if (!code) throw new Error(`every language needs a "code"`)
    return { code, label: (typeof language === 'string' ? null : language.label) ?? code.toUpperCase() }
  })

  const codes = languages.map((language) => language.code)
  const duplicate = codes.find((code, index) => codes.indexOf(code) !== index)
  if (duplicate) throw new Error(`duplicate language code: "${duplicate}"`)

  const defaultLanguage = config.defaultLanguage ?? codes[0]
  if (!codes.includes(defaultLanguage)) {
    throw new Error(`"defaultLanguage" is "${defaultLanguage}", which is not declared in "languages" (${codes.join(', ')})`)
  }
  return { languages, defaultLanguage }
}

export async function loadConfig(configPath) {
  const absolutePath = resolve(process.cwd(), configPath)
  let raw
  try {
    raw = await readFile(absolutePath, 'utf8')
  } catch {
    throw new Error(`config file not found: ${absolutePath}`)
  }

  let config
  try {
    config = JSON.parse(raw)
  } catch (error) {
    throw new Error(`invalid JSON in ${absolutePath}: ${error.message}`)
  }

  if (!Array.isArray(config.apps) || config.apps.length === 0) {
    throw new Error(`config must declare at least one app in "apps"`)
  }
  for (const app of config.apps) {
    if (!app.name) throw new Error(`every app needs a "name"`)
    // Caught here rather than deep in a scanner, where the failure reads as a
    // cryptic TypeError on a config mistake as ordinary as a typo.
    if (app.labels !== undefined && !isPlainObject(app.labels)) {
      throw new Error(`app "${app.name}": "labels" must be an object keyed by route`)
    }
    if (app.groups !== undefined && !isPlainObject(app.groups)) {
      throw new Error(`app "${app.name}": "groups" must be an object keyed by group`)
    }
    if (app.fields !== undefined && !isPlainObject(app.fields)) {
      throw new Error(`app "${app.name}": "fields" must be an object`)
    }
  }
  if (!Array.isArray(config.environments) || config.environments.length === 0) {
    throw new Error(`config must declare at least one environment in "environments"`)
  }

  if (config.params !== undefined && !Array.isArray(config.params)) {
    throw new Error(`"params" must be an array`)
  }
  const params = config.params ?? []
  for (const param of params) {
    if (!param?.key) throw new Error(`every entry of "params" needs a "key"`)
  }
  const { languages, defaultLanguage } = resolveLanguages(config)

  const uiLanguage = config.uiLanguage ?? DEFAULT_UI_LANGUAGE
  if (!UI_LANGUAGES.includes(uiLanguage)) {
    throw new Error(`"uiLanguage" is "${uiLanguage}", which knossos does not translate (available: ${UI_LANGUAGES.join(', ')})`)
  }

  return {
    title: config.title ?? 'Knossos',
    uiLanguage,
    environments: resolveEnvironments(config.environments, params),
    params,
    languages,
    defaultLanguage,
    apps: config.apps,
    rootDir: dirname(absolutePath),
  }
}
