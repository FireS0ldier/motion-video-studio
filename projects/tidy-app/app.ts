import { templates as T } from '@mvs/engine'

/**
 * The whole promo in one place: app name, icon, one entry per feature (a
 * screenshot or recording plus its headline) and the closing card.
 * Screenshots come straight from the phone (1206×2622, status bar included);
 * nothing is drawn over them except the hardware Dynamic Island.
 */
export const promo = T.appPromo({
  name: 'Tidy',
  icon: 'brand/icon.png',
  tagline: 'Your week, **sorted.**',
  features: [
    { screen: 'screens/01-week.png', eyebrow: 'Plan', title: 'Your whole week **at a glance**', tap: [0.86, 0.855] },
    { screen: 'screens/02-add.png', eyebrow: 'Capture', title: 'Add a task in **seconds**', change: 'sheet', tap: [0.5, 0.92] },
    { screen: 'recordings/03-done.mp4', eyebrow: 'Do', title: 'Tick it off. **Feel it.**', change: 'dismiss', hold: 4 },
    { screen: 'screens/04-focus.png', eyebrow: 'Focus', title: 'Stay in the **zone**', highlight: { x: 0.5, y: 0.345, w: 0.82, h: 0.38, label: '25-minute focus', zoom: 1.45 }, hold: 3.6 },
    { screen: 'screens/05-stats.png', eyebrow: 'Progress', title: 'See how far **you came**', scroll: true, hold: 3.6 },
  ],
  gallery: { title: 'Everything in **one calm place**' },
  cta: { title: 'Get Tidy', subtitle: 'Free on iPhone and Android', badges: ['app-store', 'google-play'], url: 'tidy.app' },
})
