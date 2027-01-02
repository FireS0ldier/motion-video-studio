/**
 * App promo templates: present a phone app from its real screenshots and
 * screen recordings in an iPhone, with iOS-style screen changes, taps,
 * scrolling and highlights.
 *
 *   export const promo = T.appPromo({
 *     name: 'Tidy', icon: 'brand/icon.png', tagline: 'Your week, **sorted.**',
 *     features: [
 *       { screen: 'screens/01-week.png', title: 'Your week **at a glance**', tap: [0.5, 0.42] },
 *       { screen: 'screens/02-add.png', title: 'Add tasks in **seconds**', change: 'sheet' },
 *     ],
 *     cta: { badges: ['app-store', 'google-play'], url: 'tidy.app' },
 *   })
 *
 * Works without a voiceover (music only; everything timed in seconds) and with
 * one (scenes start at the script sections intro, feature-1…, gallery, cta).
 */

import { defineScene, type Anchor, type CueContext, type Frame, type SceneDefinition } from '../core/scene.ts'
import type { TimelineDefinition, TimelineEntry } from '../core/timeline.ts'
import type { Timing } from '../core/timing.ts'
import type { Cue, Rect } from '../core/types.ts'
import { alpha } from '../gfx/color.ts'
import type { Graphics } from '../gfx/graphics.ts'
import { background, type BackgroundOptions } from '../kit/backgrounds.ts'
import { drift } from '../kit/camera.ts'
import { IPHONE_ASPECT, iphone, iphoneGeometry, type IPhoneFinish } from '../kit/iphone.ts'
import { responsive, space, type SpaceToken } from '../kit/layout.ts'
import { appIcon, changeFrame, changeLength, momentum, spotlight, storeBadge, touch, type ScreenChange, type ScreenPlacement } from '../kit/mobile.ts'
import { pill } from '../kit/ui.ts'
import { ease } from '../motion/easing.ts'
import { spring } from '../motion/spring.ts'
import { clamp01, lerp } from '../motion/tween.ts'
import { cueWhen, plain, when } from './common.ts'

/** A screen: an image or recording path (relative to assets/), or a media object. */
export type AppScreen = string | { image: string } | { video: string; rate?: number; from?: number; loop?: boolean }
type ScreenMedia = { image: string } | { video: string; rate?: number; from?: number; loop?: boolean }

const VIDEO_RE = /\.(mp4|mov|m4v|webm)$/i

export function toMedia(s: AppScreen): ScreenMedia {
  if (typeof s === 'string') return VIDEO_RE.test(s) ? { video: s } : { image: s }
  return s
}

const imagesOf = (screens: AppScreen[]) => screens.map(toMedia).flatMap((m) => ('image' in m ? [m.image] : []))

function mediaSize(g: Graphics, m: ScreenMedia): [number, number] | null {
  if ('image' in m) return g.assets.size(m.image) ?? null
  const v = g.assets.video(m.video)
  return v ? [v.width, v.height] : null
}

/**
 * Screen aspect for a set of screens: the first phone-shaped one's (tall
 * scrolling screenshots and landscape images are skipped), else the iPhone's.
 */
function screenAspect(g: Graphics, screens: ScreenMedia[]): number {
  for (const m of screens) {
    const sz = mediaSize(g, m)
    if (!sz || sz[0] <= 0 || sz[1] <= 0) continue
    const a = sz[0] / sz[1]
    if (a >= 0.4 && a <= 0.62) return a
  }
  return IPHONE_ASPECT
}

/** Draws a screen into rect r. `scroll` 0..1 moves a tall screenshot; `pin` keeps its top band (status/nav bar) in place. */
function drawScreen(g: Graphics, m: ScreenMedia, r: Rect, o: { start: number; scroll?: number; pin?: number }) {
  const cx = r.x + r.w / 2
  const cy = r.y + r.h / 2
  if ('image' in m) {
    g.image(m.image, { x: cx, y: cy, w: r.w, h: r.h, fit: 'cover', focus: [0.5, o.scroll ?? 0] })
    if ((o.scroll ?? 0) > 0.0005 && o.pin) {
      const ph = r.h * o.pin
      g.group({ clip: { rect: [r.x, r.y, r.w, ph] } }, () => g.image(m.image, { x: cx, y: cy, w: r.w, h: r.h, fit: 'cover', focus: [0.5, 0] }))
      g.rect({ x: cx, y: r.y + ph, w: r.w, h: 1, fill: 'rgba(0,0,0,0.08)' })
    }
  } else {
    g.video(m.video, { x: cx, y: cy, w: r.w, h: r.h, fit: 'cover', focus: [0.5, 0], start: { at: o.start }, rate: m.rate, from: m.from, loop: m.loop })
  }
}

// ---------------------------------------------------------------------------
// Tour: one phone, a sequence of screens with headlines

export interface AppStep {
  /** Script section id in voiceover mode (default feature-1, feature-2, …). */
  id?: string
  screen: AppScreen
  eyebrow?: string
  title: string
  subtitle?: string
  /** Seconds on this step without a voiceover (default 3.2). */
  hold?: number
  /** How this screen replaces the previous one (default 'push'; 'sheet' rises from below, 'dismiss' closes a sheet). */
  change?: ScreenChange
  /** Tap here (0..1 on the screen) just before the next step: "tap → next screen". */
  tap?: [number, number]
  /** Scroll a tall screenshot down to the end (true) or to 0..1. */
  scroll?: boolean | number
  /** Dim everything but a region (centre x, y and size w, h, all 0..1), optionally zoom in. */
  highlight?: { x: number; y: number; w: number; h: number; label?: string; zoom?: number }
  /** Explicit start (overrides hold / section). */
  at?: Anchor
}

