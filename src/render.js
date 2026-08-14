import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const templatePath = fileURLToPath(new URL('./template.html', import.meta.url))

export async function render(data) {
  const template = await readFile(templatePath, 'utf8')
  const json = JSON.stringify(data).replace(/</g, '\\u003c')
  return template
    .replace('__KNOSSOS_TITLE__', escapeHtml(data.title))
    .replace('"__KNOSSOS_DATA__"', json)
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
