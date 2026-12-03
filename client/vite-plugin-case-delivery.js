import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

const MODULE = 'virtual:case-delivery'

// Original URLs remain the keys for layout and post links. Delivery URLs are
// content-addressed, so media can be cached permanently without stale edits.
export default function caseDelivery() {
  let command
  let root
  const cache = new Map()
  return {
    name: 'case-delivery',
    configResolved(config) {
      command = config.command
      root = path.join(config.root, 'public/assets/works')
    },
    resolveId(id) {
      if (id === MODULE) return `\0${MODULE}`
    },
    async load(id) {
      if (id !== `\0${MODULE}`) return
      if (command !== 'build') return 'export default {}'
      const entries = []
      const walk = async (directory) => {
        for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
          const file = path.join(directory, entry.name)
          if (entry.isDirectory()) await walk(file)
          else if (/\.(mp4|png|jpe?g|webp)$/i.test(file)) entries.push(file)
        }
      }
      await walk(root)
      const manifest = {}
      for (const file of entries) {
        const original = await fs.readFile(file)
        const digest = createHash('sha256').update(original).digest('hex').slice(0, 16)
        const relative = path.relative(root, file).split(path.sep).join('/')
        let output = original
        let extension = path.extname(file)
        if (/\.(png|jpe?g)$/i.test(file)) {
          let candidate = cache.get(digest)
          if (!candidate) {
            // Full original dimensions, no palette quantisation or lossy pass.
            candidate = await sharp(original).webp({ lossless: true, effort: 6 }).toBuffer()
            cache.set(digest, candidate)
          }
          if (candidate.length < original.length) {
            const decode = (buffer) => sharp(buffer).ensureAlpha().raw().toBuffer()
            const [before, after] = await Promise.all([decode(original), decode(candidate)])
            if (!before.equals(after)) throw new Error(`Lossless pixel check failed: ${relative}`)
            output = candidate
            extension = '.webp'
          }
        }
        const name = relative.replace(/\.[^.]+$/, '').replaceAll('/', '-')
        const outputHash = createHash('sha256').update(output).digest('hex').slice(0, 16)
        const url = `case-media/${name}.${outputHash}${extension}`
        this.emitFile({ type: 'asset', fileName: url, source: output })
        manifest[`/assets/works/${relative}`] = `/${url}`
      }
      return `export default ${JSON.stringify(manifest)}`
    },
  }
}
