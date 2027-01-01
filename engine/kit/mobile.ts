/**
 * Building blocks for phone app videos: touch indicators, iOS-style screen
 * changes, scrolling, spotlights, app icons and store buttons. All are pure
 * functions of time; coordinates on a screen are normalized 0..1.
 */

import type { Rect } from '../core/types.ts'
import { alpha } from '../gfx/color.ts'
import type { Graphics } from '../gfx/graphics.ts'
import { ease } from '../motion/easing.ts'
import { spring } from '../motion/spring.ts'
import { clamp01, lerp } from '../motion/tween.ts'

/** How one screen replaces another inside the phone. */
export type ScreenChange = 'push' | 'pop' | 'sheet' | 'dismiss' | 'fade' | 'none'

/** Duration of each screen change (s). */
export const CHANGE_DURATION: Readonly<Record<ScreenChange, number>> = Object.freeze({ push: 0.5, pop: 0.45, sheet: 0.6, dismiss: 0.42, fade: 0.35, none: 0 })

const iosNav = ease([0.32, 0.72, 0, 1])

/** Placement of one screen during a change, in screen units (x, y: fraction of the width / height). */
export interface ScreenPlacement {
  x: number
  y: number
  scale: number
  /** Black overlay 0..1. */
  dim: number
  /** Corner radius as a fraction of the screen width. */
  radius: number
  opacity: number
}

/** Placement of the outgoing and incoming screen during a change. */
export interface ChangeFrame {
  out: ScreenPlacement
  in: ScreenPlacement
  /** Draw the incoming screen above the outgoing one (false for pop). */
  inOnTop: boolean
  /** Shadow on the left edge of the screen on top (push/pop), 0..1. */
  edge: number
  /** Paint black behind both screens (sheet: the screen behind scales back). */
  backdrop: boolean
}

const still = (): ScreenPlacement => ({ x: 0, y: 0, scale: 1, dim: 0, radius: 0, opacity: 1 })

/**
 * Pure: where both screens are `t` seconds into a change. Push follows iOS
 * navigation (incoming slides in from the right, outgoing moves 30 % left and
 * dims), pop is the reverse, sheet rises on a spring while the screen behind
 * scales back, dismiss slides the sheet down again, fade cross-fades with a
 * slight settle.
 */
export function changeFrame(kind: ScreenChange, t: number): ChangeFrame {
  const d = CHANGE_DURATION[kind]
  const base = (): ChangeFrame => ({ out: still(), in: still(), inOnTop: true, edge: 0, backdrop: false })
  if (kind === 'none' || t >= changeLength(kind)) return base()
  const f = base()
  const p = clamp01(t / d)
  switch (kind) {
    case 'push': {
      const e = iosNav(p)
      f.out = { ...still(), x: -0.3 * e, dim: 0.14 * e }
      f.in = { ...still(), x: 1 - e }
      f.edge = 1 - e
      break
    }
    case 'pop': {
      const e = iosNav(p)
      f.out = { ...still(), x: e }
      f.in = { ...still(), x: -0.3 * (1 - e), dim: 0.14 * (1 - e) }
      f.inOnTop = false
      f.edge = 1 - e
      break
    }
    case 'sheet': {
      // presented like a modal: rises with rounded top corners, lands full screen
      const e = clamp01(spring(Math.max(0, t), { stiffness: 230, damping: 30 }))
      f.out = { ...still(), y: 0.012 * e, scale: 1 - 0.085 * e, dim: 0.3 * e, radius: 0.03 * e }
      f.in = { ...still(), y: (1 - e) * 1.02, radius: 0.095 * (1 - e) }
      f.backdrop = true
      break
    }
    case 'dismiss': {
      // the screen on top (a sheet) slides down, the one behind comes forward
      const e = iosNav(p)
      f.out = { ...still(), y: e * 1.02, radius: 0.095 * e }
      f.in = { ...still(), y: 0.012 * (1 - e), scale: 1 - 0.085 * (1 - e), dim: 0.3 * (1 - e), radius: 0.03 * (1 - e) }
      f.inOnTop = false
      f.backdrop = true
      break
    }
    case 'fade': {
      const e = ease('smooth')(p)
      f.in = { ...still(), scale: 1.015 - 0.015 * e, opacity: e }
      break
    }
  }
  return f
}

