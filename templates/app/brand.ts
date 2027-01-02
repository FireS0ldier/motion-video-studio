import { defineBrand, motionPresets } from '@mvs/engine'

/**
 * Brand tokens: colors, motion style and look. Every scene reads them.
 * Pick primary/accent from your app icon.
 */
export default defineBrand({
  name: '{{title}}',
  colors: {
    bg: '#0c0b10',
    surface: '#16141c',
    surface2: '#1f1c27',
    border: 'rgba(255,255,255,0.08)',
    text: '#f6f3ee',
    muted: '#9d968d',
    primary: '#ff6b4a',
    accent: '#ffb03a',
    success: '#4fb286',
    warning: '#ffb03a',
    danger: '#ff5d73',
  },
  gradients: {
    brand: ['#ff6b4a', '#ffb03a'],
  },
  motion: motionPresets.smooth,
  look: {
    // gentle, high-threshold bloom: light app screenshots keep their contrast
    bloom: { strength: 0.2, radius: 0.7, threshold: 0.9 },
    grain: { amount: 0.025, size: 1.2 },
    vignette: { strength: 0.3, softness: 0.65 },
  },
})
