import { readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const distDir = join(process.cwd(), 'dist')
let renamedCount = 0

function decodeRepeatedly(value) {
  let decoded = value
  for (let i = 0; i < 4; i++) {
    let next
    try {
      next = decodeURI(decoded)
    }
    catch {
      break
    }
    if (next === decoded)
      break
    decoded = next
  }
  return decoded
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const source = join(dir, entry.name)
    if (entry.isDirectory())
      await walk(source)

    const decodedName = decodeRepeatedly(entry.name)
    if (decodedName === entry.name)
      continue

    const target = join(dir, decodedName)
    try {
      await rename(source, target)
      renamedCount++
    }
    catch (error) {
      if (error.code === 'ENOTEMPTY' || error.code === 'EEXIST')
        throw new Error(`Cannot rename ${source} to ${target}: target already exists`)
      throw error
    }
  }
}

await walk(distDir)

const sitemapPath = join(distDir, 'sitemap.xml')
const sitemap = await readFile(sitemapPath, 'utf8')
const normalizedSitemap = sitemap.replace(
  /<loc>(.*?)<\/loc>/g,
  (_, url) => `<loc>${encodeURI(decodeRepeatedly(url))}</loc>`,
)
if (normalizedSitemap !== sitemap)
  await writeFile(sitemapPath, normalizedSitemap)

console.log(`Decoded ${renamedCount} encoded paths in dist/`)