/** How long a change is visible (the sheet spring needs a moment to settle). */
export const changeLength = (kind: ScreenChange) => CHANGE_DURATION[kind] + (kind === 'sheet' ? 0.5 : 0)

/** Pure: scroll momentum curve 0..1 (quick start, long soft landing, like a flick). */
export function momentum(u: number): number {
  const x = clamp01(u)
  const v = x < 0.1 ? 5 * x * x : x - 0.05
  return clamp01((1 - Math.exp(-4 * v)) / (1 - Math.exp(-3.8)))
}

/**
 * Finger touch at (x, y): a soft dot that appears just before the tap, presses,
 * and leaves a ripple. `t` is seconds relative to the moment of the tap
 * (negative before it). `size` is the dot diameter (about a fingertip: 11 % of
 * the screen width).
 */
export function touch(g: Graphics, o: { x: number; y: number; t: number; size: number; theme?: 'light' | 'dark' }) {
  const { t } = o
  if (t < -0.2 || t > 0.75) return
  const r = o.size / 2
  const ink = (o.theme ?? 'light') === 'light' ? '#000000' : '#ffffff'
  // ripple
  if (t > 0.02 && t < 0.6) {
    const p = ease('expoOut')(clamp01((t - 0.02) / 0.5))
    g.circle({ x: o.x, y: o.y, r: r * lerp(1, 2.6, p), stroke: alpha('#ffffff', 0.7 * (1 - p)), lineWidth: Math.max(0.5, 3 * (1 - p)) })
  }
  // dot
  const appear = ease('expoOut')(clamp01((t + 0.18) / 0.18))
  const press = t < 0 ? 1 : t < 0.12 ? lerp(1, 0.85, t / 0.12) : lerp(0.85, 1, clamp01((t - 0.12) / 0.18))
  const fade = 1 - clamp01((t - 0.3) / 0.15)
  const scale = lerp(1.3, 1, appear) * press
  const op = appear * fade
  if (op <= 0.001) return
  g.circle({ x: o.x, y: o.y, r: r * scale, fill: alpha('#ffffff', 0.38 * op), stroke: alpha('#ffffff', 0.7 * op), lineWidth: Math.max(1, r * 0.06), shadow: { x: 0, y: r * 0.08, blur: r * 0.5, color: alpha(ink, 0.25 * op) } })
}

/**
 * Darkens a screen outside a region (normalized x, y, w, h: centre and size)
 * and rings the region. `p` 0..1 fades it in.
 */
export function spotlight(g: Graphics, o: { screen: Rect; region: { x: number; y: number; w: number; h: number }; p: number; color?: string; dim?: number }) {
  if (o.p <= 0.001) return
  const { screen: sr, region } = o
  const w = region.w * sr.w
  const h = region.h * sr.h
  const cx = sr.x + region.x * sr.w
  const cy = sr.y + region.y * sr.h
  const x0 = cx - w / 2
  const y0 = cy - h / 2
  const dim = alpha('#000000', (o.dim ?? 0.5) * o.p)
  // four rects around the region
  g.rect({ x: sr.x, y: sr.y, w: sr.w, h: Math.max(0, y0 - sr.y), fill: dim, anchor: 'top-left' })
  g.rect({ x: sr.x, y: y0 + h, w: sr.w, h: Math.max(0, sr.y + sr.h - y0 - h), fill: dim, anchor: 'top-left' })
  g.rect({ x: sr.x, y: y0, w: Math.max(0, x0 - sr.x), h, fill: dim, anchor: 'top-left' })
  g.rect({ x: x0 + w, y: y0, w: Math.max(0, sr.x + sr.w - x0 - w), h, fill: dim, anchor: 'top-left' })
  const ring = g.color(o.color ?? 'accent')
  // soft halo (strokes only: a shadow would fill the region), then the ring
  const lw = Math.max(2, sr.w * 0.007)
  const rr = Math.min(w, h) * 0.12
  g.rect({ x: cx, y: cy, w: w + 6, h: h + 6, radius: rr, stroke: alpha(ring, 0.16 * o.p), lineWidth: lw * 5 })
  g.rect({ x: cx, y: cy, w: w + 6, h: h + 6, radius: rr, stroke: alpha(ring, 0.3 * o.p), lineWidth: lw * 2.4 })
  g.rect({ x: cx, y: cy, w: w + 6, h: h + 6, radius: rr, stroke: alpha(ring, o.p), lineWidth: lw })
}

