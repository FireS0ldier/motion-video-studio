/**
 * Generates the demo's iPhone screenshots, screen recording and app icon from
 * the HTML mock in this folder (fictional "Tidy" planner app):
 *   assets/screens/01-week.png, 02-add.png, 04-focus.png   (1206×2622, iPhone 16 Pro @3x)
 *   assets/screens/05-stats.png                            (1206×5400, tall: scrolls in the video)
 *   assets/recordings/03-done.mp4                          (604×1312, 30 fps, 5 s)
 *   assets/brand/icon.png                                  (1024×1024, square corners)
 * and the wireframe placeholders of templates/app (--placeholders).
 *
 * Run: npx tsx projects/tidy-app/assets-src/make-assets.ts [--placeholders]
 */

import { mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchBrowser } from '../../../cli/lib/browser.ts'
import { ffmpeg } from '../../../cli/lib/ffmpeg.ts'
import { startServer } from '../../../cli/lib/server.ts'

const here = dirname(fileURLToPath(import.meta.url))
const assets = join(here, '..', 'assets')
const server = await startServer({ hmr: false, quiet: true })
const url = (q: string) => `${server.url}/projects/tidy-app/assets-src/tidy.html?${q}`
const browser = await launchBrowser()

async function shot(q: string, out: string, o: { w?: number; h?: number; scale?: number } = {}) {
  const page = await browser.newPage({ viewport: { width: o.w ?? 402, height: o.h ?? 874 }, deviceScaleFactor: o.scale ?? 3 })
  await page.goto(url(q))
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: out })
  await page.close()
  console.log(out.slice(out.indexOf('assets')))
}

try {
  if (process.argv.includes('--placeholders')) {
    const dir = join(here, '..', '..', '..', 'templates', 'app', 'assets')
    mkdirSync(join(dir, 'screens'), { recursive: true })
    mkdirSync(join(dir, 'brand'), { recursive: true })
    const names = ['01-home', '02-detail', '03-create', '04-stats']
    for (const n of names) await shot(`s=wire&label=${encodeURIComponent(`screens/${n}.png`)}`, join(dir, 'screens', `${n}.png`), { scale: 1.5 })
    await shot('s=icon', join(dir, 'brand', 'icon.png'), { w: 1024, h: 1024, scale: 0.25 })
    // the German template shares the same placeholders
    const de = join(here, '..', '..', '..', 'templates', 'app-de', 'assets')
    mkdirSync(join(de, 'screens'), { recursive: true })
    mkdirSync(join(de, 'brand'), { recursive: true })
    for (const n of names) await shot(`s=wire&label=${encodeURIComponent(`screens/${n}.png`)}`, join(de, 'screens', `${n}.png`), { scale: 1.5 })
    await shot('s=icon', join(de, 'brand', 'icon.png'), { w: 1024, h: 1024, scale: 0.25 })
  } else {
    mkdirSync(join(assets, 'screens'), { recursive: true })
    mkdirSync(join(assets, 'recordings'), { recursive: true })
    mkdirSync(join(assets, 'brand'), { recursive: true })
    await shot('s=week', join(assets, 'screens', '01-week.png'))
    await shot('s=add', join(assets, 'screens', '02-add.png'))
    await shot('s=focus', join(assets, 'screens', '04-focus.png'))
    await shot('s=stats', join(assets, 'screens', '05-stats.png'), { h: 1800 })
    await shot('s=icon', join(assets, 'brand', 'icon.png'), { w: 1024, h: 1024, scale: 1 })

    // screen recording: frame-exact capture of the tick-off animation
    const rec = await browser.newPage({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 1.5 })
    await rec.goto(url('s=week'))
    await rec.evaluate(() => document.fonts.ready)
    const tmp = join(here, '.frames')
    rmSync(tmp, { recursive: true, force: true })
    mkdirSync(tmp)
    const fps = 30
    for (let i = 0; i < fps * 5; i++) {
      await rec.evaluate((t) => (window as unknown as { render(t: number): void }).render(t), i / fps)
      await rec.screenshot({ path: join(tmp, `${String(i).padStart(5, '0')}.png`) })
    }
    // 603×1311 (odd size): padded to 604×1312 for yuv420p
    await ffmpeg(['-framerate', String(fps), '-i', join(tmp, '%05d.png'), '-vf', 'scale=604:1312:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', join(assets, 'recordings', '03-done.mp4')])
    rmSync(tmp, { recursive: true, force: true })
    console.log('assets/recordings/03-done.mp4')
  }
} finally {
  await browser.close()
  await server.close()
}
