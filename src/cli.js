import { createServer } from 'node:http'
import { writeFile, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { loadConfig, DEFAULT_CONFIG_FILE } from './config.js'
import { scan } from './scan.js'
import { render } from './render.js'

const HELP = `knossos — a thread through your Nuxt pages labyrinth

Usage:
  knossos [serve]          Serve the route map (re-scans on every reload)
  knossos build            Write a static HTML snapshot
  knossos --help           Show this help
  knossos --version        Show the version

Options:
  -c, --config <path>     Config file (default: ./${DEFAULT_CONFIG_FILE})
  -p, --port <port>       Port for serve mode (default: 5757)
  -o, --out <path>        Output file for build mode (default: ./knossos.html)
`

function parseArgs(argv) {
  const options = { command: 'serve', config: DEFAULT_CONFIG_FILE, port: 5757, out: 'knossos.html' }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === 'serve' || arg === 'build') options.command = arg
    else if (arg === '--help' || arg === '-h') options.command = 'help'
    else if (arg === '--version' || arg === '-v') options.command = 'version'
    else if (arg === '--config' || arg === '-c') options.config = argv[++i]
    else if (arg === '--port' || arg === '-p') options.port = Number(argv[++i])
    else if (arg === '--out' || arg === '-o') options.out = argv[++i]
    else throw new Error(`unknown argument: ${arg} (see knossos --help)`)
  }
  return options
}

async function version() {
  const packagePath = fileURLToPath(new URL('../package.json', import.meta.url))
  const { version } = JSON.parse(await readFile(packagePath, 'utf8'))
  console.log(version)
}

async function buildPage(configPath) {
  const config = await loadConfig(configPath)
  const data = await scan(config)
  return render(data)
}

async function serve(options) {
  await buildPage(options.config) // fail fast on config errors before listening
  const server = createServer(async (request, response) => {
    try {
      const html = await buildPage(options.config)
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(html)
    } catch (error) {
      response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      response.end(`knossos: ${error.message}\n`)
    }
  })
  server.listen(options.port, () => {
    console.log(`knossos: http://localhost:${options.port} (config: ${options.config})`)
  })
}

async function build(options) {
  const html = await buildPage(options.config)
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
