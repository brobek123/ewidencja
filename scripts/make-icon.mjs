import { Jimp } from 'jimp'
import pngToIco from 'png-to-ico'
import { writeFileSync, mkdirSync, existsSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const here = dirname(fileURLToPath(import.meta.url))
const src = process.argv[2]
if (!src) {
  console.error('Podaj ścieżkę do źródłowego PNG jako argument.')
  process.exit(1)
}

const buildDir = join(here, '..', 'build')
if (!existsSync(buildDir)) mkdirSync(buildDir, { recursive: true })

const sizes = [256, 128, 64, 48, 32, 16]
const buffers = []
for (const s of sizes) {
  const img = await Jimp.read(src)
  img.resize({ w: s, h: s })
  buffers.push(await img.getBuffer('image/png'))
}

const ico = await pngToIco(buffers)
writeFileSync(join(buildDir, 'icon.ico'), ico)

const big = await Jimp.read(src)
big.resize({ w: 256, h: 256 })
writeFileSync(join(buildDir, 'icon.png'), await big.getBuffer('image/png'))

console.log('Utworzono build/icon.ico oraz build/icon.png')
