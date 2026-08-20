import { createServer } from 'node:http'
import { writeFile, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { loadConfig, DEFAULT_CONFIG_FILE } from './config.js'
import { scan } from './scan.js'
import { render } from './render.js'

const HELP = `knossos — a thread through your frontend routing labyrinth

Usage:
  knossos [serve]          Serve the route map (re-scans on every reload)
  knossos serve --frozen   Serve the start-up scan, unchanged on every reload
  knossos build            Write a static HTML snapshot
  knossos --help           Show this help
  knossos --version        Show the version

Options:
  -c, --config <path>     Config file (default: ./${DEFAULT_CONFIG_FILE})
  -p, --port <port>       Port for serve mode (default: 5757)
  -o, --out <path>        Output file for build mode (default: ./knossos.html)
      --frozen            Scan once at start-up instead of on every request (serve mode)
`

export function parseArgs(argv) {
  const options = {
    command: 'serve',
    config: DEFAULT_CONFIG_FILE,
    port: 5757,
    out: 'knossos.html',
    frozen: false,
  }
  // A flag whose value is missing reads the next flag as its value, or nothing
  // at all — both fail far from the cause, so they are caught here.
  const value = (flag, i) => {
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('-')) {
      throw new Error(`${flag} needs a value (see knossos --help)`)
    }
    return next
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === 'serve' || arg === 'build') options.command = arg
    else if (arg === '--help' || arg === '-h') options.command = 'help'
    else if (arg === '--version' || arg === '-v') options.command = 'version'
    else if (arg === '--frozen') options.frozen = true
    else if (arg === '--config' || arg === '-c') options.config = value(arg, i++)
    else if (arg === '--out' || arg === '-o') options.out = value(arg, i++)
    else if (arg === '--port' || arg === '-p') {
      const raw = value(arg, i++)
      const port = Number(raw)
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error(`invalid port: ${raw} (expected an integer between 0 and 65535)`)
      }
      options.port = port
    } else throw new Error(`unknown argument: ${arg} (see knossos --help)`)
  }
  return options
}

async function version() {
  const packagePath = fileURLToPath(new URL('../package.json', import.meta.url))
  const { version } = JSON.parse(await readFile(packagePath, 'utf8'))
  console.log(version)
}

// `mode` reaches the page so the footer can tell a live re-scan (serve) from a
// frozen snapshot (build) — the same template serves both.
async function buildPage(configPath, mode) {
  const config = await loadConfig(configPath)
  const data = await scan(config)
  return { html: await render({ ...data, mode }), data }
}

const REASONS = {
  orphan: 'matches no scanned route',
  superseded: 'already declared in the page',
}

// Reported once per run rather than on every request: in serve mode this comes
// from the start-up scan, and stays quiet until the next restart.
function warnStaleLabels(data) {
  for (const app of data.apps) {
    for (const { route, reason } of app.staleLabels ?? []) {
      console.warn(`knossos: app "${app.name}": label "${route}" ${REASONS[reason]}`)
    }
    for (const route of app.duplicateRoutes ?? []) {
      console.warn(`knossos: app "${app.name}": "${route}" is declared by more than one page`)
    }
    for (const { group, param, route, routes } of app.unmappedParams ?? []) {
      const also = routes > 1 ? `, ${routes} routes` : ''
      console.warn(
        `knossos: app "${app.name}": nothing fills ":${param}" in group "${group}"` +
          ` (e.g. "${route}"${also}) — add groups.${group}.params`,
      )
    }
    for (const { route, language, key } of app.missingTranslations ?? []) {
      console.warn(
        key
          ? `knossos: app "${app.name}": "${route}" has no "${language}" translation for "${key}"`
          : `knossos: app "${app.name}": "${route}" has no "${language}" path`,
      )
    }
  }
}

export async function serve(options) {
  // fail fast on config errors before listening, and report stale labels once
  const first = await buildPage(options.config, options.frozen ? 'frozen' : 'serve')
  warnStaleLabels(first.data)
  const server = createServer(async (request, response) => {
    try {
      // Frozen answers every request with the start-up scan: the map stays
      // identical across reloads, the scanners run once rather than per hit,
      // and the warnings above describe exactly what the page shows.
      const { html } = options.frozen ? first : await buildPage(options.config, 'serve')
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(html)
    } catch (error) {
      response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      response.end(`knossos: ${error.message}\n`)
    }
  })
  // Without this the port being taken surfaces as an unhandled error and a stack
  // trace, which reads as a crash rather than as the one-line problem it is.
  server.on('error', (error) => {
    const message =
      error.code === 'EADDRINUSE'
        ? `port ${options.port} is already in use (try knossos -p <other port>)`
        : error.code === 'EACCES'
          ? `port ${options.port} needs elevated privileges (try a port above 1023)`
          : error.message
    console.error(`knossos: ${message}`)
    process.exit(1)
  })
  server.listen(options.port, () => {
    const frozen = options.frozen ? ', frozen' : ''
    const { port } = server.address()
    console.log(`knossos: http://localhost:${port} (config: ${options.config}${frozen})`)
  })
  return server
}

async function build(options) {
  const { html, data } = await buildPage(options.config, 'build')
  warnStaleLabels(data)
  await writeFile(options.out, html)
  console.log(`knossos: wrote ${options.out}`)
}

export async function run(argv) {
  const options = parseArgs(argv)
  if (options.command === 'help') return console.log(HELP)
  if (options.command === 'version') return version()
  if (options.command === 'build') return build(options)
  return serve(options)
}