export interface AppTourOptions {
  name?: string
  steps: AppStep[]
  /** Phone side in landscape (text goes on the other side). Default 'right'. */
  side?: 'left' | 'right'
  finish?: IPhoneFinish
  /** Hardware Dynamic Island (default true). */
  island?: boolean
  /** Draw a status bar over the screens (default false: screenshots have their own). */
  statusBar?: boolean
  /** Resting turn of the phone toward the text, degrees (default 14). */
  tilt?: number
  /** Phone entrance at the scene start (default true). */
  entrance?: boolean
  /** Top band of tall screenshots that stays put while scrolling (fraction of the screen height, default 0.065). */
  pin?: number
  background?: BackgroundOptions
  /** Sound effects for entrance, taps, screen changes and highlights (default true). */
  sfx?: boolean
  /** Whoosh on the phone entrance (default true; off when a transition into the scene already sounds). */
  entranceSfx?: boolean
}

const DEFAULT_HOLD = 3.2
const LEAD = 0.6
const MIN_GAP = 0.8
/** Seconds a step shows without a voiceover (never shorter than the minimum gap). */
const holdOf = (s: AppStep) => Math.max(MIN_GAP, s.hold ?? DEFAULT_HOLD)

export const stepId = (s: AppStep, i: number) => s.id ?? `feature-${i + 1}`

/**
 * Pure: start time of every step. Explicit `at` wins; with a voiceover each
 * step starts just before its script section; otherwise steps follow each
 * other by `hold`. Always increasing, at least 0.8 s apart.
 */
export function tourTimes(
  steps: AppStep[],
  o: { start: number; end: number; voice: boolean; at(a: Anchor): number; section(id: string): number | null; lead?: number },
): number[] {
  const lead = o.lead ?? LEAD
  const raw: Array<number | null> = steps.map((s, i) => {
    if (s.at !== undefined) return o.at(s.at)
    if (i === 0) return o.start
    if (o.voice) return o.section(stepId(s, i))
    return null
  })
  if (!o.voice) {
    // the lead (phone entrance) only precedes a first step that starts with the scene
    let t = raw[0]! + (steps[0]!.at === undefined ? lead : 0) + holdOf(steps[0]!)
    for (let i = 1; i < steps.length; i++) {
      if (raw[i] === null) raw[i] = t
      t = raw[i]! + holdOf(steps[i]!)
    }
  }
  // fill gaps (steps without a section) evenly between known neighbours
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== null) continue
    let j = i
    while (j < raw.length && raw[j] === null) j++
    const a = raw[i - 1] ?? o.start
    const b = j < raw.length ? raw[j]! : o.end
    const n = j - i + 1
    for (let k = i; k < j; k++) raw[k] = a + ((b - a) * (k - i + 1)) / n
  }
  const out: number[] = []
  for (let i = 0; i < raw.length; i++) out.push(Math.max(raw[i]!, i === 0 ? -Infinity : out[i - 1]! + MIN_GAP))
  return out
}

/** Pure: which step is showing at time t and for how long. */
export function stepAt(times: number[], t: number): { i: number; since: number } {
  let i = 0
  for (let k = 1; k < times.length; k++) if (t >= times[k]!) i = k
  return { i, since: t - (times[i] ?? 0) }
}

/** Duration of a tour without a voiceover. */
export const tourDuration = (steps: AppStep[]) => LEAD + steps.reduce((a, s) => a + holdOf(s), 0)

function sectionStart(timing: Timing, id: string): number | null {
  const s = timing.section(id)
  return s ? timing.cutAt(s.start, 0.15) : null
}

const frameTimes = (f: Frame, steps: AppStep[]) =>
  tourTimes(steps, { start: f.start, end: f.end, voice: f.timing.words.length > 0, at: (a) => f.at(a), section: (id) => sectionStart(f.timing, id) })

const cueTimes = (c: CueContext, steps: AppStep[]) =>
  tourTimes(steps, { start: c.start, end: c.end, voice: c.timing.words.length > 0, at: (a) => cueWhen(c, a, undefined, 0), section: (id) => sectionStart(c.timing, id) })

/** Tap moment on step i (just before the next step starts). */
const tapTime = (times: number[], i: number, end: number) => {
  const next = times[i + 1] ?? end - 0.25
  return Math.max(times[i]! + 0.5, next - 0.35)
}

/** Scroll window of step i: [start, end] in timeline seconds. */
function scrollWindow(times: number[], i: number, end: number, steps: AppStep[]): [number, number] {
  const s = times[i]! + 0.8
  let e = (times[i + 1] ?? end) - 0.6
  if (steps[i]!.tap) e = Math.min(e, tapTime(times, i, end) - 0.25)
  return [s, Math.max(s + 0.5, Math.min(e, s + 2.4))]
}

/** Highlight amount 0..1 of step i at time t (in, hold, out before the next step). */
function highlightP(times: number[], i: number, end: number, t: number) {
  const s = times[i]! + 0.8
  const next = times[i + 1] ?? end + 1
  return ease('standard')(clamp01((t - s) / 0.45)) * (1 - ease('accelerate')(clamp01((t - (next - 0.55)) / 0.35)))
}

