import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { loadConfig } from '../src/config.js'
import { scan, scanApp } from '../src/scan.js'
import { render } from '../src/render.js'
import { parseArgs, serve } from '../src/cli.js'
import { fileToRoute } from '../src/scanners/nuxt.js'

// Each test builds a throwaway project: a config file plus whatever pages or
// manifest it needs, so nothing depends on the repo's own example.
async function project(files) {
  const dir = await mkdtemp(join(tmpdir(), 'knossos-test-'))
  for (const [path, content] of Object.entries(files)) {
    const full = join(dir, path)
    await mkdir(join(full, '..'), { recursive: true })
    await writeFile(full, typeof content === 'string' ? content : JSON.stringify(content))
  }
  return dir
}

const ENV = [{ name: 'Local', base: 'https://example.test' }]

async function scanned(files, { app, ...config } = {}) {
  const dir = await project({
    'knossos.config.json': { environments: ENV, apps: [{ name: 'A', ...app }], ...config },
    ...files,
  })
  try {
    return await scan(await loadConfig(join(dir, 'knossos.config.json')))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const routesOf = (data) => data.apps[0].groups.flatMap((g) => g.pages)

test('fileToRoute maps Nuxt file names to routes', () => {
  assert.equal(fileToRoute('index.vue'), '/')
  assert.equal(fileToRoute('about.vue'), '/about')
  assert.equal(fileToRoute('users/index.vue'), '/users')
  assert.equal(fileToRoute('users/[id].vue'), '/users/:id')
  assert.equal(fileToRoute('users/[id]/edit.vue'), '/users/:id/edit')
  assert.equal(fileToRoute('docs/[...slug].vue'), '/docs/:slug*')
})

test('render survives $ patterns in titles and labels', async () => {
  const data = await scanned(
    { 'routes.json': { routes: [{ route: '/promo', label: 'Remise $& immédiate' }] } },
    { title: 'Atlas $& $` test', app: { framework: 'manifest', manifest: 'routes.json' } },
  )
  const html = await render({ ...data, mode: 'build' })
  const line = html.split('\n').find((l) => l.trim().startsWith('const DATA = '))
  const parsed = JSON.parse(line.trim().replace(/^const DATA = /, ''))
  assert.equal(parsed.title, 'Atlas $& $` test')
  assert.equal(parsed.apps[0].groups[0].pages[0].l, 'Remise $& immédiate')
  // & is HTML-escaped in the title; the point is that $& survives as text.
  assert.match(html, /<title>Atlas \$&amp; \$` test<\/title>/)
})

test('render escapes < so data cannot break out of the script', async () => {
  const data = await scanned(
    { 'routes.json': { routes: [{ route: '/x', label: '</script><script>alert(1)</script>' }] } },
    { app: { framework: 'manifest', manifest: 'routes.json' } },
  )
  const html = await render({ ...data, mode: 'build' })
  assert.equal(html.match(/<\/script>/g).length, 1)
})

test('the favicon travels inside the page as a data URI', async () => {
  const data = await scanned(
    { 'routes.json': { routes: [{ route: '/x' }] } },
    { app: { framework: 'manifest', manifest: 'routes.json' } },
  )
  const html = await render({ ...data, mode: 'build' })
  const href = html.match(/<link rel="icon" href="([^"]+)"/)[1]
  assert.match(href, /^data:image\/svg\+xml,/)
  // The escaped characters are what would end the attribute or split the URI.
  assert.ok(!/["#%<>]/.test(href.slice('data:image/svg+xml,'.length).replace(/%[0-9A-F]{2}/g, '')))
  assert.match(decodeURIComponent(href), /^data:image\/svg\+xml,<svg /)
})

test('the code label wins over the config label', async () => {
  const data = await scanned(
    {
      'pages/index.vue': `<script setup>definePageMeta({ title: 'From the page' })</script>`,
      'pages/other.vue': '<template><div/></template>',
    },
    { app: { pagesDir: 'pages', labels: { '/': 'From the config', '/other': 'Config only' } } },
  )
  const pages = routesOf(data)
  assert.equal(pages.find((p) => p.p === '/').l, 'From the page')
  assert.equal(pages.find((p) => p.p === '/other').l, 'Config only')
})

test('stale config labels are reported, orphans and superseded alike', async () => {
  const data = await scanned(
    { 'pages/index.vue': `<script setup>definePageMeta({ title: 'Home' })</script>` },
    { app: { pagesDir: 'pages', labels: { '/': 'Ignored', '/gone': 'Orphan' } } },
  )
  assert.deepEqual(data.apps[0].staleLabels.sort((a, b) => a.route.localeCompare(b.route)), [
    { route: '/', reason: 'superseded' },
    { route: '/gone', reason: 'orphan' },
  ])
})

test('routes claimed by two pages are reported', async () => {
  const data = await scanned(
    {
      'pages/about.vue': '<template><div/></template>',
      'pages/about/index.vue': '<template><div/></template>',
    },
    { app: { pagesDir: 'pages' } },
  )
  assert.deepEqual(data.apps[0].duplicateRoutes, ['/about'])
})

test('a layout other than default becomes a badge', async () => {
  const data = await scanned(
    {
      'pages/index.vue': `<script setup>definePageMeta({ layout: 'admin' })</script>`,
      'pages/plain.vue': `<script setup>definePageMeta({ layout: 'default' })</script>`,
    },
    { app: { pagesDir: 'pages' } },
  )
  const pages = routesOf(data)
  assert.deepEqual(pages.find((p) => p.p === '/').badges, ['layout admin'])
  assert.deepEqual(pages.find((p) => p.p === '/plain').badges, [])
})

test('an i18n key resolves to one label per language', async () => {
  const data = await scanned(
    {
      'pages/users/index.vue':
        `<script setup>definePageMeta({ breadcrumb: [{ labelKey: 'nav.root' }, { labelKey: 'users.title' }] })</script>`,
      'i18n/fr.json': { users: { title: 'Utilisateurs' }, nav: { root: 'Racine' } },
      'i18n/en.json': { users: { title: 'Users' }, nav: { root: 'Root' } },
    },
    {
      languages: [{ code: 'fr' }, { code: 'en' }],
      defaultLanguage: 'fr',
      app: { pagesDir: 'pages', labelKey: 'labelKey', translations: 'i18n/{lang}.json' },
    },
  )
  const page = routesOf(data)[0]
  // The last key of a breadcrumb names the page itself, not its ancestors.
  assert.equal(page.l, 'Utilisateurs')
  assert.deepEqual(page.i18nLabels, { fr: 'Utilisateurs', en: 'Users' })
})

test('a missing translation falls back and is reported', async () => {
  const data = await scanned(
    {
      'pages/index.vue': `<script setup>definePageMeta({ labelKey: 'home' })</script>`,
      'i18n/fr.json': { home: 'Accueil' },
      'i18n/en.json': {},
    },
    {
      languages: [{ code: 'fr' }, { code: 'en' }],
      app: { pagesDir: 'pages', labelKey: 'labelKey', translations: 'i18n/{lang}.json' },
    },
  )
  assert.equal(routesOf(data)[0].l, 'Accueil')
  assert.deepEqual(data.apps[0].missingTranslations, [
    { route: '/', language: 'en', key: 'home' },
  ])
})

test('a label key with regex characters is matched literally', async () => {
  const data = await scanned(
    {
      'pages/index.vue': `<script setup>definePageMeta({ 'label.key': 'home' })</script>`,
      'i18n.json': { home: 'Accueil' },
    },
    { app: { pagesDir: 'pages', labelKey: 'label.key', translations: 'i18n.json' } },
  )
  assert.equal(routesOf(data)[0].l, 'Accueil')
})

test('derived labels follow the interface language', async () => {
  const files = { 'pages/user-settings.vue': '<template><div/></template>', 'pages/x/[id].vue': '<template><div/></template>' }
  const fr = await scanned(files, { app: { pagesDir: 'pages' } })
  const en = await scanned(files, { uiLanguage: 'en', app: { pagesDir: 'pages' } })
  assert.equal(routesOf(fr).find((p) => p.p === '/x/:id').l, 'Détail')
  assert.equal(routesOf(en).find((p) => p.p === '/x/:id').l, 'Details')
  assert.equal(fr.apps[0].groups[0].name, 'Racine')
  assert.equal(en.apps[0].groups[0].name, 'Root')
})

const PARAMS = [
  { key: 'userId', label: 'User' },
  { key: 'formTemplateId', label: 'Template' },
  { key: 'region', label: 'Region' },
]

// The group's map is what the page uses to fill `:param`, so asserting on it is
// asserting on whether the link is clickable.
const mapOf = (data, key) => data.apps[0].groups.find((g) => g.key === key).map

test('a route param is filled by the identifier its group is named after', async () => {
  const data = await scanned(
    { 'routes.json': { routes: [{ route: '/users/:id' }, { route: '/form-templates/:id' }] } },
    { params: PARAMS, app: { framework: 'manifest', manifest: 'routes.json' } },
  )
  // users → user + Id, form-templates → formTemplate + Id: singular, camel-cased.
  assert.deepEqual(mapOf(data, 'users'), { id: 'userId' })
  assert.deepEqual(mapOf(data, 'form-templates'), { id: 'formTemplateId' })
  assert.deepEqual(data.apps[0].unmappedParams, [])
})

test('a segment named like a declared identifier fills itself', async () => {
  const data = await scanned(
    { 'routes.json': { routes: [{ route: '/rankings/:region' }] } },
    { params: PARAMS, app: { framework: 'manifest', manifest: 'routes.json' } },
  )
  assert.deepEqual(mapOf(data, 'rankings'), { region: 'region' })
})

test('an explicit mapping wins over the inferred one', async () => {
  const data = await scanned(
    { 'routes.json': { routes: [{ route: '/users/:id' }] } },
    {
      params: PARAMS,
      app: {
        framework: 'manifest',
        manifest: 'routes.json',
        groups: { users: { params: { id: 'formTemplateId' } } },
      },
    },
  )
  assert.deepEqual(mapOf(data, 'users'), { id: 'formTemplateId' })
})

test('a param no identifier fills is reported once per group', async () => {
  const data = await scanned(
    {
      'routes.json': {
        routes: [
          { route: '/admin/reports/:id/edit' },
          { route: '/admin/templates/:id/edit' },
          { route: '/print/:reportId' },
        ],
      },
    },
    { params: PARAMS, app: { framework: 'manifest', manifest: 'routes.json' } },
  )
  // Two routes share the unfillable `:id`, and that is one problem, not two.
  assert.deepEqual(data.apps[0].unmappedParams, [
    { group: 'admin', param: 'id', route: '/admin/reports/:id/edit', routes: 2 },
    { group: 'print', param: 'reportId', route: '/print/:reportId', routes: 1 },
  ])
  assert.deepEqual(mapOf(data, 'admin'), {})
})

test('a guess is only accepted when the identifier is declared', async () => {
  const data = await scanned(
    { 'routes.json': { routes: [{ route: '/quotes/:id' }] } },
    { params: PARAMS, app: { framework: 'manifest', manifest: 'routes.json' } },
  )
  // `quoteId` would be the guess, but nothing declares it: better an honest
  // warning than a link built on an identifier that does not exist.
  assert.deepEqual(mapOf(data, 'quotes'), {})
  assert.equal(data.apps[0].unmappedParams.length, 1)
})

test('environment identifiers layer defaults, extends and own values', async () => {
  const data = await scanned(
    { 'routes.json': { routes: [{ route: '/' }] } },
    {
      params: [{ key: 'orgId', default: '1' }, { key: 'userId', default: '2' }],
      environments: [
        { name: 'Prod', base: 'https://p.test', params: { orgId: '10', userId: '20' } },
        { name: 'Preprod', base: 'https://pp.test', extends: 'Prod', params: { orgId: '11' } },
        { name: 'Bare', base: 'https://b.test' },
      ],
      app: { framework: 'manifest', manifest: 'routes.json' },
    },
  )
  const byName = Object.fromEntries(data.environments.map((e) => [e.name, e.params]))
  assert.deepEqual(byName.Prod, { orgId: '10', userId: '20' })
  assert.deepEqual(byName.Preprod, { orgId: '11', userId: '20' })
  assert.deepEqual(byName.Bare, { orgId: '1', userId: '2' })
})

test('pages sort static before dynamic, groups put _root first', async () => {
  const data = await scanned(
    {
      'routes.json': {
        routes: [
          { route: '/users/:id' }, { route: '/users/new' }, { route: '/users' },
          { route: '/' }, { route: '/albums' },
        ],
      },
    },
    { app: { framework: 'manifest', manifest: 'routes.json' } },
  )
  assert.deepEqual(data.apps[0].groups.map((g) => g.key), ['_root', 'albums', 'users'])
  assert.deepEqual(
    data.apps[0].groups.find((g) => g.key === 'users').pages.map((p) => p.p),
    ['/users', '/users/new', '/users/:id'],
  )
})

test('config errors name the problem', async () => {
  const cases = [
    [{ environments: ENV, apps: [] }, /at least one app/],
    [{ environments: ENV, apps: [{}] }, /every app needs a "name"/],
    [{ environments: [], apps: [{ name: 'A' }] }, /at least one environment/],
    [{ environments: [{ name: 'L' }], apps: [{ name: 'A' }] }, /needs a "base"/],
    [{ environments: [ENV[0], ENV[0]], apps: [{ name: 'A' }] }, /duplicate environment name/],
    [{ environments: ENV, apps: [{ name: 'A', labels: [] }] }, /"labels" must be an object/],
    [{ environments: ENV, apps: [{ name: 'A' }], params: {} }, /"params" must be an array/],
    [{ environments: ENV, apps: [{ name: 'A' }], uiLanguage: 'xx' }, /does not translate/],
    [{ environments: ENV, apps: [{ name: 'A' }], defaultLanguage: 'fr' }, /no language is declared/],
    [
      { environments: ENV, apps: [{ name: 'A' }], languages: [{ code: 'fr' }], defaultLanguage: 'zz' },
      /not declared in "languages"/,
    ],
    [
      {
        environments: [
          { name: 'A', base: 'x', extends: 'B' },
          { name: 'B', base: 'y', extends: 'A' },
        ],
        apps: [{ name: 'A' }],
      },
      /circular "extends"/,
    ],
  ]
  for (const [config, expected] of cases) {
    const dir = await project({ 'knossos.config.json': config })
    await assert.rejects(() => loadConfig(join(dir, 'knossos.config.json')), expected)
    await rm(dir, { recursive: true, force: true })
  }
})

test('an unknown framework lists the supported ones', async () => {
  await assert.rejects(
    () => scanApp({ name: 'A', framework: 'svelte' }, '/tmp'),
    /unknown framework "svelte" \(supported: nuxt, manifest, module\)/,
  )
})

// Boots a real server on an ephemeral port and returns a reader for its page.
// The CLI logs on start-up and warns about stale labels; both are muffled so the
// test output stays readable.
async function served(dir, { frozen }) {
  const log = console.log
  const warn = console.warn
  console.log = console.warn = () => {}
  let server
  try {
    server = await serve({ config: join(dir, 'knossos.config.json'), port: 0, frozen })
    // listen() is asynchronous, and its callback is where the CLI logs the URL.
    await new Promise((resolve) => server.once('listening', resolve))
  } finally {
    console.log = log
    console.warn = warn
  }
  const { port } = server.address()
  const read = async () => (await fetch(`http://localhost:${port}/`)).text()
  return { read, close: () => new Promise((resolve) => server.close(resolve)) }
}

const routeLine = (html) =>
  html.split('\n').find((l) => l.trim().startsWith('const DATA = ')).trim()

test('a frozen serve answers every reload with the start-up scan', async () => {
  const dir = await project({
    'knossos.config.json': {
      environments: ENV,
      apps: [{ name: 'A', framework: 'manifest', manifest: 'routes.json' }],
    },
    'routes.json': { routes: [{ route: '/first' }] },
  })
  const { read, close } = await served(dir, { frozen: true })
  try {
    const before = await read()
    await writeFile(join(dir, 'routes.json'), JSON.stringify({ routes: [{ route: '/second' }] }))
    const after = await read()
    assert.equal(routeLine(before), routeLine(after))
    assert.match(before, /"\/first"/)
    assert.doesNotMatch(after, /"\/second"/)
    // The page says so, so a stale map cannot be mistaken for a live one.
    assert.match(before, /"mode":"frozen"/)
  } finally {
    await close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('a live serve re-scans on every reload', async () => {
  const dir = await project({
    'knossos.config.json': {
      environments: ENV,
      apps: [{ name: 'A', framework: 'manifest', manifest: 'routes.json' }],
    },
    'routes.json': { routes: [{ route: '/first' }] },
  })
  const { read, close } = await served(dir, { frozen: false })
  try {
    const before = await read()
    await writeFile(join(dir, 'routes.json'), JSON.stringify({ routes: [{ route: '/second' }] }))
    const after = await read()
    assert.match(before, /"\/first"/)
    assert.match(after, /"\/second"/)
    assert.match(after, /"mode":"serve"/)
  } finally {
    await close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('parseArgs rejects malformed invocations', () => {
  assert.deepEqual(parseArgs(['build', '-p', '8080']).port, 8080)
  assert.equal(parseArgs([]).command, 'serve')
  assert.equal(parseArgs(['--help']).command, 'help')
  assert.throws(() => parseArgs(['-o']), /--out|-o needs a value/)
  assert.throws(() => parseArgs(['-c', '-p', '80']), /needs a value/)
  assert.throws(() => parseArgs(['-p', 'abc']), /invalid port/)
  assert.throws(() => parseArgs(['-p', '99999']), /invalid port/)
  assert.throws(() => parseArgs(['--nope']), /unknown argument/)
})
