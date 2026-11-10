# ProjectTile

A project tile is one project on Home, drawn as a miniature of itself: the state is told by the picture, not by words, and the whole tile opens the project's workspace.

## Anatomy
- **Frame** (`k-ptile__frame`): holds the miniature, the heat (`k-ptile__glow`) and nothing else. `radius-lg`.
- **Miniature** (`k-ptile__mini`): `radius-lg`, a `line` hairline drawn over the picture (so a light app and a dark one both get an edge), `aspect-ratio` 6:5 on the bench and 16:9 small. Inside, **the page** (`k-ptile__page`) is the person's app or site drawn at a design width (`--k-dw`, 640 to 1200px) in its own palette and type, scaled to the tile (`--k-s` = miniature width ÷ design width, set by the page and kept right with a ResizeObserver). In the product a live miniature is the app's screenshot; drafting, planned and building ones are drawn from the brief and the plan.
- **Words** (`k-ptile__foot`): the name (`heading` 15/22 at 600, `ink`; one line, `data-trunc`), a site's 14px `globe` (tooltip "Website"), then one line: a StatusBadge on the left and on the right the one thing to do next (`k-ptile__next`, `label` 13/18 at 500, `text-secondary`, a 14px `arrow-right`) or a quiet fact (`k-ptile__aside`, `caption`, `text-muted`): "2 of 8 pages".
- **Small** (`k-ptile--sm`, the shelf and the starter ideas): the miniature at 16:9, and one line: the name (13/18 at 500, `text`) and, on the right, when it last changed ("1d ago", its tooltip the exact time).

## States (`data-state` on the tile)
The miniature says where the project stands, in Kiln's own making language:

| State | API status | The miniature | Words |
|---|---|---|---|
| `drafting` | DRAFTING, READY | A dashed sketch in Kiln's neutrals on `surface-sunken`: only what the interview has settled is written (the name, the sections named so far); everything else is a dashed outline | Drafting · 38%, Continue |
| `planned` | SPEC_READY | The plan as sheets on the `stage`: its pages laid out in its own palette, every block a crisp outline, no words written yet | Plan ready, Review the plan |
| `building` | SPECCING, BUILDING | The page being made, on `stage-sunken`: finished sections in the app's colours, the section in the kiln with an `ember` edge and tint, the rest raw and dashed. The miniature's edge is `ember` and its glow breathes (40% to 100% over `dur-breathe`). **The only heat on Home** | Building · 2m, 2 of 8 pages |
| `live` | LIVE, STOPPED | The app or site itself, in its own brand, with its own data | Name, 1d ago |
| `failed` | FAILED, SPEC_FAILED | The last good version, untouched, with the miniature's edge in `danger`: one quiet mark | Needs a fix, Fix it |
| `archived` | ARCHIVED | Grey at 55% | (Home lists archived projects as ProjectRows) |

The sections of a page being made are `k-ptile__sec` with `data-state` `raw`, `firing` or `drawn`, each holding its real content (`k-ptile__real`) and its sketch (`k-ptile__sk`, bars in `stage-line`).

## Interaction
- **Hover** (fine pointers): the miniature's edge steps to `line-control` and the next step to `ink`, its arrow moving 2px, over `dur-hover`. Forced with `.is-hover`.
- **Pressed:** the frame scales to 0.985 (`dur-press`, `ease-out`). Forced with `.is-active`.
- **Focus:** the 2px `focus` ring 4px outside the whole tile. Forced with `.is-focus`.
- **Narrow** (a tile under about 220px): the next step drops under the status (container query on the words).

## Motion
- **Arriving with the page:** tiles fade in and rise 6px, staggered `dur-stream` apart (`data-enter` and `--k-i`).
- **Heat:** the building miniature's glow breathes while it builds. As the build moves on, the section in the kiln **cools** (its edge to transparent over `dur-cool`, `ease-cool`) while its real content fades in 8px low over `dur-enter`, and the next raw section fires.
- **Reduced motion:** the glow stays lit without breathing; tiles and sections fade without rising.

## Simple vs Technical
Technical adds one mono line under the words (`k-ptile__tech`, 11/16, `text-muted`): the slug and the job, `harbour-clinics · build 3`, or the preview's port. The StatusBadge carries the raw API status as its tooltip.

## Accessibility
- A project tile is an `<a>`; its name, status and next step read as one link. The miniature is `aria-hidden`; the globe is `role="img"` named "Website". A starter idea is a `<button>` with `data-idea`.
- Status is never the picture alone: the StatusBadge names it in words.

## Writing
- The next step is a verb and an object, two or three words: Continue, Review the plan, Fix it. Building has no step for the person; it says how far it is.
- No description line: the miniature shows what the project is.

## Variants

- `k-ptile__page--drawn`: a page the app draws from markup (the starter ideas, a drafting sketch) sets its own type: Schibsted Grotesk 14/20, antialiased, unless its own look sets another.

## Markup
```html
<a class="k-ptile" href="/p/harbour-clinics" data-state="building">
  <span class="k-ptile__frame" data-cinder-perch>
    <span class="k-ptile__glow" aria-hidden="true"></span>
    <span class="k-ptile__mini" aria-hidden="true">
      <div class="k-ptile__page" style="--k-dw:1200px; --k-s:.42">
        <div class="k-ptile__sec" data-state="drawn"><div class="k-ptile__real">…the app's nav…</div><div class="k-ptile__sk"><i style="width:30%"></i></div></div>
        <div class="k-ptile__sec" data-state="firing">…</div>
      </div>
    </span>
  </span>
  <span class="k-ptile__foot">
    <span class="k-ptile__title"><span class="k-ptile__name" data-trunc>Harbour Clinics</span></span>
    <span class="k-ptile__meta"><!-- StatusBadge --><span class="k-ptile__aside">2 of 8 pages</span></span>
    <span class="k-ptile__tech">harbour-clinics · build 3</span>
  </span>
</a>
```