function zoomP(times: number[], i: number, end: number, t: number) {
  const s = times[i]! + 1.0
  const next = times[i + 1] ?? end + 1
  return ease('camera')(clamp01((t - s) / 0.9)) * (1 - ease('quintInOut')(clamp01((t - (next - 0.75)) / 0.55)))
}

/** The phone tour: one iPhone in 3D, screens changing like iOS, a headline per step. */
export function appTour(o: AppTourOptions): SceneDefinition {
  if (!o.steps?.length) throw new Error('appTour: give at least one step')
  const media = o.steps.map((s) => toMedia(s.screen))
  return defineScene({
    name: o.name ?? 'app-tour',
    assets: imagesOf(o.steps.map((s) => s.screen)),
    render(f, g) {
      background(g, o.background ?? { kind: 'mesh' })
      const { s, portrait, area } = responsive(f.stage)
      const times = frameTimes(f, o.steps)
      const { i: cur, since } = stepAt(times, f.t)
      const side = o.side ?? 'right'
      const dir = side === 'right' ? 1 : -1

      // layout
      const bodyH = portrait ? f.stage.h * 0.6 : f.stage.h * 0.84
      const px = portrait ? f.stage.cx : area.x + area.w * (side === 'right' ? 0.73 : 0.27)
      const py = portrait ? area.y + area.h * 0.64 : f.stage.cy + f.stage.h * 0.02
      const aspect = screenAspect(g, media)
      const local = iphoneGeometry(0, 0, bodyH, aspect)
      const lw = local.body.w * 1.06
      const lh = bodyH

      // camera: gentle drift; lean toward a zoomed highlight
      g.camera(drift(f, { zoom: 0.03, float: 6 }))

      // phone pose: entrance spring (rotation lags position), breathing at rest
      const t0 = f.start - 0.1
      const e = o.entrance === false ? 1 : spring(f.t - t0, { stiffness: 90, damping: 17 })
      const r = o.entrance === false ? 1 : spring(f.t - t0 - 0.04, { stiffness: 70, damping: 15 })
      const tilt = portrait ? 0 : (o.tilt ?? 14)
      const hl = o.steps[cur]!.highlight
      const zp = hl?.zoom && hl.zoom > 1 ? zoomP(times, cur, f.end, f.t) : 0
      const zoom = hl?.zoom ? lerp(1, Math.min(2.2, hl.zoom), zp) : 1
      let rotY = -tilt * dir * (1 - zp) + (1 - r) * 42 * dir + f.wiggle(0.11, 1.4, 1) * (1 - zp)
      let rotX = lerp(14, 4, r) * (1 - zp) + f.wiggle(0.09, 0.8, 2) * (1 - zp)
      const rotZ = lerp(-6 * dir, 0, r)
      let x = px
      let y = py + (1 - e) * f.stage.h * 0.14 + f.wiggle(0.13, 7 * s, 3)
      if (zp > 0 && hl) {
        // move the highlighted region to where the phone's centre was
        const g0 = iphoneGeometry(0, 0, bodyH, aspect)
        const dx = g0.screen.x + hl.x * g0.screen.w
        const dy = g0.screen.y + hl.y * g0.screen.h
        x -= dx * zoom * zp
        y -= dy * zoom * zp
        if (!portrait) {
          // keep the zoomed phone out of the headline column
          const half = (local.body.w * zoom) / 2 + space(f, 'lg')
          x = side === 'right' ? Math.max(x, area.x + area.w * 0.44 + half) : Math.min(x, area.x + area.w * 0.56 - half)
        }
        rotY *= 1 - zp
        rotX *= 1 - zp
      }
      const wake = o.entrance === false ? 0 : 1 - clamp01((f.t - t0 - 0.45) / 0.5)

      g.layer(
        { w: lw, h: lh, x, y, z: (1 - e) * 900, rotateX: rotX, rotateY: rotY, rotateZ: rotZ, scale: zoom, opacity: clamp01(3 * e), pad: 140, light: 0.5, res: zp > 0 && hl?.zoom ? Math.min(2, Math.max(1, Math.round(hl.zoom * 4) / 4)) : undefined },
        (lg) => {
          iphone(lg, { x: lw / 2, y: lh / 2, h: lh, aspect, finish: o.finish, island: o.island, statusBar: o.statusBar, glareShift: rotY / 45, screenOff: wake, shadow: 'lg' }, (screen) => {
            const drawStep = (k: number, tf: ScreenPlacement) => {
              const st = o.steps[k]!
              const m = media[k]!
              const sz = mediaSize(lg, m)
              // scroll
              let scroll = 0
              let scrolling = 0
              if (st.scroll && 'image' in m && sz && sz[0] / sz[1] < aspect * 0.9) {
                const [a, b] = scrollWindow(times, k, f.end, o.steps)
                const u = clamp01((f.t - a) / (b - a))
                scroll = (typeof st.scroll === 'number' ? clamp01(st.scroll) : 1) * momentum(u)
                scrolling = clamp01((f.t - a) / 0.1) * (1 - clamp01((f.t - b - 0.4) / 0.5))
              }
              const cx = screen.x + screen.w / 2
              const cy = screen.y + screen.h / 2
              lg.group({ x: tf.x * screen.w, y: tf.y * screen.h, scale: tf.scale, origin: [cx, cy], opacity: tf.opacity }, () => {
                const clip = tf.radius ? { rect: [screen.x, screen.y, screen.w, screen.h] as [number, number, number, number], radius: tf.radius * screen.w } : undefined
                lg.group({ clip }, () => {
                  drawScreen(lg, m, screen, { start: times[k]!, scroll, pin: o.pin ?? 0.065 })
                  // scroll indicator
                  if (scrolling > 0.01 && sz) {
                    const visible = (screen.h / ((screen.w * sz[1]) / sz[0]))
                    const ih = Math.max(screen.h * 0.06, screen.h * visible * 0.9)
                    const iy = screen.y + screen.h * 0.06 + (screen.h * 0.86 - ih) * scroll + ih / 2
                    lg.rect({ x: screen.x + screen.w - screen.w * 0.018, y: iy, w: screen.w * 0.0085, h: ih, radius: 'pill', fill: alpha('#000000', 0.38 * scrolling), stroke: alpha('#ffffff', 0.45 * scrolling), lineWidth: Math.max(1, screen.w * 0.0015) })  // dark with a light rim: visible on light and dark screens
                  }
                  // highlight
                  if (st.highlight) {
                    const hp = highlightP(times, k, f.end, f.t)
                    spotlight(lg, { screen, region: st.highlight, p: hp, dim: 0.55 })
                    if (st.highlight.label && hp > 0.01) {
                      const lp = ease('backOutSoft')(clamp01((f.t - times[k]! - 1.1) / 0.4)) * hp
                      const ly = screen.y + (st.highlight.y + st.highlight.h / 2) * screen.h + screen.w * 0.08
                      const below = ly < screen.y + screen.h * 0.9
                      lg.group({ opacity: lp, y: (1 - lp) * 8 }, () =>
                        pill(lg, { x: screen.x + st.highlight!.x * screen.w, y: below ? ly : screen.y + (st.highlight!.y - st.highlight!.h / 2) * screen.h - screen.w * 0.08, label: st.highlight!.label!, size: screen.w * 0.05, filled: true }),
                      )
                    }
                  }
                  // touch
                  if (st.tap) {
                    const T = tapTime(times, k, f.end)
                    touch(lg, { x: screen.x + st.tap[0] * screen.w, y: screen.y + st.tap[1] * screen.h, t: f.t - T, size: screen.w * 0.12 })
                  }
                })
                if (tf.dim) lg.rect({ x: cx, y: cy, w: screen.w + 2, h: screen.h + 2, radius: tf.radius ? tf.radius * screen.w : 0, fill: alpha('#000000', tf.dim) })
              })
            }
            const kind: ScreenChange = cur === 0 ? 'none' : (o.steps[cur]!.change ?? 'push')
            if (cur === 0 || since >= changeLength(kind)) {
              drawStep(cur, { x: 0, y: 0, scale: 1, dim: 0, radius: 0, opacity: 1 })
              return
            }
            const cf = changeFrame(kind, since)
            if (cf.backdrop) lg.rect({ x: screen.x + screen.w / 2, y: screen.y + screen.h / 2, w: screen.w + 2, h: screen.h + 2, fill: '#000000' })
            const [bottom, top] = cf.inOnTop ? ([[cur - 1, cf.out], [cur, cf.in]] as const) : ([[cur, cf.in], [cur - 1, cf.out]] as const)
            drawStep(bottom[0], bottom[1])
            if (cf.edge > 0.001) {
              // soft shadow left of the screen on top
              const lx = screen.x + top[1].x * screen.w
              const w = screen.w * 0.06
              lg.rect({
                x: lx - w / 2,
                y: screen.y + screen.h / 2,
                w,
                h: screen.h,
                fill: { type: 'linear', from: [lx - w, 0], to: [lx, 0], stops: [[0, alpha('#000000', 0)], [1, alpha('#000000', 0.2 * Math.min(1, cf.edge * 3))]] },
              })
            }
            drawStep(top[0], top[1])
          })
        },
      )

      // headline per step
      const titleSize = g.brand.type.h2!.size * s * (portrait ? 0.92 : 1)
      const tw = portrait ? area.w * 0.92 : area.w * 0.44
      const tx = portrait ? f.stage.cx : side === 'right' ? area.x : area.x + area.w * 0.56
      const align = portrait ? 'center' : 'left'
      const subSize = 30 * s
      const sp = (t: SpaceToken) => space(f, t)
      // spacing from the brand's doubling scale: eyebrow →md→ title →md→ subtitle, dots →xl→ below
      const eyebrowH = g.measure('A', { style: 'eyebrow', size: 22 * s }).h
      const blockH = (st: AppStep) =>
        (st.eyebrow ? eyebrowH + sp('md') : 0) +
        g.measure(st.title, { style: 'h2', size: titleSize, maxWidth: tw }).h +
        (st.subtitle ? sp('md') + g.measure(st.subtitle, { style: 'body', size: subSize, maxWidth: tw }).h : 0)
      const tallest = Math.max(...o.steps.map(blockH))
      const textY = portrait ? area.y + area.h * 0.13 : f.stage.cy
      // in 9:16 the zoomed phone covers the headline band: fade it out meanwhile
      const textFade = portrait ? 1 - zp : 1
      o.steps.forEach((st, k) => {
        const tIn = times[k]! + (k === 0 ? 0.45 : 0.2)
        const tOut = k < o.steps.length - 1 ? times[k + 1]! - 0.32 : Infinity
        if (f.t < tIn - 0.05 || f.t > tOut + 0.6) return
        const exit = tOut === Infinity ? false : { at: { at: tOut }, duration: 0.25 }
        const m = g.measure(st.title, { style: 'h2', size: titleSize, maxWidth: tw })
        const sm = st.subtitle ? g.measure(st.subtitle, { style: 'body', size: subSize, maxWidth: tw }) : null
        const total = blockH(st)
        g.group({ opacity: textFade }, () => {
          let y = textY - total / 2
          if (st.eyebrow) {
            g.text(st.eyebrow, { x: tx, y: y + eyebrowH / 2, style: 'eyebrow', size: 22 * s, color: 'accent', align, anim: { preset: 'fade', at: { at: tIn - 0.08 }, exit } })
            y += eyebrowH + sp('md')
          }
          g.text(st.title, { x: tx, y: y + m.h / 2, style: 'h2', size: titleSize, align, maxWidth: tw, anim: { at: { at: tIn }, exit } })
          y += m.h
          if (st.subtitle && sm) g.text(st.subtitle, { x: tx, y: y + sp('md') + sm.h / 2, style: 'body', size: subSize, color: 'muted', align, maxWidth: tw, anim: { preset: 'fade', at: { at: tIn + 0.15 }, exit } })
        })
      })

      // page dots
      if (o.steps.length > 1) {
        const n = o.steps.length
        // dots sm (8) wide and tall, the current one lg (32) wide, sm apart; xl below the tallest headline
        const dot = sp('sm')
        const gap = sp('sm')
        const dotsY = textY + tallest / 2 + sp('xl')
        const appear = clamp01((f.t - (f.start + 0.6)) / 0.4) * textFade
        const rowW = (n - 1) * dot + sp('lg') + (n - 1) * gap // two dots in change share one active width
        let xx = portrait ? f.stage.cx - rowW / 2 : tx
        for (let k = 0; k < n; k++) {
          const on = k === cur ? ease('smooth')(clamp01(since / 0.35)) : k === cur - 1 ? 1 - ease('smooth')(clamp01(since / 0.35)) : 0
          const w = lerp(dot, sp('lg'), on)
          g.rect({ x: xx + w / 2, y: dotsY, w, h: dot, radius: 'pill', fill: on > 0.5 ? 'primary' : alpha(g.color('text'), 0.25), opacity: appear })
          xx += w + gap
        }
      }
    },
    cues(c) {
      if (o.sfx === false) return []
      const times = cueTimes(c, o.steps)
      const out: Cue[] = []
      if (o.entrance !== false && o.entranceSfx !== false) out.push(c.cue('whoosh', { at: c.start + 0.2 }, { gain: -12, align: 'peak' }))
      o.steps.forEach((st, k) => {
        if (st.tap) out.push(c.cue('tap', { at: tapTime(times, k, c.end) }, { gain: -8 }))
        if (k > 0) {
          const kind = st.change ?? 'push'
          if ((kind === 'push' || kind === 'pop') && !o.steps[k - 1]!.tap) out.push(c.cue('swipe', { at: times[k]! }, { gain: -15, rate: kind === 'pop' ? 0.9 : 1.1 }))
          if (kind === 'sheet') out.push(c.cue('whoosh-fast', { at: times[k]! + 0.15 }, { gain: -16, align: 'peak' }))
          if (kind === 'dismiss' && !o.steps[k - 1]!.tap) out.push(c.cue('whoosh-fast', { at: times[k]! + 0.1 }, { gain: -18, align: 'peak', rate: 1.2 }))
        }
        if (st.highlight) out.push(c.cue('pop', { at: times[k]! + 0.85 }, { gain: -11 }))
      })
      return out
    },
  })
}

