/**
 * End-to-end: the app promo template (mvs new --template app). Music only, no
 * voiceover: must pass mvs check without warnings and render in 16:9 and 9:16.
 * Needs Chromium + ffmpeg.
 */

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tourTimes, type AppStep } from '../../engine/templates/app.ts'

const ROOT = join(import.meta.dirname, '..', '..')
const ID = `e2e-app-${process.pid}`
const ID_DE = `e2e-app-de-${process.pid}`
const OUT = join(ROOT, 'out', ID)

function mvs(...args: string[]) {
  const r = spawnSync(process.execPath, [join(ROOT, 'cli', 'bin.mjs'), ...args], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', MVS_WORKERS: '2' } })
  return { code: r.status ?? 1, out: (r.stdout ?? '') + (r.stderr ?? '') }
}

const pngs = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.png')).sort() : [])

function size(file: string): [number, number] {
  const r = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', file], { encoding: 'utf8' })
  const s = JSON.parse(r.stdout).streams[0] as { width: number; height: number }
  return [s.width, s.height]
}

const gray = (file: string) => spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 64 * 1024 * 1024 }).stdout as Buffer

function contrast(file: string): number {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 64 * 1024 * 1024 })
  const px = r.stdout as Buffer
  let min = 255
  let max = 0
  for (let i = 0; i < px.length; i += 7) {
    min = Math.min(min, px[i]!)
    max = Math.max(max, px[i]!)
  }
  return max - min
}

const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex')

/** Still times derived from the scaffolded project: mvs info for the scenes, tourTimes for the steps. */
let T: { intro: number; entrance: number; rest: number; sheet: number; gallery: number; cta: number }

describe('app promo template', () => {
  beforeAll(() => {
    const r = mvs('new', ID, '--template', 'app', '--title', "Finn's App")
    expect(r.code, r.out).toBe(0)
    const info = JSON.parse(mvs('info', ID, '--json').out) as { scenes: { id: string; start: number; end: number }[] }
    const sc = Object.fromEntries(info.scenes.map((x) => [x.id, x]))
    // the template's features: one line each; the test relies on default holds
    const app = readFileSync(join(ROOT, 'projects', ID, 'app.ts'), 'utf8')
    const lines = app.split('\n').filter((l) => /^\s*\{ screen:/.test(l))
    expect(app).not.toMatch(/\bhold:/)
    const sheet = lines.findIndex((l) => l.includes("change: 'sheet'"))
    expect(sheet).toBeGreaterThan(0)
    const tour = sc['app-tour']!
    const steps = lines.map((_, i) => ({ screen: `${i}.png`, title: `${i}` }) as AppStep)
    const times = tourTimes(steps, { start: tour.start, end: tour.end, voice: false, at: () => 0, section: () => null })
    const mid = (x: { start: number; end: number }) => (x.start + x.end) / 2
    T = {
      intro: mid(sc['app-intro']!),
      entrance: tour.start + 0.35, // phone still flying in
      rest: times[1]! - 1.2, // first screen settled, headline on
      sheet: times[sheet]! + 0.22, // sheet halfway up
      gallery: mid(sc['app-gallery']!),
      cta: sc['app-cta']!.end - 0.8,
    }
  })
  afterAll(() => {
    for (const id of [ID, ID_DE]) {
      rmSync(join(ROOT, 'projects', id), { recursive: true, force: true })
      rmSync(join(ROOT, 'out', id), { recursive: true, force: true })
    }
  })

  it('passes mvs check without warnings (music only)', () => {
    const r = mvs('check', ID, '--step', '1')
    expect(r.code, r.out).toBe(0)
    expect(r.out).toContain('No errors (0 warning(s))')
  })

  it('renders every scene in 16:9 and 9:16', () => {
    const times = [T.intro, T.entrance, T.rest, T.sheet, T.gallery, T.cta].map((t) => t.toFixed(2)).join(',')
    const a = mvs('still', ID, '--t', times, '--scale', '0.25', '--out', `out/${ID}/land`)
    expect(a.code, a.out).toBe(0)
    const b = mvs('still', ID, '--t', times, '--scale', '0.25', '--format', 'vertical', '--out', `out/${ID}/vert`)
    expect(b.code, b.out).toBe(0)
    for (const [dir, wh] of [['land', [480, 270]], ['vert', [270, 480]]] as const) {
      const files = pngs(join(OUT, dir))
      expect(files.length, dir).toBe(6)
      for (const f of files) {
        const file = join(OUT, dir, f)
        expect(size(file)).toEqual(wh)
        expect(contrast(file), f).toBeGreaterThan(60)
      }
    }
  })

  it('is deterministic during a screen change', () => {
    const t = T.sheet.toFixed(2)
    const a = mvs('still', ID, '--t', t, '--scale', '0.25', '--out', `out/${ID}/d1`)
    const b = mvs('still', ID, '--t', t, '--scale', '0.25', '--out', `out/${ID}/d2`)
    expect(a.code, a.out).toBe(0)
    expect(b.code, b.out).toBe(0)
    expect(sha(join(OUT, 'd1', pngs(join(OUT, 'd1'))[0]!))).toBe(sha(join(OUT, 'd2', pngs(join(OUT, 'd2'))[0]!)))
  })

  it('has a German variant that checks clean and renders its German store buttons', () => {
    const r = mvs('new', ID_DE, '--template', 'app', '--language', 'de')
    expect(r.code, r.out).toBe(0)
    expect(readFileSync(join(ROOT, 'projects', ID_DE, 'app.ts'), 'utf8')).toContain("language: 'de'")
    const c = mvs('check', ID_DE, '--step', '1')
    expect(c.code, c.out).toBe(0)
    expect(c.out).toContain('No errors (0 warning(s))')
    const st = mvs('still', ID_DE, '--t', T.cta.toFixed(2), '--scale', '0.25', '--out', `out/${ID_DE}/cta`)
    expect(st.code, st.out).toBe(0)
  })

  it('keeps the same brightness with and without motion blur (no flicker)', () => {
    // strong bloom on light screenshots: accumulated frames used to bloom weaker than
    // single-sample ones, so videos flickered where the sample count changed
    const brand = join(ROOT, 'projects', ID, 'brand.ts')
    writeFileSync(brand, readFileSync(brand, 'utf8').replace(/bloom: \{[^}]*\}/, 'bloom: { strength: 0.35, radius: 0.7, threshold: 0.75 }'))
    const t = T.rest.toFixed(2)
    for (const n of ['1', '4']) {
      const r = mvs('still', ID, '--t', t, '--scale', '0.5', '--samples', n, '--out', `out/${ID}/mb${n}`)
      expect(r.code, r.out).toBe(0)
    }
    const a = gray(join(OUT, 'mb1', pngs(join(OUT, 'mb1'))[0]!))
    const b = gray(join(OUT, 'mb4', pngs(join(OUT, 'mb4'))[0]!))
    let sum = 0
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!)
    expect(sum / a.length).toBeLessThan(1)
  })

  it('--force replaces a project without leaving the old template behind', () => {
    const r = mvs('new', ID_DE, '--force')
    expect(r.code, r.out).toBe(0)
    expect(existsSync(join(ROOT, 'projects', ID_DE, 'app.ts'))).toBe(false)
    expect(existsSync(join(ROOT, 'projects', ID_DE, 'script.md'))).toBe(true)
  })
})
