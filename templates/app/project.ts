import { defineProject } from '@mvs/engine'
import brand from './brand.ts'
import timeline from './timeline.ts'

/**
 * {{title}} — app promo.
 *
 * Music only by default: every scene is timed in seconds from app.ts.
 * To add a voiceover, rename script.example.md to script.md, then run
 * `npx mvs voice {{id}}` (or drop assets/audio/voiceover.wav) and `npx mvs align {{id}}`.
 */
export default defineProject({
  title: '{{title}}',
  format: 'landscape', // landscape | vertical | square | ... (mvs new --format); both work
  brand,
  timeline,
  audio: {
    music: { src: '../../assets/music/ambient-pulse.ogg', gain: -12, duck: 9, fadeOut: 2.5 },
    sfx: { gain: -4 },
    master: { lufs: -14 },
  },
})