// ---------------------------------------------------------------------------
// Intro, gallery, call to action

export interface AppIntroOptions {
  name?: string
  /** App name (h1). */
  app: string
  /** App icon image (1024×1024, square corners). Without it a brand tile with the first letter. */
  icon?: string
  tagline?: string
  /** When the icon lands (default: when the app name is spoken, else 0.15 s). */
  at?: Anchor
  background?: BackgroundOptions
}

/** The app icon springs in with a glow, then the name and tagline. */
export function appIntro(o: AppIntroOptions): SceneDefinition {
  return defineScene({
    name: o.name ?? 'app-intro',
    assets: o.icon ? [o.icon] : [],
    render(f, g) {
      background(g, o.background ?? { kind: 'spotlight' })
      g.camera(drift(f, { zoom: 0.05 }))
      const { s, portrait } = responsive(f.stage)
      const t0 = when(f, o.at, o.app, 0.15)
      const e = spring(f.t - t0, { stiffness: 150, damping: 14 })
      const size = (portrait ? 300 : 240) * s
      // icon →lg→ name →md→ tagline, centred as one block
      const nameSize = g.brand.type.h1!.size * s
      const tagSize = g.brand.type.h3!.size * s
      const tagW = f.stage.title.w * 0.8
      const nameH = g.measure(o.app, { style: 'h1', size: nameSize }).h
      const tagH = o.tagline ? g.measure(o.tagline, { style: 'h3', size: tagSize, maxWidth: tagW }).h : 0
      const total = size + space(f, 'lg') + nameH + (o.tagline ? space(f, 'md') + tagH : 0)
      const iy = f.stage.cy - total / 2 + size / 2
      g.glow({ x: f.stage.cx, y: iy, r: size * 1.6, color: g.color('primary'), intensity: 0.55 * clamp01(e) })
      g.layer({ w: size * 1.6, h: size * 1.6, x: f.stage.cx, y: iy + (1 - Math.min(1, e)) * space(f, 'xl'), z: (1 - Math.min(1, e)) * 300, rotateX: (1 - e) * 30, scale: lerp(0.6, 1, e), opacity: clamp01(e * 2), pad: 60, light: 0.4 }, (lg) =>
        appIcon(lg, { x: size * 0.8, y: size * 0.8, size, src: o.icon, name: o.app }),
      )
      const nameY = iy + size / 2 + space(f, 'lg') + nameH / 2
      g.text(o.app, { x: f.stage.cx, y: nameY, style: 'h1', size: nameSize, anim: { preset: 'mask', at: { at: t0 + 0.35 } } })
      if (o.tagline) g.text(o.tagline, { x: f.stage.cx, y: nameY + nameH / 2 + space(f, 'md') + tagH / 2, style: 'h3', size: tagSize, color: 'muted', maxWidth: tagW, anim: { preset: 'rise', at: { at: t0 + 0.65 } } })
    },
    cues(c) {
      const t0 = cueWhen(c, o.at, o.app, 0.15)
      return [
        c.cue('reverse', { at: t0 + 0.1 }, { gain: -12, align: 'peak' }),
        c.cue('pop', { at: t0 + 0.12 }, { gain: -8 }),
        ...(o.tagline ? [c.cue('shimmer', { at: t0 + 0.65 }, { gain: -16 })] : []),
      ]
    },
  })
}

