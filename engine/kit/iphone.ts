/**
 * A modern iPhone frame built outward from the screen: the screen takes the
 * exact aspect of the screenshot or recording, so real captures are never
 * cropped or stretched. Proportions follow the iPhone 16 Pro (1206×2622 px,
 * 402 pt wide, 62 pt display corners, 2.4 mm border, Dynamic Island).
 *
 * Unlike kit.phone, it draws no status bar by default: real screenshots carry
 * their own. The hardware Dynamic Island sits exactly where iOS leaves room
 * for it, so it covers the island of a screen recording instead of doubling it.
 */

import type { Rect } from '../core/types.ts'
import { alpha, shade } from '../gfx/color.ts'
import type { Graphics, ShadowInput } from '../gfx/graphics.ts'

/** Screen aspect (w/h) of current iPhone screenshots (1206×2622). */
export const IPHONE_ASPECT = 1206 / 2622

const BORDER = 0.036 // metal band + black bezel per side, in screen widths
const BAND = 0.014 // titanium band part of the border
const SCREEN_RADIUS = 0.154 // 62 pt of 402 pt
const ISLAND_W = 0.3134
const ISLAND_H = 0.0929
const ISLAND_Y = 0.0738 // island centre below the top of the screen

export type IPhoneFinish = 'black' | 'natural' | 'white' | 'desert' | (string & {})

const FINISHES: Record<string, string[]> = {
  black: ['#3a3a3e', '#6e6e73', '#2a2a2d', '#58585d', '#1e1e21'],
  natural: ['#8f8b85', '#d2cec7', '#7c7871', '#b7b3ac', '#6b6761'],
  white: ['#cfcfcc', '#f6f6f4', '#bdbdba', '#e8e8e6', '#acacaa'],
  desert: ['#a48b74', '#dac4ad', '#8f755c', '#c6ad94', '#7d644c'],
}

function finishStops(finish: IPhoneFinish, resolve: (c: string) => string): string[] {
  const known = FINISHES[finish]
  if (known) return known
  const c = resolve(finish) // brand tokens ('primary', 'surface2', …) or a CSS color
  return [shade(c, 0.08), shade(c, 0.3), shade(c, -0.08), shade(c, 0.18), shade(c, -0.18)]
}

export interface IPhoneGeometry {
  /** Outer body rect (buttons stick out beyond it). */
  body: Rect
  /** Screen rect (exact media aspect). */
  screen: Rect
  screenRadius: number
  bodyRadius: number
  island: Rect
  /** Screen width: the unit all proportions are measured in. */
  ws: number
}

/** Pure geometry of an iPhone of body height `h` centred on (x, y). */
export function iphoneGeometry(x: number, y: number, h: number, aspect = IPHONE_ASPECT): IPhoneGeometry {
  const a = aspect > 0 ? aspect : IPHONE_ASPECT
  const ws = h / (1 / a + 2 * BORDER)
  const b = BORDER * ws
  const bw = ws + 2 * b
  const body: Rect = { x: x - bw / 2, y: y - h / 2, w: bw, h }
  const screen: Rect = { x: body.x + b, y: body.y + b, w: ws, h: ws / a }
  const screenRadius = SCREEN_RADIUS * ws
  const iw = ISLAND_W * ws
  const ih = ISLAND_H * ws
  const island: Rect = { x: x - iw / 2, y: screen.y + ISLAND_Y * ws - ih / 2, w: iw, h: ih }
  return { body, screen, screenRadius, bodyRadius: screenRadius + b, island, ws }
}

/** Body height that makes the phone `w` wide. */
export function iphoneHeightForWidth(w: number, aspect = IPHONE_ASPECT): number {
  const ws = w / (1 + 2 * BORDER)
  return ws * (1 / aspect + 2 * BORDER)
}

export interface IPhoneOptions {
  x: number
  y: number
  /** Body height. */
  h: number
  /** Screen aspect (w/h). Default 1206/2622; templates pass the first screen's size. */
  aspect?: number
  /** Frame finish: 'black' (default), 'natural', 'white', 'desert', a brand color token or any CSS color. */
  finish?: IPhoneFinish
  /** Hardware Dynamic Island (default true). */
  island?: boolean
  /** Draw a status bar (default false: screenshots have their own). */
  statusBar?: boolean | { time?: string; theme?: 'light' | 'dark' }
  /** Screen background where no content is drawn. */
  theme?: 'light' | 'dark'
  shadow?: ShadowInput | false
  /** Glass reflection strength 0..1 (default 0.5). */
  glare?: number
  /** Moves the reflection across the glass, -1..1 (pass the tilt, e.g. rotateY / 45). */
  glareShift?: number
  /** Black overlay on the screen, 0..1 (1 = screen off; animate for a wake-up). */
  screenOff?: number
  opacity?: number
}

/**
 * Draws an iPhone centred on (x, y). `content` draws into the screen, already
 * clipped to its rounded corners. Returns the geometry.
 */
