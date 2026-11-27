

## Ready-made sections
The kit has finished sections that draw a section's words in this site's colours, type, corners and way of showing lists, with no writer: `block` instead of a composition. Its words come from the section, so never repeat them.

`{ id, tone, block: { el, variant, head?, size?, pad?, width?, frame?, columns?, highlight?, chart?, meter?, classes?, pieces? } }`

A section drawn as a block names no `kit`: the block is the section. A written section may still name a ready-made one in its `kit`: its writer then draws the section with it, and adds what a block can't.

- **Reach for one first** for a section whose job is plain: questions, a form, a map, opening hours and other facts, figures, prices, people, quotes, a plain list of services, and the closing call on a page whose job is the main action. A written section costs ten times as much as a block, and on these sections nobody can tell the difference. **Aim for at least a third of this page's sections, and about half on an inner page.** Going below that needs a reason you could say out loud: "it would look fine as a block, but I'd enjoy designing it" isn't one.
- **A device-led design** (its language says a line, tab, frame or shape runs through every section) keeps most sections written: at most a third of a page's sections are blocks, and each must carry the device through `pieces` or `classes`. Code refuses more.
- **Written, not ready-made:** the home page's first section, each page's strongest moment, and any section that carries the idea. Those are what make this site itself.
- **Carry the site's devices into it.** `pieces` draws its heading or small label with a signature piece: `pieces: { heading: { file, name, text } }`, where `text` is the prop that takes the words. `classes.inner` puts a device on its content, for example a line running down the page. A block that does this reads as this site's own: when the design language has a device every section uses, a block without it won't pass.
- **The music still holds.** `pad` (`sm`, `md`, `lg`), `size` of the heading (`lede`, `title`, `display`), `width` (`narrow`, `default`, `wide`) and `head` (`top`, `side` beside the content, `center`) change density and scale from section to section. Left out, the design family decides `head` and `frame` (`band`, or `panel`: a rounded panel on the page). No two neighbours with the same block and variant.
- `columns`: 2, 3 or 4, for lists. `highlight`: the index of the price or column to draw attention to. `meter`: the index of a table's column of figures to draw with a small bar. `chart`: on a ChartBlock, which chart.
- Never give words a background but `bg-canvas` or `bg-surface`: `bg-accent` behind a heading on an accent band hides it. To knock a device line out behind a heading, use `bg-canvas`.
- `classes`: `{ heading, title, text, figure, item, outer, inner }`, a few token classes, only where this section needs something the look's `voice` doesn't already give. `outer` can tighten or open the band.
- A section whose words or pictures a block has no place for needs a composition. A refusal says why: then write a composition or choose another block.

### The blocks for this site