export interface AppGalleryOptions {
  name?: string
  screens: AppScreen[]
  eyebrow?: string
  title?: string
  finish?: IPhoneFinish
  island?: boolean
  background?: BackgroundOptions
}

/** A fan of phones (up to 5, 3 in portrait) showing several screens at once. */
export function appGallery(o: AppGalleryOptions): SceneDefinition {
  const media = o.screens.map(toMedia)
  return defineScene({
    name: o.name ?? 'app-gallery',
    assets: imagesOf(o.screens),
    render(f, g) {
      background(g, o.background ?? { kind: 'aurora' })
      const { s, portrait, area } = responsive(f.stage)
      g.camera({ ...drift(f, { zoom: 0.04, float: 5 }), x: f.stage.cx + lerp(30, -30, ease('smooth')(f.p)) * s + f.wiggle(0.15, 5, 1) })
      const n = Math.min(portrait ? 3 : 5, media.length)
      if (n === 0) return
      const shown = media.slice(0, n)
      const aspect = screenAspect(g, shown)
      const hasTitle = !!o.title
      const bodyH = portrait ? f.stage.h * 0.5 : f.stage.h * (hasTitle ? 0.68 : 0.8)
      const geo = iphoneGeometry(0, 0, bodyH, aspect)
      const cy = portrait ? area.y + area.h * 0.6 : f.stage.cy + (hasTitle ? f.stage.h * 0.1 : 0)
      const c = (n - 1) / 2
      const order = shown.map((_, i) => i).sort((a, b) => Math.abs(b - c) - Math.abs(a - c))
      for (const i of order) {
        const k = i - c
        const delay = 0.1 + Math.abs(k) * 0.09
        const e = spring(f.t - f.start - delay, { stiffness: 110, damping: 18 })
        const lw = geo.body.w * 1.06
        g.layer(
          {
            w: lw,
            h: bodyH,
            x: f.stage.cx + k * geo.body.w * (portrait ? 0.62 : 0.7),
            y: cy + Math.abs(k) * space(f, 'lg') + (1 - e) * f.stage.h * 0.3,
            z: 180 * Math.abs(k),
            rotateY: -13 * k,
            rotateZ: 1.6 * k,
            opacity: clamp01(e * 2),
            pad: 110,
            light: 0.5,
            // recordings change every frame: never cache them
            cache: 'image' in shown[i]! ? `app-gallery:${(shown[i] as { image: string }).image}:${o.finish ?? 'black'}:${o.island !== false}:${Math.round(bodyH)}` : false,
          },
          (lg) =>
            iphone(lg, { x: lw / 2, y: bodyH / 2, h: bodyH, aspect, finish: o.finish, island: o.island, glareShift: (-13 * k) / 45, shadow: 'lg' }, (screen) =>
              drawScreen(lg, shown[i]!, screen, { start: f.start }),
            ),
        )
      }
      if (o.title) {
        // eyebrow →md→ title, from lg below the top of the title-safe area
        let ty = portrait ? area.y + area.h * 0.08 : area.y + space(f, 'lg')
        if (o.eyebrow) {
          const eh = g.measure(o.eyebrow, { style: 'eyebrow', size: 22 * s }).h
          g.text(o.eyebrow, { x: f.stage.cx, y: ty + eh / 2, style: 'eyebrow', size: 22 * s, color: 'accent', anim: { preset: 'fade', at: 0.2 } })
          ty += eh + space(f, 'md')
        }
        const th = g.measure(o.title, { style: 'h2', size: g.brand.type.h2!.size * s, maxWidth: area.w * 0.9 }).h
        g.text(o.title, { x: f.stage.cx, y: ty + th / 2, style: 'h2', size: g.brand.type.h2!.size * s, maxWidth: area.w * 0.9, anim: { at: 0.3 } })
      }
    },
    cues: (c) => [c.cue('whoosh', { at: c.start + 0.25 }, { gain: -12, align: 'peak' })],
  })
}

