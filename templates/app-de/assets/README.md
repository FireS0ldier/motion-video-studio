# assets/

| Folder        | What goes in                                                        |
| ------------- | ------------------------------------------------------------------- |
| `screens/`    | iPhone screenshots (1206×2622 PNG; taller images can scroll)        |
| `recordings/` | screen recordings (MP4/MOV; `mvs assets` converts them to frames)   |
| `brand/`      | `icon.png` (1024×1024, square corners); official store badges (SVG/PNG) if you use them |
| `audio/`      | `voiceover.wav` (auto-detected) once you add a script.md            |

The screens in `screens/` are placeholders: replace them with your own files
(same names, or change the paths in `app.ts`).
Store badges: the template draws neutral text buttons. For a published video,
download the official badge artwork from Apple/Google, put it into `brand/` and
use `badges: [{ store: 'app-store', src: 'brand/app-store.svg' }]`.
