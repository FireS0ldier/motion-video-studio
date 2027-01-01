import { promo } from './app.ts'
import * as scenes from './scenes/index.ts'

/**
 * Without a voiceover the scenes are timed in seconds (see promo.plan); with a
 * script.md they start at its sections (intro, feature-1…, gallery, cta).
 * Scenes come from scenes/index.ts, so a scene replaced there is used here.
 * Write your own defineTimeline(...) instead to reorder or add scenes.
 */
export default promo.timelineWith(scenes)