export type AppBadge = 'app-store' | 'google-play' | { store: 'app-store' | 'google-play'; src: string }

export interface AppCtaOptions {
  name?: string
  app: string
  icon?: string
  title?: string
  subtitle?: string
  badges?: AppBadge[]
  url?: string
  language?: 'en' | 'de'
  background?: BackgroundOptions
}

/** Closing card: icon, name, a line, store buttons and the URL. */
export function appCta(o: AppCtaOptions): SceneDefinition {
  const badges = o.badges ?? []
  return defineScene({
    name: o.name ?? 'app-cta',
    assets: [...(o.icon ? [o.icon] : []), ...badges.flatMap((b) => (typeof b === 'string' ? [] : [b.src]))],
    render(f, g) {
      background(g, o.background ?? { kind: 'spotlight' })
      g.camera(drift(f, { zoom: 0.03 }))
      const { s } = responsive(f.stage)
      const e = spring(f.lt - 0.15, { stiffness: 170, damping: 13 })
      const size = 170 * s
      const sp = (t: SpaceToken) => space(f, t)
      // icon →lg→ title →md→ subtitle →xl→ badges →lg→ URL, centred as one block
      const title = o.title ?? o.app
      const titleSize = g.brand.type.h1!.size * s * 0.9
      const subSize = g.brand.type.h3!.size * s
      const titleH = g.measure(title, { style: 'h1', size: titleSize, maxWidth: f.stage.title.w * 0.9 }).h
      const subH = o.subtitle ? g.measure(o.subtitle, { style: 'h3', size: subSize, maxWidth: f.stage.title.w * 0.8 }).h : 0
      const badgeH = 64 * s
      const urlH = o.url ? 28 * s * 1.9 : 0
      const total =
        size + sp('lg') + titleH + (o.subtitle ? sp('md') + subH : 0) + (badges.length ? sp('xl') + badgeH : 0) + (o.url ? (badges.length ? sp('lg') : sp('xl')) + urlH : 0)
      let y = f.stage.cy - total / 2 + size / 2
      g.glow({ x: f.stage.cx, y, r: size * 1.4, color: g.color('primary'), intensity: 0.4 * clamp01(e) })
      g.group({ x: f.stage.cx, y, scale: lerp(0.5, 1, e), opacity: clamp01(e * 2) }, () => appIcon(g, { x: 0, y: 0, size, src: o.icon, name: o.app }))
      y += size / 2 + sp('lg')
      g.text(title, { x: f.stage.cx, y: y + titleH / 2, style: 'h1', size: titleSize, maxWidth: f.stage.title.w * 0.9, anim: { preset: 'mask', at: 0.35 } })
      y += titleH
      if (o.subtitle) {
        y += sp('md')
        g.text(o.subtitle, { x: f.stage.cx, y: y + subH / 2, style: 'h3', size: subSize, color: 'muted', maxWidth: f.stage.title.w * 0.8, anim: { preset: 'rise', at: 0.5 } })
        y += subH
      }
      if (badges.length) {
        y += sp('xl')
        const h = badgeH
        const widths = badges.map((b) => (typeof b === 'string' ? h * 3.1 : (() => { const sz = g.assets.size(b.src); return sz ? (h * sz[0]) / sz[1] : h * 3 })()))
        const gap = sp('md')
        let x = f.stage.cx - (widths.reduce((a, w) => a + w, 0) + gap * (badges.length - 1)) / 2
        badges.forEach((b, i) => {
          const p = ease('expoOut')(clamp01((f.lt - 0.8 - i * 0.12) / 0.5))
          const w = widths[i]!
          g.group({ y: (1 - p) * sp('md'), opacity: p }, () =>
            storeBadge(g, { x: x + w / 2, y: y + h / 2, h, store: typeof b === 'string' ? b : b.store, src: typeof b === 'string' ? undefined : b.src, language: o.language }),
          )
          x += w + gap
        })
        y += h
      }
      if (o.url) {
        y += badges.length ? sp('lg') : sp('xl')
        const p = ease('expoOut')(clamp01((f.lt - 1.2) / 0.5))
        g.group({ opacity: p, y: (1 - p) * sp('md') }, () => pill(g, { x: f.stage.cx, y: y + urlH / 2, label: o.url!, icon: 'arrow-up-right', size: 28 * s }))
      }
    },
    cues: (c) => [c.cue('pop', 0.15, { gain: -8 }), ...(badges.length ? [c.cue('shimmer', 0.8, { gain: -15 })] : [])],
  })
}

