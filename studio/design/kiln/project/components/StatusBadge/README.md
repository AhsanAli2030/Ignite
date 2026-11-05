# StatusBadge

A status badge says where a project or a job stands, as a glyph and a word, so it is never colour alone; use it in the project list, the project switcher and the settings page's running previews.

## Anatomy
- **Glyph** (14px, `k-status__glyph`): a Phosphor Light icon, or for work in progress a small mark made of the live dot.
- **Word** (`k-status__text`, `label` 13/18 at 500): plain words, sentence case. It truncates with an ellipsis if its column is too narrow.
- **Meta** (`k-status__meta`, 400): a counter or timer after a middle dot: `Drafting · 62%`, `Building · 2m`. Only the figure takes `k-num`.
- `k-status--sm` is the 12/16 size for dense lines.

## Statuses
Each project status has its own glyph shape, so the list reads without colour.

| API status | Simple | Glyph | Tone |
|---|---|---|---|
| `DRAFTING` | Drafting · 62% | `note-pencil` | neutral |
| `READY` | Ready to plan | `circle-half` | neutral |
| `SPECCING` | Planning | ring with a core | heat |
| `SPEC_READY` | Plan ready | `list-checks` | neutral |
| `SPEC_FAILED` | Plan needs a fix | `warning` | danger |
| `BUILDING` | Building · 2m | live dot | heat |
| `LIVE` (and `STOPPED`) | Live | `check-circle` | success |
| `FAILED` | Needs a fix | `warning-octagon` | danger |
| `ARCHIVED` | Archived | `archive` | muted |

Jobs use the same badge: `QUEUED` Waiting (`clock`), `RUNNING` Running (live dot, heat), `PASSED` Passed (`check-circle`), `FAILED` Failed (`x-circle`), `CANCELLED` Stopped (`prohibit`).

## Tone
- **Heat** (`k-status--heat`): only Planning, Building and a running job. The glyph is `ember`, the words `ember-text`, so it reads on `surface`, `canvas` and `ember-soft` in both themes. The live dot keeps its `rgba(255, 90, 0, .18)` halo. Nothing loops: the mark is lit, not pulsing. If nothing is running, no badge is hot.
- **Success** (`k-status--success`): `success` for glyph and word. Only Live and Passed.
- **Danger** (`k-status--danger`): `danger`, for both failures.
- **Muted** (`k-status--muted`): `text-muted`, for Archived.
- **Neutral**: glyph `text-muted`, word `text-secondary`.

## Motion
- **Crossfade with a 2px blur** when a status changes in place (Building to Live): set `data-swapping` on the badge, wait `dur-exit` (180ms), change the classes and contents, then remove the attribute; it comes back over `dur-base`. The exit is faster than the entrance.
- Nothing animates on first paint, on hover, or while the badge sits still. Under reduced motion the fade stays, and there is no movement to remove.

## Simple vs Technical
The badge looks the same in both. In Technical it carries the raw API status as its tooltip (`data-tip="SPEC_READY"`), so a developer can read the machine value on hover without a second word crowding a list. Set `data-tip` only in Technical.

## Accessibility
- The glyph is `aria-hidden`; the word carries the meaning, so a screen reader hears "Building · 2m".
- Status is never colour alone: every status has its own glyph shape and its own words.
- A badge is not interactive. If a status needs an action, put the action in the conversation, not on the badge.

## Writing
- One or two plain words, sentence case, no full stop. "Needs a fix", never "Error" or "Failed" for a project (a job may say Failed).
- Say what the person can do next: "Ready to plan", "Plan ready".
- Counters use the middle dot and real units: `62%`, `2m`, `14s`.

## Markup
```html
<span class="k-status k-status--heat" data-status="BUILDING">
  <span class="k-status__glyph" aria-hidden="true"><span class="k-live"></span></span>
  <span class="k-status__text">Building<span class="k-status__meta"> · <span class="k-num">2m</span></span></span>
</span>
```
