import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const templatePath = fileURLToPath(new URL('./template.html', import.meta.url))
const faviconPath = fileURLToPath(new URL('./favicon.svg', import.meta.url))

export async function render(data) {
  const [template, favicon] = await Promise.all([
    readFile(templatePath, 'utf8'),
    readFile(faviconPath, 'utf8'),
  ])
  const json = JSON.stringify(data).replace(/</g, '\\u003c')
  // Replacements go through a function: as a string, `$&` and friends would be
  // read as replacement patterns and mangle any title or label containing one.
  return template
    .replace('__KNOSSOS_TITLE__', () => escapeHtml(data.title))
    .replace('__KNOSSOS_FAVICON__', () => faviconDataUri(favicon))
    .replace('"__KNOSSOS_DATA__"', () => json)
}

// The report is one standalone file, so the mark travels inside it. Only the
// characters that would end the attribute or confuse a URL parser are escaped;
// leaving the rest readable keeps the data URI far shorter than base64.
function faviconDataUri(svg) {
  const compact = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim()
  const encoded = compact.replace(/["#%<>]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
  return `data:image/svg+xml,${encoded}`
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