// ---------------------------------------------------------------------------
// One config → intro, tour, gallery, CTA and the timeline

export interface AppPromoConfig {
  /** App name. */
  name: string
  icon?: string
  tagline?: string
  features: AppStep[]
  /** Fan of phones after the tour: on by default when at least 3 features show images; `true` or an options object always shows it. */
  gallery?: boolean | AppScreen[] | { title?: string; eyebrow?: string; screens?: AppScreen[] }
  cta?: { title?: string; subtitle?: string; badges?: AppBadge[]; url?: string }
  language?: 'en' | 'de'
  side?: 'left' | 'right'
  finish?: IPhoneFinish
  island?: boolean
  statusBar?: boolean
  tilt?: number
  /** Scene lengths without a voiceover (s): intro 2.6, gallery 3, cta 3.6. */
  durations?: { intro?: number; gallery?: number; cta?: number }
  background?: BackgroundOptions
}

export interface PromoPlan {
  intro: [number, number]
  tour: [number, number]
  gallery: [number, number] | null
  cta: [number, number]
  duration: number
}

function galleryScreens(c: AppPromoConfig): AppScreen[] | null {
  const g = c.gallery
  if (g === false) return null
  if (Array.isArray(g)) return g.length ? g : null
  if (g && typeof g === 'object' && g.screens?.length) return g.screens
  const images = c.features.map((f) => f.screen).filter((s) => 'image' in toMedia(s))
  // asked for (true or an options object): always shown; default: with at least 3 images
  if (g === true || (g && typeof g === 'object')) return images.length ? images : c.features.map((f) => f.screen)
  return images.length >= 3 ? images : null
}

