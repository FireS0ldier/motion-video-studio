import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseScript } from '../../engine/core/script.ts'
import { resolveTimeline } from '../../engine/core/timeline.ts'
import { estimateTiming, Timing } from '../../engine/core/timing.ts'
import { IPHONE_ASPECT, iphoneGeometry, iphoneHeightForWidth } from '../../engine/kit/iphone.ts'
import { CHANGE_DURATION, changeFrame, changeLength, momentum, type ScreenChange } from '../../engine/kit/mobile.ts'
import { appIntro, appPromo, planPromo, stepAt, tourDuration, tourTimes, type AppStep } from '../../engine/templates/app.ts'
import { commentText, resolveTemplate, tsString } from '../../cli/commands/new.ts'

const empty = () => new Timing({ version: 1, source: 'manual', words: [], sentences: [], sections: [] })
const at = (a: unknown) => (typeof a === 'number' ? a : 0)

describe('iphoneGeometry', () => {
  it('builds the phone around the exact screen aspect', () => {
    for (const aspect of [IPHONE_ASPECT, 1179 / 2556, 0.5, 9 / 16]) {
      const g = iphoneGeometry(500, 400, 900, aspect)
      expect(g.screen.w / g.screen.h).toBeCloseTo(aspect, 9)
      expect(g.body.h).toBeCloseTo(900, 9)
      expect(g.body.x + g.body.w / 2).toBeCloseTo(500, 9)
      expect(g.body.y + g.body.h / 2).toBeCloseTo(400, 9)
      // even border on all sides, concentric corners
      const left = g.screen.x - g.body.x
      const top = g.screen.y - g.body.y
      expect(left).toBeCloseTo(top, 9)
      expect(g.bodyRadius).toBeCloseTo(g.screenRadius + left, 9)
      // island centred, below the top edge of the screen
      expect(g.island.x + g.island.w / 2).toBeCloseTo(500, 9)
      expect(g.island.w).toBeCloseTo(g.ws * 0.3134, 9)
      expect(g.island.y).toBeGreaterThan(g.screen.y)
    }
  })
  it('matches the iPhone 16 Pro body proportions', () => {
    const g = iphoneGeometry(0, 0, 1000)
    expect(g.body.w / g.body.h).toBeCloseTo(71.5 / 149.6, 2)
  })
  it('inverts width to height', () => {
    const h = iphoneHeightForWidth(430)
    expect(iphoneGeometry(0, 0, h).body.w).toBeCloseTo(430, 6)
  })
})

describe('changeFrame', () => {
  const kinds: ScreenChange[] = ['push', 'pop', 'sheet', 'dismiss', 'fade']
  it('starts with the new screen out of view and ends at rest', () => {
    expect(changeFrame('push', 0).in.x).toBeCloseTo(1, 6)
    expect(changeFrame('pop', 0).out.x).toBeCloseTo(0, 6)
    expect(changeFrame('sheet', 0).in.y).toBeGreaterThan(1)
    expect(changeFrame('fade', 0).in.opacity).toBeCloseTo(0, 6)
    for (const k of kinds) {
      const end = changeFrame(k, changeLength(k) + 0.01)
      expect(end.in).toEqual({ x: 0, y: 0, scale: 1, dim: 0, radius: 0, opacity: 1 })
      expect(end.edge).toBe(0)
    }
  })
  it('moves monotonically', () => {
    let prev = Infinity
    for (let t = 0; t <= CHANGE_DURATION.push; t += 0.02) {
      const x = changeFrame('push', t).in.x
      expect(x).toBeLessThanOrEqual(prev + 1e-9)
      prev = x
    }
  })
  it('draws the leaving screen on top for pop and dismiss', () => {
    expect(changeFrame('pop', 0.2).inOnTop).toBe(false)
    expect(changeFrame('dismiss', 0.2).inOnTop).toBe(false)
    expect(changeFrame('dismiss', 0.2).backdrop).toBe(true)
    expect(changeFrame('push', 0.2).inOnTop).toBe(true)
  })
})

