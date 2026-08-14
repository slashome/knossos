// Example manifest generator for an app whose routes are declared in code
// rather than files (a hand-written route table, an i18n router, …).
// Adapt the import and the mapping to your router, drop it in the app's
// scripts/ directory and run it whenever routes change:
//
//   pnpm dlx tsx scripts/generate-knossos-manifest.ts
//
import { writeFileSync } from 'node:fs'
import { allRoutes } from '../src/router'

const routes = allRoutes.map((route) => ({
  route: route.path,
  group: route.file.split('/')[0],
  label: route.name,
}))

writeFileSync('knossos.routes.json', JSON.stringify({ routes }, null, 2) + '\n')
console.log(`knossos manifest: ${routes.length} routes`)