/** Pure: scene spans of a promo without a voiceover. */
export function planPromo(c: AppPromoConfig): PromoPlan {
  const d = { intro: c.durations?.intro ?? 2.6, gallery: c.durations?.gallery ?? 3, cta: c.durations?.cta ?? 3.6 }
  const intro: [number, number] = [0, d.intro]
  const tour: [number, number] = [intro[1], intro[1] + tourDuration(c.features)]
  const gallery: [number, number] | null = galleryScreens(c) ? [tour[1], tour[1] + d.gallery] : null
  const ctaStart = gallery ? gallery[1] : tour[1]
  const cta: [number, number] = [ctaStart, ctaStart + d.cta]
  return { intro, tour, gallery, cta, duration: cta[1] }
}

/** The four scenes of a promo; any of them can be replaced by your own. */
export interface PromoScenes {
  intro: SceneDefinition
  tour: SceneDefinition
  gallery: SceneDefinition | null
  cta: SceneDefinition
}

/**
 * Builds a complete app promo from one config: scenes (intro, tour, gallery,
 * cta), the timeline, and `timelineWith(scenes)`, the same timeline with
 * some scenes replaced (e.g. `promo.timelineWith({ ...promo, intro: myIntro })`).
 */
export function appPromo(c: AppPromoConfig) {
  if (!c.features?.length) throw new Error('appPromo: give at least one feature')
  const de = c.language === 'de'
  const intro = appIntro({ app: c.name, icon: c.icon, tagline: c.tagline, background: c.background })
  const tour = appTour({ steps: c.features, side: c.side, finish: c.finish, island: c.island, statusBar: c.statusBar, tilt: c.tilt, background: c.background, entranceSfx: false })
  const gs = galleryScreens(c)
  const gopt = typeof c.gallery === 'object' && !Array.isArray(c.gallery) ? c.gallery : {}
  const gallery = gs ? appGallery({ screens: gs, title: gopt.title, eyebrow: gopt.eyebrow, finish: c.finish, island: c.island }) : null
  const cta = appCta({
    app: c.name,
    icon: c.icon,
    title: c.cta?.title ?? (de ? `${c.name} – jetzt laden` : `Get ${c.name}`),
    subtitle: c.cta?.subtitle,
    badges: c.cta?.badges,
    url: c.cta?.url,
    language: c.language,
  })
  const planned = planPromo(c)
  const own: PromoScenes = { intro, tour, gallery, cta }
  const timelineWith = (scenes: Partial<PromoScenes> = {}): TimelineDefinition => (h) => {
    const { intro, tour, gallery, cta } = { ...own, ...scenes }
    // a gallery scene of your own also gets a slot when the config has none
    const plan = gallery && !planned.gallery ? planPromo({ ...c, gallery: true }) : planned
    const voice = h.voiceEnd > 0
    if (!voice) {
      const e: TimelineEntry[] = [
        { scene: intro, start: h.at(plan.intro[0]) },
        { scene: tour, start: h.at(plan.tour[0]), transition: 'zoom' },
      ]
      if (gallery && plan.gallery) e.push({ scene: gallery, start: h.at(plan.gallery[0]), transition: { type: 'push', direction: 'left' } })
      e.push({ scene: cta, start: h.at(plan.cta[0]), end: h.at(plan.duration), transition: 'fade' })
      return e
    }
    const e: TimelineEntry[] = [
      { scene: intro, start: 0 },
      { scene: tour, start: h.section(stepId(c.features[0]!, 0)), transition: 'zoom' },
    ]
    if (gallery) e.push({ scene: gallery, start: h.section('gallery'), transition: { type: 'push', direction: 'left' } })
    const ctaStart = h.section('cta')
    e.push({ scene: cta, start: ctaStart, end: Math.max(h.end(1.5), ctaStart + 3), transition: 'fade' })
    return e
  }
  return { intro, tour, gallery, cta, plan: planned, timeline: timelineWith(), timelineWith }
}

/** Plain text of a feature's title (for scripts and captions). */
export const featureText = (s: AppStep) => plain(s.title)
