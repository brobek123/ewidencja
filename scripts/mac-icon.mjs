import { Jimp } from 'jimp'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const here = dirname(fileURLToPath(import.meta.url))
const iconPath = join(here, '..', 'build', 'icon.png')

const img = await Jimp.read(iconPath)
img.resize({ w: 1024, h: 1024 })
await img.write(iconPath)

console.log('Powiększono build/icon.png do 1024x1024 (wymagane przez macOS).')
