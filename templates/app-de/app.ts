import { templates as T } from '@mvs/engine'

/**
 * Your app promo in one place. Replace the placeholder screenshots in
 * assets/screens/ with real ones and edit the texts below.
 *
 * - Screenshots: straight from the iPhone (1206×2622, status bar included).
 *   Nothing is drawn over them except the hardware Dynamic Island.
 * - Recordings: screen recordings (MP4/MOV) work the same way; give them a
 *   `hold` as long as the clip.
 * - Icon: assets/brand/icon.png, 1024×1024 with square corners (the rounded
 *   corners are drawn).
 * - Per feature: `change` ('push' | 'pop' | 'sheet' | 'dismiss' | 'fade'),
 *   `tap: [x, y]` (0..1 on the screen, just before the next feature),
 *   `scroll: true` for tall screenshots, `highlight: { x, y, w, h, label, zoom }`.
 * - Timing: without a script.md every feature shows for `hold` seconds
 *   (default 3.2). Rename script.example.md to script.md to add a voiceover.
 */
export const promo = T.appPromo({
  name: '{{title}}',
  icon: 'brand/icon.png',
  tagline: 'Dein Alltag, **einfacher.**',
  features: [
    { screen: 'screens/01-home.png', eyebrow: 'Überblick', title: 'Alles **auf einen Blick**', tap: [0.5, 0.42] },
    { screen: 'screens/02-detail.png', eyebrow: 'Details', title: 'Mit **einem Fingertipp** ins Detail', highlight: { x: 0.5, y: 0.3, w: 0.86, h: 0.2, label: 'Das Wichtigste' } },
    { screen: 'screens/03-create.png', eyebrow: 'Neu', title: 'Etwas anlegen **in Sekunden**', change: 'sheet' },
    { screen: 'screens/04-stats.png', eyebrow: 'Fortschritt', title: 'Sieh, **was du geschafft hast**', change: 'dismiss' },
  ],
  language: 'de',
  cta: { title: '{{title}} jetzt laden', subtitle: 'Kostenlos für iPhone und Android', badges: ['app-store', 'google-play'], url: 'example.com' },
})
