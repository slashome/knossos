import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

// Apps that translate their page titles hold an i18n key in the page metadata
// rather than the text. `labelKey` names the metadata field, `translations` the
// locale files to resolve it against — one per language when the path has
// {lang}, so labels follow the language switcher.
async function loadTranslations(app, rootDir, languages) {
  if (!app.translations) return null
  const perLanguage = app.translations.includes('{lang}')
  if (perLanguage && languages.length === 0) {
    throw new Error(`app "${app.name}": "translations" uses {lang} but no language is declared in "languages"`)
  }

  const codes = perLanguage ? languages.map((language) => language.code) : ['']
  const loaded = {}
  for (const code of codes) {
    const path = resolve(rootDir, app.translations.replace('{lang}', code))
    try {
      loaded[code] = JSON.parse(await readFile(path, 'utf8'))
    } catch (error) {
      throw new Error(`app "${app.name}": cannot read translations ${path}: ${error.message}`)
    }
  }
  return loaded
}

function lookup(dictionary, key) {
  const value = key.split('.').reduce((current, part) => current?.[part], dictionary)
  return typeof value === 'string' ? value : null
}

const META_RE = /definePageMeta\(\s*\{([\s\S]*?)\}\s*\)/
const LAYOUT_RE = /layout:\s*['"]([\w-]+)['"]/
const TITLE_RE = /title:\s*(['"])(.*?)\1/

// A config-supplied field name goes into a regular expression, so it is escaped:
// a dot or a parenthesis in it would otherwise match far more than intended.
function keyPattern(field) {
  const escaped = field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(escaped + `:\\s*(['"\`])(.*?)\\1`, 'g')
}

// Page metadata is read, not evaluated: `definePageMeta` is a compiler macro, so
// the block is matched textually. Anything computed at runtime stays invisible.
function readMeta(content, keyRe) {
  const block = content.match(META_RE)
  const scope = block ? block[1] : content
  const layout = scope.match(LAYOUT_RE)
  const title = scope.match(TITLE_RE)
  return {
    layout: layout ? layout[1] : null,
    title: title ? title[2] : null,
    // Breadcrumb trails run general → specific, so the last key names this very
    // page. Interpolated keys (`${…}`) cannot be resolved statically: skipped.
    key: keyRe ? lastKey(scope, keyRe) : null,
  }
}

// Safe to share the compiled pattern across concurrent reads: matchAll works on
// an internal clone and leaves lastIndex alone.
function lastKey(scope, keyRe) {
  const matches = [...scope.matchAll(keyRe)]
    .map((match) => match[2])
    .filter((key) => !key.includes('${'))
  return matches.length ? matches[matches.length - 1] : null
}

async function walk(dir, prefix = '') {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const files = []
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      files.push(...(await walk(join(dir, entry.name), relative)))
    } else if (entry.name.endsWith('.vue')) {
      files.push(relative)
    }
  }
  return files
}

function segmentToRoute(segment) {
  return segment
    .replace(/\[\.\.\.(\w+)\]/g, ':$1*')
    .replace(/\[(\w+)\]/g, ':$1')
}

export function fileToRoute(file) {
  const segments = file
    .replace(/\.vue$/, '')
    .split('/')
    .map(segmentToRoute)
  if (segments[segments.length - 1] === 'index') segments.pop()
  return '/' + segments.join('/')
}

/**
 * Nuxt file-based routing: every .vue file under `pagesDir` is a page.
 * Returns [{ route, groupKey, badges }].
 */
export async function scanPages(app, rootDir, context = {}) {
  if (!app.pagesDir) throw new Error(`app "${app.name}" (nuxt) needs a "pagesDir"`)
  const pagesDir = resolve(rootDir, app.pagesDir)
  const files = await walk(pagesDir)
  if (files.length === 0) {
    throw new Error(`no pages found in ${pagesDir} (app "${app.name}")`)
  }

  const languages = context.languages ?? []
  const translations = await loadTranslations(app, rootDir, languages)
  const perLanguage = Boolean(app.translations?.includes('{lang}'))
  const keyRe = app.labelKey ? keyPattern(app.labelKey) : null

  // Read the pages concurrently: on a real app this is a few dozen files, and
  // in serve mode the whole walk runs again on every reload.
  return Promise.all(files.map(async (file) => {
    const badges = []
    let label
    let labels
    let key = null
    let content = null
    try {
      content = await readFile(join(pagesDir, file), 'utf8')
    } catch {
      // unreadable file: no badge and no label, the route still shows up
    }
    if (content !== null) {
      const meta = readMeta(content, keyRe)
      if (meta.layout && meta.layout !== 'default') badges.push(`layout ${meta.layout}`)
      if (meta.title) label = meta.title
      key = meta.key
    }

    // A literal title outranks a key: it is the more explicit of the two.
    if (!label && key && translations) {
      if (perLanguage) {
        const resolved = {}
        for (const { code } of languages) {
          const text = lookup(translations[code], key)
          if (text) resolved[code] = text
        }
        if (Object.keys(resolved).length) labels = resolved
      } else {
        label = lookup(translations[''], key) ?? undefined
      }
    }

    return {
      route: fileToRoute(file),
      groupKey: file.includes('/') ? file.split('/')[0] : '_root',
      label,
      labels,
      labelKey: key,
      badges,
    }
  }))
}