describe('momentum', () => {
  it('runs 0→1, monotonic, quick start', () => {
    expect(momentum(0)).toBe(0)
    expect(momentum(1)).toBeCloseTo(1, 6)
    expect(momentum(0.2)).toBeGreaterThan(0.45)
    let prev = -1
    for (let u = 0; u <= 1.0001; u += 0.01) {
      const v = momentum(u)
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
  })
})

const steps: AppStep[] = [
  { screen: 'a.png', title: 'A' },
  { screen: 'b.png', title: 'B', hold: 2 },
  { screen: 'c.png', title: 'C' },
]

describe('tourTimes', () => {
  it('chains holds without a voiceover', () => {
    const t = tourTimes(steps, { start: 10, end: 30, voice: false, at, section: () => null })
    expect(t).toEqual([10, 10 + 0.6 + 3.2, 10 + 0.6 + 3.2 + 2])
    expect(tourDuration(steps)).toBeCloseTo(0.6 + 3.2 + 2 + 3.2, 9)
  })
  it('uses sections with a voiceover and fills gaps evenly', () => {
    const sec: Record<string, number> = { 'feature-3': 20 }
    const t = tourTimes(steps, { start: 10, end: 30, voice: true, at, section: (id) => sec[id] ?? null })
    expect(t[0]).toBe(10)
    expect(t[1]).toBeCloseTo(15, 9)
    expect(t[2]).toBe(20)
  })
  it('honours explicit starts and keeps steps apart', () => {
    const s = [steps[0]!, { ...steps[1]!, at: 0.2 }, steps[2]!]
    const t = tourTimes(s, { start: 0, end: 30, voice: false, at, section: () => null })
    expect(t[1]).toBeCloseTo(0.8, 9) // 0.2 clamped to the 0.8 s minimum gap
    for (let i = 1; i < t.length; i++) expect(t[i]! - t[i - 1]!).toBeGreaterThanOrEqual(0.8 - 1e-9)
  })
  it('never holds a step shorter than the minimum gap, and keeps tourDuration in step', () => {
    const s = [{ ...steps[0]!, hold: 0 }, { ...steps[1]!, hold: 0 }, steps[2]!]
    const t = tourTimes(s, { start: 0, end: 30, voice: false, at, section: () => null })
    expect(t).toEqual([0, 0.6 + 0.8, 0.6 + 1.6])
    expect(tourDuration(s)).toBeCloseTo(0.6 + 0.8 + 0.8 + 3.2, 9)
  })
  it('chains from an explicit start of the first step', () => {
    const s = [{ ...steps[0]!, at: 2 }, steps[1]!, steps[2]!]
    const t = tourTimes(s, { start: 0, end: 30, voice: false, at, section: () => null })
    expect(t).toEqual([2, 2 + 3.2, 2 + 3.2 + 2])
  })
  it('stepAt picks the current step', () => {
    const times = [0, 4, 8]
    expect(stepAt(times, -1)).toEqual({ i: 0, since: -1 })
    expect(stepAt(times, 4)).toEqual({ i: 1, since: 0 })
    expect(stepAt(times, 9).i).toBe(2)
  })
})

const config = {
  name: 'Acme',
  features: [
    { screen: 'screens/1.png', title: 'One' },
    { screen: 'screens/2.png', title: 'Two', change: 'sheet' as const },
    { screen: 'screens/3.png', title: 'Three' },
    { screen: 'screens/4.png', title: 'Four' },
  ],
}

describe('appPromo', () => {
  it('plans a music-only promo in seconds', () => {
    const p = planPromo(config)
    expect(p.intro).toEqual([0, 2.6])
    expect(p.tour[1] - p.tour[0]).toBeCloseTo(0.6 + 4 * 3.2, 9)
    expect(p.gallery).not.toBeNull()
    expect(p.duration).toBeCloseTo(22.6, 9)
    expect(planPromo({ ...config, features: config.features.slice(0, 2) }).gallery).toBeNull()
    expect(planPromo({ ...config, gallery: false }).gallery).toBeNull()
    expect(planPromo({ ...config, durations: { cta: 5 } }).duration).toBeCloseTo(24, 9)
    expect(planPromo({ ...config, durations: { intro: undefined } }).duration).toBeCloseTo(22.6, 9)
    // an options object asks for the gallery even with fewer than 3 images
    expect(planPromo({ ...config, features: config.features.slice(0, 1), gallery: { title: 'All' } }).gallery).not.toBeNull()
  })
  it('uses replaced scenes in timelineWith', () => {
    const promo = appPromo(config)
    const mine = appIntro({ name: 'my-intro', app: 'Acme' })
    const entries = resolveTimeline(promo.timelineWith({ ...promo, intro: mine }), empty(), () => {})
    expect(entries.map((e) => e.id)).toEqual(['my-intro', 'app-tour', 'app-gallery', 'app-cta'])
    // a gallery of your own gets a slot even when the config has none
    const two = appPromo({ ...config, features: config.features.slice(0, 2) })
    expect(two.gallery).toBeNull()
    const withGallery = resolveTimeline(two.timelineWith({ gallery: appIntro({ name: 'my-gallery', app: 'Acme' }) }), empty(), () => {})
    expect(withGallery.map((e) => e.id)).toEqual(['app-intro', 'app-tour', 'my-gallery', 'app-cta'])
  })
  it('resolves the templates\' example scripts without warnings', () => {
    for (const dir of ['app', 'app-de']) {
      const root = join(import.meta.dirname, '..', '..', 'templates', dir)
      const script = parseScript(readFileSync(join(root, 'script.example.md'), 'utf8').replaceAll('{{title}}', 'Acme'))
      const timing = new Timing(estimateTiming(script))
      const warnings: string[] = []
      const entries = resolveTimeline(appPromo(config).timeline, timing, (m) => warnings.push(m))
      expect(warnings, dir).toEqual([])
      expect(entries.map((e) => e.id)).toEqual(['app-intro', 'app-tour', 'app-gallery', 'app-cta'])
    }
  })
  it('resolves its timeline without a voiceover and without warnings', () => {
    const promo = appPromo(config)
    const warnings: string[] = []
    const entries = resolveTimeline(promo.timeline, empty(), (m) => warnings.push(m))
    expect(warnings).toEqual([])
    expect(entries.map((e) => e.id)).toEqual(['app-intro', 'app-tour', 'app-gallery', 'app-cta'])
    expect(entries.map((e) => e.start)).toEqual([0, promo.plan.tour[0], promo.plan.gallery![0], promo.plan.cta[0]])
    expect(entries.at(-1)!.end).toBeCloseTo(promo.plan.duration, 9)
  })
  it('starts scenes at the script sections with a voiceover', () => {
    const script = parseScript(
      ['## Intro {#intro}', 'Meet Acme today.', '## One {#feature-1}', 'First feature here.', '## Two {#feature-2}', 'Second one.', '## Three {#feature-3}', 'Third.', '## Four {#feature-4}', 'Fourth.', '## Gallery {#gallery}', 'All together now.', '## CTA {#cta}', 'Get Acme.'].join('\n'),
    )
    const timing = new Timing(estimateTiming(script))
    const warnings: string[] = []
    const entries = resolveTimeline(appPromo(config).timeline, timing, (m) => warnings.push(m))
    expect(warnings).toEqual([])
    expect(entries[1]!.start).toBeCloseTo(timing.cutAt(timing.section('feature-1')!.start, 0.15), 9)
    expect(entries[3]!.start).toBeCloseTo(timing.cutAt(timing.section('cta')!.start, 0.15), 9)
    expect(entries.at(-1)!.end).toBeGreaterThanOrEqual(timing.end)
  })
})

describe('mvs new helpers', () => {
  const dirs = ['starter', 'starter-de', 'app', 'app-de', 'other']
  it('picks the German variant of a template', () => {
    expect(resolveTemplate(undefined, undefined, dirs)).toBe('starter')
    expect(resolveTemplate(undefined, 'de', dirs)).toBe('starter-de')
    expect(resolveTemplate('app', 'de-DE', dirs)).toBe('app-de')
    expect(resolveTemplate('app', 'en', dirs)).toBe('app')
    expect(resolveTemplate('app-de', 'de', dirs)).toBe('app-de')
    expect(() => resolveTemplate('other', 'de', dirs)).toThrow(/German/)
    expect(() => resolveTemplate('nope', 'de', dirs)).toThrow(/not found/)
    expect(() => resolveTemplate('../README.md', undefined, dirs)).toThrow(/not found/)
  })
  it('escapes titles for TypeScript strings', () => {
    expect(tsString("Finn's App")).toBe("Finn\\'s App")
    expect(tsString('a\\b')).toBe('a\\\\b')
    expect(tsString('A\nB\r\tC')).toBe('A B C')
    expect(tsString('A */ B')).toBe('A *\\/ B') // cannot end the JSDoc comment it lands in
    expect(commentText("Finn's */ App\n")).toBe("Finn's *\\/ App")
  })
})
