# HomeStart

HomeStart is where a person starts something new from Home: a compact composer, the same one they will talk to Studio with in the workspace. With projects it stands alone above them; on a first visit it carries Studio's first question and three starter ideas drawn as what they would become.

## Anatomy
- **The composer** (`k-composer`, batch 1's workspace composer, not the large one). Its placeholder says what to do: "Start something new: who is it for, and what should it do?" (with projects) or "Who is it for, and what should it do?" (first visit). Its bar holds **App or Website** as a small segmented control (default App), then **Start** (`k-send`, disabled until there is text, ↵ in its tooltip).
- **The interview's depth** (`k-hstart__depth`: Quick, Standard, Thorough; the question counts are tooltips) shows in **Technical only**. Simple uses Standard; Studio can always be asked to keep it short.
- **With projects:** no headline. On Home the composer spans three of the bench's five columns, `space-12` below the top bar (the air Cinder needs to sit on it) and `space-12` above ProjectList.
- **First visit** (no projects): **the question** (`k-hstart__ask`, `display` 32/38 at 500, `ink`, `-0.02em`): "What do you want to make?", `space-5` above the composer; it is Studio's first question, in the interview's voice. Then **three starter ideas** (`k-hstart__ideas`), `space-8` below: small ProjectTiles that are buttons, each a miniature of what the idea would become and a two-word name. Choosing one fills the composer with a full sentence, puts the caret at the end, switches App or Website to match and enables Start. It does not send. The block is 720px wide, a little above the middle of the page.

## Cinder
Home has the live Cinder (`Kiln.cinder.live({ home: '.k-composer' })`), whose home is this composer.
- **First visit:** it sits on the composer, idle; it listens while someone types; it nods when an idea fills the composer; Start puts it to work.
- **With projects:** it works where the work is, on the building tile (`cinder.work(frame)`); when someone starts typing it comes home to the composer and listens; once the composer is left empty it goes back to work; Start puts it to work on the composer.
- It never covers the question, the bar or a tile's words: perches need 40px of air above them, which the layout gives.

## States
- **Composer:** batch 1's states; its edge darkens to `line-control` while focused.
- **Start:** disabled (`surface-active`, `text-disabled`) while empty; on Start the composer turns read-only while the project opens.
- **Narrow** (under 520px): the question drops to 24/30; two ideas show, side by side.

## Motion
Nothing in HomeStart animates on its own. The ideas arrive with the page (ProjectTile). Filling the composer is instant. Cinder's motion is its own.

## Simple vs Technical
Technical adds the depth control to the bar. Everything else is identical.

## Accessibility
- On a first visit the question is the page's `h1`; with projects the page's `h1` is visually hidden ("Home"). The textarea is labelled "Describe what to build"; App or Website and the depth are `role="group"` toggle sets with `aria-pressed`.
- The ideas are buttons in a list named "Starter ideas"; their miniatures are `aria-hidden`. ↵ starts; ⇧↵ adds a line.
- Focus lands in the composer when Home opens.

## Writing
- No greeting, no headline with projects. The first visit asks one plain question.
- Ideas are two words naming a real, small thing, different from each other: one app, one app for a phone, one site.
- The Start button is named for the action: Start.

## Markup
```html
<div class="k-hstart">
  <h1 class="k-hstart__ask">What do you want to make?</h1>          <!-- first visit only -->
  <div class="k-composer">
    <textarea class="k-composer__input" rows="1" placeholder="Who is it for, and what should it do?" aria-label="Describe what to build"></textarea>
    <div class="k-composer__bar">
      <div class="k-seg k-seg--sm" role="group" aria-label="Kind">…App, Website…</div>
      <div class="k-seg k-seg--sm k-hstart__depth" role="group" aria-label="Interview">…Quick, Standard, Thorough…</div>
      <span class="k-sendslot"><button class="k-send" aria-label="Start" data-tip="Start" data-tip-kbd="↵" disabled>…</button></span>
    </div>
  </div>
  <ul class="k-hstart__ideas" aria-label="Starter ideas">               <!-- first visit only -->
    <li><button class="k-ptile k-ptile--sm" type="button" data-idea="A booking tool for six physiotherapy clinics…" data-kind="app">…</button></li>
  </ul>
</div>
```