/**
 * App icon as a continuous-corner tile (radius 22.4 % of the size). Without an
 * image it draws a brand-gradient tile with the app's first letter.
 */
export function appIcon(g: Graphics, o: { x: number; y: number; size: number; src?: string; name?: string; opacity?: number; shadow?: boolean }) {
  const { x, y, size } = o
  const radius = size * 0.2237
  g.group({ opacity: o.opacity }, () => {
    if (o.shadow !== false) g.rect({ x, y, w: size, h: size, radius, fill: '#000000', shadow: { x: 0, y: size * 0.08, blur: size * 0.28, color: 'rgba(0,0,0,0.45)' } })
    if (o.src) {
      g.image(o.src, { x, y, w: size, h: size, fit: 'cover', radius })
    } else {
      g.rect({ x, y, w: size, h: size, radius, fill: 'gradient:brand' })
      const letter = (o.name ?? '?').trim().charAt(0).toUpperCase() || '?'
      g.text(letter, { x, y: y + size * 0.02, size: size * 0.5, weight: 760, color: '#ffffff' })
    }
    g.rect({ x, y, w: size - 1, h: size - 1, radius, stroke: 'rgba(255,255,255,0.14)', lineWidth: 1 })
  })
}

export interface StoreBadgeOptions {
  x: number
  y: number
  /** Badge height. */
  h: number
  store: 'app-store' | 'google-play'
  /**
   * Official badge artwork from assets (recommended for published videos; the
   * stores provide it for download). Without it a neutral text button is drawn:
   * no store logos are imitated.
   */
  src?: string
  language?: 'en' | 'de'
  opacity?: number
}

/** Store download button. Returns its width. */
export function storeBadge(g: Graphics, o: StoreBadgeOptions): number {
  if (o.src) {
    const size = g.assets.size(o.src)
    const w = size ? (o.h * size[0]) / size[1] : o.h * 3
    g.image(o.src, { x: o.x, y: o.y, w, h: o.h, fit: 'contain', opacity: o.opacity })
    return w
  }
  const de = o.language === 'de'
  const top = o.store === 'app-store' ? (de ? 'Laden im' : 'Download on the') : de ? 'Jetzt bei' : 'Get it on'
  const name = o.store === 'app-store' ? 'App Store' : 'Google Play'
  const w = o.h * 3.1
  g.group({ opacity: o.opacity }, () => {
    g.rect({ x: o.x, y: o.y, w, h: o.h, radius: o.h * 0.22, fill: '#000000', stroke: '#a6a6a6', lineWidth: Math.max(1, o.h * 0.02) })
    g.icon(o.store === 'app-store' ? 'smartphone' : 'play', { x: o.x - w / 2 + o.h * 0.5, y: o.y, size: o.h * 0.5, color: '#ffffff', stroke: 2 })
    g.text(top, { x: o.x - w / 2 + o.h * 0.92, y: o.y - o.h * 0.17, size: o.h * 0.2, weight: 500, color: '#ffffff', align: 'left' })
    g.text(name, { x: o.x - w / 2 + o.h * 0.92, y: o.y + o.h * 0.13, size: o.h * 0.36, weight: 650, color: '#ffffff', align: 'left' })
  })
  return w
}
