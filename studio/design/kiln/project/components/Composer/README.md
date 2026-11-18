# Composer

The composer is where a person talks to Studio; it is pinned to the bottom of the conversation and always usable.

## States
- **Answering:** the placeholder offers typing instead of the suggested answers ("Or answer in your own words"); the hint shows 1–4.
- **With context:** chips above the text carry what Studio receives with the message: the page the person is on (path in the tooltip) and attached images. Each is removable; long names truncate at 240px.
- **Working:** Send becomes Stop in the same slot and the hint becomes Esc. Typing stays possible; never disable the composer while Studio works.
- **Listening:** the microphone fills with `danger-soft`; a red dot and a timer replace the hint. Words arrive in the text as they are heard.
- **Focus:** the edge darkens to `line-control` instead of a blue ring. The composer is focused most of the time, and a permanent ring would be noise.
- **Home (`k-composer--lg`):** 16/24 text, two lines tall, with App or Website and the depth as small segmented controls. Below about 360px the send button drops to its own line.

## Motion
Send to Stop is a crossfade with a 2px blur over `dur-base`. Sending itself never animates.

## Behaviour
↵ sends and ⇧↵ adds a line; Send is disabled only while the text is empty. The text grows up to eight lines, then scrolls.

## Simple vs Technical
Key hints hide in Simple; the keys still work.

## Accessibility
The textarea has an `aria-label`. Mic, attach, Send and Stop are labelled, with their keys in the tooltip (`data-tip-kbd`). The listening timer carries a hidden "Listening".

## Writing
The placeholder says what to do now, in the person's words; never "Type a message…". Hints only for keys the moment needs: 1–4 while a question waits, Esc while Studio works.

## Variants

- `data-drop` on `k-composer`: files are being dragged over a composer that takes them; a dashed edge says they would be added.
- `data-state="failed"` on a `k-chip` (an image that was not added): the glyph and name read in `danger`.
- `data-state="gone"` on a `k-chip` (a target that is no longer there): the chip stays, in `text-muted`, and the request goes without it.
- `data-wide` on a `k-chip` in `k-composer__chips`: the chip takes the width the row has, not 240px (its words are a sentence's or a card's; the name still truncates).
- `k-chip__main` holding a `k-chip__open` button (24px, no ground of its own, `focus` ring on keyboard focus): a chip whose words open something. The cross after it removes the chip.
- `k-composer__chips` holds at most 112px and scrolls past it (thin bar), so a request with many chips does not make the composer grow with them.
- `k-composer__point`: the icon button that points at something (`cursor-click`, `aria-pressed` while pointing). It sits against Send, whether or not a key hint takes the room between them.
- `data-own-cursor` on `k-composer`: the composer keeps its own cursors (text, pointer) when a page-wide cursor mode is on, and so does everything in it.

## Markup
```html
<div class="k-composer">
  <textarea class="k-composer__input" rows="1" placeholder="Or answer in your own words" aria-label="Message"></textarea>
  <div class="k-composer__bar">
    <button class="k-iconbtn k-composer__mic" aria-label="Speak" data-tip="Speak">…</button>
    <span class="k-composer__hint k-kbds--hint"><span class="k-kbd">1</span>–<span class="k-kbd">4</span><span>to answer</span></span>
    <span class="k-sendslot"><button class="k-send" aria-label="Send" data-tip="Send" data-tip-kbd="↵">…</button><button class="k-stop" data-tip="Stop" data-tip-kbd="Esc">Stop</button></span>
  </div>
</div>
```