export function iphone(g: Graphics, o: IPhoneOptions, content?: (screen: Rect, geo: IPhoneGeometry) => void): IPhoneGeometry {
  const geo = iphoneGeometry(o.x, o.y, o.h, o.aspect)
  const { body, screen, ws } = geo
  const stops = finishStops(o.finish ?? 'black', (c) => g.color(c))
  const band = BAND * ws
  const dark = (o.theme ?? 'dark') === 'dark'
  const btn = Math.max(2, 0.011 * body.w)
  const metal = { type: 'linear' as const, from: [body.x, body.y] as [number, number], to: [body.x + body.w, body.y + body.h] as [number, number], stops }

  g.group({ opacity: o.opacity }, () => {
    // buttons first, so the body overlaps their inner edge (no seam)
    const button = (side: -1 | 1, c: number, len: number) =>
      g.rect({ x: side < 0 ? body.x - btn + 1 : body.x + body.w + btn - 1, y: body.y + body.h * c, w: btn * 2, h: body.h * len, radius: btn, fill: shade(stops[1]!, -0.12) })
    button(-1, 0.205, 0.045) // action button
    button(-1, 0.29, 0.075) // volume up
    button(-1, 0.375, 0.075) // volume down
    button(1, 0.33, 0.115) // side button

    // titanium band (with shadow), black bezel inside it
    g.rect({ x: o.x, y: o.y, w: body.w, h: body.h, radius: geo.bodyRadius, fill: metal, shadow: o.shadow === false ? undefined : (o.shadow ?? 'lg') })
    g.rect({ x: o.x, y: o.y, w: body.w - 1.5, h: body.h - 1.5, radius: geo.bodyRadius - 0.75, stroke: alpha('#ffffff', 0.2), lineWidth: 1.2 })
    g.rect({ x: o.x, y: o.y, w: body.w - 2 * band, h: body.h - 2 * band, radius: geo.bodyRadius - band, fill: '#050506' })

    // screen
    g.group({ clip: { rect: [screen.x, screen.y, screen.w, screen.h], radius: geo.screenRadius } }, () => {
      g.rect({ x: o.x, y: screen.y + screen.h / 2, w: screen.w + 2, h: screen.h + 2, fill: dark ? '#0b0c10' : '#f5f5f7' })
      content?.(screen, geo)
      if (o.statusBar) statusBar(g, geo, o.statusBar === true ? {} : o.statusBar)
      const off = Math.max(0, Math.min(1, o.screenOff ?? 0))
      if (off > 0) g.rect({ x: o.x, y: screen.y + screen.h / 2, w: screen.w + 2, h: screen.h + 2, fill: alpha('#000000', off) })
      // glass reflection: a soft diagonal band that follows the tilt
      const glare = Math.max(0, Math.min(1, o.glare ?? 0.5))
      if (glare > 0) {
        const shift = Math.max(-0.4, Math.min(0.4, (o.glareShift ?? 0) * 0.4))
        const c = 0.5 + shift
        g.rect({
          x: o.x,
          y: screen.y + screen.h / 2,
          w: screen.w,
          h: screen.h,
          fill: {
            type: 'linear',
            from: [screen.x, screen.y],
            to: [screen.x + screen.w, screen.y + screen.h * 0.6],
            stops: [
              [0, alpha('#ffffff', 0)],
              [Math.max(0, c - 0.16), alpha('#ffffff', 0)],
              [c, alpha('#ffffff', 0.065 * glare)],
              [Math.min(1, c + 0.16), alpha('#ffffff', 0)],
              [1, alpha('#ffffff', 0)],
            ],
          },
        })
      }
    })
    g.rect({ x: o.x, y: screen.y + screen.h / 2, w: screen.w, h: screen.h, radius: geo.screenRadius, stroke: alpha('#ffffff', 0.06), lineWidth: 1 })

    // Dynamic Island with the camera lens
    if (o.island !== false) {
      const is = geo.island
      g.rect({ x: is.x + is.w / 2, y: is.y + is.h / 2, w: is.w, h: is.h, radius: 'pill', fill: '#000000' })
      g.circle({ x: is.x + is.w * 0.78, y: is.y + is.h / 2, r: 0.012 * ws, fill: { type: 'radial', at: [is.x + is.w * 0.78, is.y + is.h / 2], r: 0.012 * ws, stops: ['#1d2a44', '#0b0f19'] } })
    }
  })
  return geo
}

/** A minimal iOS status bar (time, signal, battery) for screens that lack one. */
function statusBar(g: Graphics, geo: IPhoneGeometry, o: { time?: string; theme?: 'light' | 'dark' }) {
  const { screen, ws, island } = geo
  const col = (o.theme ?? 'dark') === 'dark' ? '#ffffff' : '#111111'
  const y = island.y + island.h / 2
  g.text(o.time ?? '9:41', { x: screen.x + ws * 0.17, y, size: ws * 0.042, weight: 650, color: col })
  const bx = screen.x + ws * 0.84
  g.rect({ x: bx, y, w: ws * 0.062, h: ws * 0.03, radius: ws * 0.008, stroke: alpha(col, 0.5), lineWidth: Math.max(1, ws * 0.003) })
  g.rect({ x: bx - ws * 0.004, y, w: ws * 0.048, h: ws * 0.02, radius: ws * 0.005, fill: col })
  for (let i = 0; i < 4; i++) {
    const h = ws * (0.012 + i * 0.005)
    g.rect({ x: screen.x + ws * 0.7 + i * ws * 0.012, y: y + ws * 0.011 - h / 2, w: ws * 0.007, h, radius: ws * 0.002, fill: col })
  }
}
