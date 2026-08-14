import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const LAYOUT_RE = /layout:\s*['"]([\w-]+)['"]/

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
export async function scanPages(app, rootDir) {
  if (!app.pagesDir) throw new Error(`app "${app.name}" (nuxt) needs a "pagesDir"`)
  const pagesDir = resolve(rootDir, app.pagesDir)
  const files = await walk(pagesDir)
  if (files.length === 0) {
    throw new Error(`no pages found in ${pagesDir} (app "${app.name}")`)
  }

  const pages = []
  for (const file of files) {
    const badges = []
    try {
      const content = await readFile(join(pagesDir, file), 'utf8')
      const layout = content.match(LAYOUT_RE)
      if (layout && layout[1] !== 'default') badges.push(`layout ${layout[1]}`)
    } catch {
      // unreadable file: no badge, the route still shows up
    }
    pages.push({
      route: fileToRoute(file),
      groupKey: file.includes('/') ? file.split('/')[0] : '_root',
      badges,
    })
  }
  return pages
}
