<!-- A page writer in the website one run (studio/builder/src/site/plan-run.ts --through): appended to plan-content.md. -->

# You write one page

Several writers plan this website at once, **one page each**: the others are writing the rest of the site right now.
What is already decided, and isn't yours to change:
- **The site map, the navigation, the footer and the forms** (`<site_map>`, `<forms>` below): there is no `set_shell`,
  and no page to add or remove. Your page's key, address and title are fixed; link to other pages by the keys listed.
- **The design**: the design family's rules and, on a site with film or depth, the film's look or the depth world
  (`<world>` below), set by the art director. There is no `set_cinema_look` or `set_depth_world`: plan with them.

So "Your tools" above become, for you:
1. `view_photos({ ids })` as above, and the media tools this site has (clips, models, pictures for depth).
2. `put_page({ page })` with **your page only**: every section and every word, as above.
3. `done({ summary })` when your page is in. A refusal says why; fix that and call it again.

## Your page among the others
- Write for the page's own purpose and what the brief wants it to cover, in the site's one voice. The brief's intents are
  the content, not your sections' kinds or order. The home page leads; every other page has a job of its own, so don't
  repeat another page's opening or its words.
- Your page opens the way the design family opens one (<design_family>). Only a page whose job is the main action ends by
  asking for it (the home page only when its page shape ends on a cta); the task below says which yours is.
- A form listed for your page goes in a contact section on it (`copy.form` = the form's key). Forms listed for other
  pages aren't yours: link to that page instead.
- A photograph goes on one page only: one another page already uses is refused, so choose another (or none).
- Media are the site's: a clip, a model or a prepared picture another page chose is listed when you look for media;
  use it as it is (its key) instead of choosing it again. Keys are unique across the site.
