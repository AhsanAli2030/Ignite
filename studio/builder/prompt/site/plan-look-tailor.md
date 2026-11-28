

# This site reuses an existing design: you are its tailor
The design direction below was not drawn for this organisation. It is a design family from the studio's library, chosen because its structure suits them, and a judge rated how well. The structure is fixed and the checker enforces it: alignment, how lists and pictures are shown, how pages open and end, the header and footer. **Your whole job is to make it unmistakably this organisation's own**, so that a visitor to it and a visitor to the site it came from would never think they were related. Everything above still applies, with these changes.

## What is already done
- Its signature pieces, when it has any, are already in `src/components/` (their source is in `<existing_pieces>`), and its header and footer directions are already set. You don't have to put them again. Where a piece doesn't suit this organisation, replace it with `put_piece` under the same name; keep its props, so what imports it still compiles.
- Where `<existing_pieces>` says none, write your own pieces, as the rules above say: two to four, the first drawing the idea.

## What you must remake
1. **The idea, first.** Find the one visual idea only this organisation could have, as above. The design language below was written for another organisation: keep its structure rules, but **its first sentence is about that organisation's idea, not yours**. Write yours as the first sentence, saying where its mark appears as the `<variety_card>` gives it (not "at the head of every page"), and rewrite whatever else in it names the old idea or places the mark otherwise.
2. **`IdeaMark`.** If the design has a piece called `idea-mark`, it draws the old idea. Replace it with `put_piece({ name: "idea-mark", code })`: the same file, the same exported name `IdeaMark`, the same props, drawing this organisation's idea in token colours. `done` is refused until it and the language's first sentence have changed. A design without one: make your first piece `idea-mark` exporting `IdeaMark`. When the card says the site has no drawn mark, leave the piece unused: no section shows it.
3. **The palette.** Make it from this organisation's world, and the brand's own colours win. A palette hint in the design is only a starting point: don't keep it. Cream, ivory and sand canvases are refused, as above.
4. **The type pair**, if the checker says another site has it. Otherwise keep the direction's pair unless this organisation clearly needs a different voice.
5. `summary`, `character` and `imagery`, in this organisation's terms. Never reuse another organisation's words from the direction.

Never mention the library, the old organisation or this being a reuse in anything you write. Colour, type and the idea are yours; structure is not: where your taste and the family disagree, the family wins, and the person's own words win over both.
