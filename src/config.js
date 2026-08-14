import { readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'

export const DEFAULT_CONFIG_FILE = 'knossos.config.json'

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
  }
  if (!Array.isArray(config.environments) || config.environments.length === 0) {
    throw new Error(`config must declare at least one environment in "environments"`)
  }

  return {
    title: config.title ?? 'Knossos',
    environments: config.environments,
    params: config.params ?? [],
    apps: config.apps,
    rootDir: dirname(absolutePath),
  }
}
