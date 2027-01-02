import { promo } from './app.ts'
import * as scenes from './scenes/index.ts'

/**
 * Without a voiceover the scenes are timed in seconds (promo.plan); with a
 * script.md they start at its sections (intro, feature-1…, gallery, cta).
 */
export default promo.timelineWith(scenes)
