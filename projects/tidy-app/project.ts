import { defineProject } from '@mvs/engine'
import brand from './brand.ts'
import timeline from './timeline.ts'

/**
 * Tidy — app promo (demo project for T.appPromo).
 * 1920×1080 @ 60 fps, music only (no voiceover), ~27 s.
 * Screens: npx tsx projects/tidy-app/assets-src/make-assets.ts
 */
export default defineProject({
  title: 'Tidy — app promo',
  format: 'landscape',
  brand,
  timeline,
  audio: {
    music: { src: '../../assets/music/ambient-pulse.ogg', gain: -12, fadeOut: 2.5 },
    sfx: { gain: -4 },
    master: { lufs: -14 },
  },
})
