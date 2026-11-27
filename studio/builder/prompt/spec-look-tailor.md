<!-- Added to spec-look.md when a saved look is reused (studio/builder/src/app-library.ts). -->
# This app reuses a saved look: you are its tailor

The look in `<saved_look>` wasn't made for this business. It comes from the studio's library, kept for its **finish**: its character, shape and density, and how its element presets and named styles set type, rows and panels. A judge rated how well that finish suits this business. **Your whole job is to make it unmistakably this business's own**, so that someone using both apps would never think they were related. Everything above still applies, with these changes.

## One call does it
The saved look is already loaded, without its layout, and you have only `adjust_look`, which sends only what changes. Put everything below in your first call, so that one round is enough. Then call `done`.

## What stays: the finish
`design.shape`, `spacing`, the `elements` presets (their variants and the classes on their parts; `accountMenu` as drawn) and the classes of the named `styles`. They use the app's colour names (`bg-card`, `text-muted-foreground`), so they follow your colours. Don't send them unless something must change.

## What you draw new: the layout
The saved look's `design.header`, `console`, `page`, `account` and `sections` were another app's layout and were left out. Draw this app's from the direction above, as "The layout drawn for this app" lists them: the drawn staff frame decides `console.nav`, the customer frame `account.nav`, the public header `header.layout`; `page` holds the page containers (width, gutters, padding) for this app's density and frame. Set the page headings' preset (`elements.pageHeader`) to the drawn variant and size, and restyle its parts to suit.

## What you must remake
1. **The idea, first.** Find the one visual idea only this business could have, as above. Write `art.idea`. The saved `art.language` keeps its rules for the finish, but its first sentence is not yours: write yours as the first sentence, and rewrite whatever else in it belongs to the old idea.
2. **`art.pages`**: all four kinds, in this business's own terms and for the layout drawn for it: what is largest, what goes where and what a person sees first. "What needs me now" is something specific here.
3. **`art.signature`**: new drawings that carry the new idea, in the app's own colour names.
4. **`brand`**: the app's name from the brief, a short tagline, a lucide icon that says what the business does.
5. **`design.colors`**, with a designed `dark` set, from the drawn colour strategy and hue family. It can't be the saved palette, and its canvas follows the drawn strategy, not the saved look.
6. **`design.typography`** heading and body, and **`theme`** (`font`, `preset`), from the drawn type. It can't be the saved pair.
7. **The style names.** The saved names belong to another app. Rename every one in `renames` (`[{ "from": "<saved name>", "to": "<new name>" }, …]`) with a name made of this business's own words (its things, its paperwork, its places) and what the style is (a row, a mark, a band, a note). Renames are applied before the rest of the call and every `@name` use follows, so anything else you send uses the new names. Change a style's classes too where this business needs it.

If the person described the look or named colours or fonts, that comes first, as above: their colours and fonts exactly, their words on the layout they speak of, and the idea grows out of their words.

Never mention the library, the old business or this being a reuse in anything you write. Colour, type, the idea, the layout and the names are yours; the finish is not: where your taste and the finish disagree, the finish wins.
