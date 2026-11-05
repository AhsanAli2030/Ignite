# ErrorCard

A card in the thread for the moment Studio cannot get past something alone: one sentence of what did not happen and why, the way forward, and the raw error behind a disclosure.

## Anatomy
- **Status line:** Cinder's mark at `data-scale="2"` in the `help` mood (at 1 its drooping eyes do not read) and "Didn't work" in `danger` on the left; "Nothing is lost" with a shield in `text-muted` on the right, its tooltip saying the last working version is still running. This is the one place in the thread where Cinder appears, so the "needs help" moment reads as Studio asking, not as a system alarm. The word carries the status; the mark is decorative.
- **Sentence** `k-err__what` 14/20 in `ink`: what did not happen and why, in the person's terms. One sentence.
- **Foot:** **Fix it for me** (primary) and **Try again** (secondary), small, with **Show technical details** on the same row. Try again's tooltip counts what is left ("1 try left"); after the third attempt it is gone and Fix it for me stays.
- **Details** (opened): the raw error in mono on `surface-sunken`, selectable, and **Copy for a developer**, which swaps to "Copied" for two seconds.
- The card: `danger-soft`, 1px `line-strong` edge, `radius-xl`, 16px padding.

## States
Set with `data-state`.
- **error:** as above.
- **fixing:** the status crossfades to an ember spinner and "Fixing it" (or "Trying again") in `ember-text`, the ground becomes `ember-soft`, and the buttons give way to one line of what Studio is doing ("Adding a room to appointments"). Heat sits on the card, never on a button. Cinder leaves with the status: it shows only while Studio needs the person.
- **fixed:** the card folds to one quiet line, "Fixed · added a room to appointments", which opens the page.
- Disclosure: hover `surface-hover` with `text`, pressed 0.97, focus ring (`.is-hover`, `.is-active`, `.is-focus`).

## Motion
- **Card arriving** (`k-err--in`): rises 8px and fades in over `dur-enter`, `ease-out`.
- **Crossfade:** error to fixing swaps the status and the buttons with a 2px blur over `dur-base`; the ground changes over `dur-enter`.
- **Layout animation:** details unfold with `grid-template-rows` 0fr to 1fr and a fade over `dur-base`; resolving folds the card to one line over `dur-enter`.
- Cinder's `help` mood runs on its own ticker and stops when the card resolves.
- Reduced motion: the card fades without rising, folds become fades, Cinder holds still, the spinner slows.

## Simple vs Technical
Same sentence, same buttons, same "Nothing is lost". Technical opens the details by default and adds a mono context line (`build 7 · page /patients · failed after 14.2s`).

## Accessibility
- `role="alert"` when the card arrives, so it is announced once. The disclosure is a button with `aria-expanded` and `aria-controls`.
- Failure is the word "Didn't work", never colour alone; Cinder is `aria-hidden`. "Nothing is lost" is focusable so its tooltip opens from the keyboard. The raw error is selectable.
- After Fix it for me, move nothing; announce "Fixed" in a polite live region.

## Writing
- One sentence, first person, no jargon: what did not happen and why.
- Never "An error occurred", never an apology, no exclamation marks.
- "Fix it for me" and "Try again"; the resolved line starts with "Fixed" and says what changed.

## Markup
```html
<div class="k-err" data-state="error" role="alert">
  <div class="k-err__full"><div class="k-err__in">
    <div class="k-err__head">
      <span class="k-err__status"><span class="k-err__s" data-for="error"><span class="k-cinder" data-cinder="mark" data-scale="2" data-mood="help"></span>Didn't work</span><span class="k-err__s" data-for="fixing">…spinner…Fixing it</span></span>
      <span class="k-err__safe" tabindex="0" data-tip="The last working version is still running">…shield…Nothing is lost</span>
    </div>
    <p class="k-err__what">I couldn't finish the Patients page: appointments don't keep a room yet.</p>
    <div class="k-err__foot">
      <div class="k-err__swap"><div class="k-err__acts">…Fix it for me, Try again…</div><p class="k-err__work">…</p></div>
      <button class="k-err__more" aria-expanded="false">…caret…Show technical details</button>
    </div>
    <div class="k-err__raw">…<pre class="k-err__code">…</pre>…Copy for a developer…</div>
  </div></div>
  <div class="k-err__done"><button class="k-answered k-err__line">…check…Fixed · added a room to appointments</button></div>
</div>
```
