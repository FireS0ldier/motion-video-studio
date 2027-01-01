import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { slugify } from '../../engine/core/text-norm.ts'
import { formats } from '../../engine/core/format.ts'
import type { Args } from '../lib/args.ts'
import { CliError, color, log } from '../lib/log.ts'
import { PROJECTS, rel, TEMPLATES } from '../lib/paths.ts'

export const newHelp = `mvs new <name> [--template starter|app] [--language en|de] [--title "Product launch"] [--format landscape] [--force]

Create projects/<name>/ from a template. Templates live in templates/:
  starter     generic product video (hook, problem, product UI drawn with the kit,
              features, stats, call to action), voiceover-driven
  app         phone app promo from screenshots: app icon intro, iPhone tour with
              taps, sheets, scrolling and highlights, gallery, store buttons;
              music only (timed in seconds) until you add a script.md
--language de picks the German variant of a template (starter-de, app-de).
Formats: ${Object.keys(formats).join(', ')} (default: the template's own)
--force replaces an existing project of that name (its assets/ folder is kept).
Next steps are printed after creation.`

/** Pure: which template folder to copy. `available` lists the folders in templates/. */
export function resolveTemplate(template: string | undefined, language: string | undefined, available: string[]): string {
  const base = template ?? 'starter'
  if (!available.includes(base)) throw new CliError(`Template "${base}" not found.`, `Templates: ${available.join(', ')}`)
  const lang = (language ?? 'en').toLowerCase()
  if (lang.startsWith('de') && !base.endsWith('-de')) {
    const de = `${base}-de`
    if (available.includes(de)) return de
    throw new CliError(`Template "${base}" has no German variant.`, `Templates: ${available.join(', ')}`)
  }
  if (language !== undefined && !lang.startsWith('de') && !lang.startsWith('en')) log.warn(`No "${lang}" template — using "${base}" (English texts). Set language: ${lang} in script.md for the voice.`)
  else if (language !== undefined && lang.startsWith('en') && base.endsWith('-de')) log.warn(`Template "${base}" is German although --language ${lang} was given.`)
  return base
}

/** One line of plain text: control characters and line breaks become spaces. */
export const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim()

/** Escapes a value for a single-quoted TypeScript string (and keeps it from ending a comment). */
export const tsString = (s: string) => oneLine(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\*\//g, '*\\/')

/** A value inside a TypeScript comment: one line that cannot end the comment. */
export const commentText = (s: string) => oneLine(s).replace(/\*\//g, '*\\/')

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

export async function newCommand(a: Args) {
  const raw = a._[0]
  if (!raw) throw new CliError('Give the project a name: mvs new <name>')
  const id = slugify(raw)
  if (!id) throw new CliError(`"${raw}" is not a usable folder name.`)
  const available = readdirSync(TEMPLATES).filter((n) => statSync(join(TEMPLATES, n)).isDirectory())
  const template = resolveTemplate(a.str('template'), a.str('language'), available)
  const src = join(TEMPLATES, template)
  const dest = join(PROJECTS, id)
  if (existsSync(dest) && !a.bool('force')) throw new CliError(`projects/${id} already exists.`, 'Pick another name or pass --force to replace it (its assets/ folder is kept).')
  const format = a.str('format')
  if (format !== undefined && !(format in formats)) throw new CliError(`Unknown format "${format}".`, `Formats: ${Object.keys(formats).join(', ')}`)
  const title = oneLine(a.str('title') ?? raw.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())) || id
  if (existsSync(dest)) {
    // --force: the old project's files would mix with the new template's; only assets/ is kept
    if (!statSync(dest).isDirectory()) rmSync(dest, { force: true })
    else for (const n of readdirSync(dest)) if (n !== 'assets') rmSync(join(dest, n), { recursive: true, force: true })
    log.warn(`Replaced projects/${id} (kept its assets/ folder)`)
  }
  cpSync(src, dest, { recursive: true, filter: (f) => !/[\\/](build|out)([\\/]|$)/.test(f) })
  for (const file of walk(dest)) {
    if (!/\.(ts|md|json|txt)$/.test(file)) continue
    const text = readFileSync(file, 'utf8')
    let next = text.replaceAll('{{id}}', id)
    next = file.endsWith('.ts') ? next.split('\n').map((l) => l.replaceAll('{{title}}', /^\s*(\*|\/\/|\/\*)/.test(l) ? commentText(title) : tsString(title))).join('\n') : next.replaceAll('{{title}}', title)
    if (format && file.endsWith('project.ts')) next = next.replace(/format: '[a-z0-9]+'/, `format: '${format}'`)
    if (next !== text) writeFileSync(file, next)
  }
  const finalFormat = /format: '([a-z0-9]+)'/.exec(readFileSync(join(dest, 'project.ts'), 'utf8'))?.[1] ?? format ?? 'landscape'
  log.ok(`Created ${rel(dest)} from template "${template}" (${finalFormat})`)
  if (!existsSync(join(dest, 'script.md'))) {
    log.info(`
${color.bold('Next steps')}
  1. Replace the placeholder screenshots in ${rel(join(dest, 'assets/screens'))}/ and the icon in assets/brand/
  2. Edit ${rel(join(dest, 'app.ts'))}   (app name, one entry per feature, call to action)
     and ${rel(join(dest, 'brand.ts'))}  (colors from your app icon)
  3. npx mvs dev ${id}          live preview
  4. npx mvs check ${id} && npx mvs render ${id} --draft && npx mvs render ${id}
     (vertical cut: add --format vertical)
  Voiceover (optional): rename script.example.md to script.md, then npx mvs voice ${id} && npx mvs align ${id}
`)
    return
  }
  log.info(`
${color.bold('Next steps')}
  1. Edit ${rel(join(dest, 'script.md'))}   (the voiceover text; ## headings = sections)
     and ${rel(join(dest, 'brand.ts'))}      (colors, fonts, logo)
  2. Put screenshots/recordings/logo into ${rel(join(dest, 'assets'))}/
  3. Voiceover: drop a file at assets/audio/voiceover.wav, or generate one:
       npx mvs voice ${id}        (local TTS; German voices also write the word timing)
  4. npx mvs align ${id}        word timing (or --estimate without a voiceover)
     npx mvs analyze ${id}      audio envelope for audio-reactive motion
  5. npx mvs dev ${id}          live preview
  6. npx mvs check ${id} && npx mvs render ${id} --draft && npx mvs render ${id}
`)
}
