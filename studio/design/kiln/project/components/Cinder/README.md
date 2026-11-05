# Cinder

Cinder is Studio's signature, a piece of coal drawn in pixel art. It shows how Studio is doing at a glance, and it appears only in a few rare places.

## Drawings
- **Mark** (`data-cinder="mark"`, a 16×12 grid) for small places: the stage footer, a toast, a project row while it builds.
- **Portrait** (`data-cinder="portrait"`, a 24×19 grid) for moments: Home's empty state, the first finished build, a sleeping preview.
- Scale by whole numbers only, so every pixel stays sharp. Never set its size in CSS. In the interface the mark is `data-scale="2"` at minimum (32×24px): at 1 its mood can't be read, so scale 1 is for favicons only.

## Moods (`data-mood`)
| Mood | When | What it does |
|---|---|---|
| `idle` | Nothing is running | Graphite. The eyes are dim embers that blink and follow the pointer |
| `listening` | Studio is asking a question, or someone is typing | The eyes open wider and brighten |
| `working` | Studio is making something | The cracks and eyes glow and flicker, and sparks rise one pixel at a time |
| `done` | The first full build, once | It flashes white-hot with a burst of pixels, then cools to graphite |
| `help` | Studio can't get past something alone | The eye slits droop at the ends |
| `asleep` | A preview is asleep | The eyes go dark and a thin wisp of smoke rises |

Setting `data-mood` changes it at once; `done` plays from its start each time it is set.

## Interaction
- **The eyes follow the pointer** when it is within about 480px, in idle and listening.
- **Hover** brightens the eyes.
- **Click** (portrait only) puffs a few sparks, at most once a second.
- **`data-cinder-listen="<selector>"`** makes it listen while someone types in a matching field, then settle back after 1.2 seconds. Only fields inside the same `[data-cinder-scope]` container (or themed pane) count, so two Cinders never wake each other.

## Rules
- **Where it appears:** Home's empty state, Home beside the composer while drafting, the stage footer while Studio works, the first finished build, a sleeping or failed preview, and empty states in the Technical views.
- **Where it doesn't:** never beside every message, never as an avatar for Studio, never in buttons or menus, never twice in one view.
- Cinder never talks. The words beside it are Studio's, in the normal voice.
- Its colours are its own and do not follow the theme; it reads on light and dark.
- **Accessibility:** it is decorative (`aria-hidden`) unless it carries `data-label`, which makes it an image with that name. The words beside it always say the same thing in text.
- **Reduced motion:** it holds still in its mood; done shows the cooled state.
- One shared ticker drives every Cinder at about nine frames a second. Cinders off-screen or in a hidden tab don't draw.

## Markup
```html
<span class="k-cinder" data-cinder="mark" data-mood="working"></span>
<span class="k-cinder" data-cinder="portrait" data-scale="6" data-mood="idle" data-cinder-listen=".k-composer"></span>
```
