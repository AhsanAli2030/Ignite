# DeviceFrame

The device frame holds the running app in the App view: a toolbar above, the app inside a frame that can be desktop, tablet or phone size, and the states that tell the person what Studio is doing to it.

## Anatomy

- **Toolbar** (44px, `surface`, a `line` hairline): Desktop, Tablet and Phone as an icon-only segmented control with tooltips, a reload IconButton, the page picker, the Follow Studio switch with its label, and an IconButton that opens the app in a new tab. Below 520px the switch's label hides and its tooltip carries the name.
- **Page picker:** shaped like an address bar: a 14px browser glyph, the page name in `ink`, its path in mono, a caret. The path gives way first; a long name ends in an ellipsis and the picker's tooltip holds both in full.
- **Ground:** `surface-sunken`, 16px around the device.
- **Device:** the app in a `radius-xl` frame with a `line-strong` hairline and `shadow-raised`. Desktop fills the width, tablet is 480px, phone 232px; the height does not change.
- **The app** is the person's own (the specimen draws Harbour Clinics' Today page). It answers to its container, so it re-flows at phone width.

## States

Set `data-state` on `.k-deviceframe`. Each state has at most one overlay, so a frame never shows more than one Cinder.

- **live:** the app as it is.
- **following:** Studio is changing this page. A 2px `ember` line with a soft wash runs along the top edge and breathes, and a pill says "Editing Today" with a `k-live` dot. Turning Follow Studio off puts the frame back to live.
- **updating:** the last working version stays, dimmed to 55%, under a strip with an ember spinner: "Updating Today". The frame is never blank.
- **failed:** the last working version stays at full strength under a strip with the Cinder mark in `help` (scale 2): "Today didn't build", then "This is the last working version" in `text-muted` (hidden below 400px).
- **asleep:** the app drops to 30% behind a card: the Cinder portrait asleep (scale 3), "The preview is asleep" and **Wake it**. Waking opens Cinder's eyes, sets the button busy (`aria-busy`) and returns to live when the app answers.
- **Sizes:** `data-device` (desktop, tablet, phone) combines with any state.
- Controls: hover `surface-hover`, pressed (scale 0.985 on the picker), focus (the 2px `focus` ring), and a `line-control` hover edge on the picker.

## Motion

- **Following:** the ember line fades in over `dur-enter` and **breathes** (55% to 100% over `dur-breathe`, `ease-in-out`), paused rather than removed.
- **Overlays** enter with opacity and a 4px rise over `dur-enter`, `ease-out`, and leave faster (`dur-exit`).
- **Dimming:** the screen's opacity over `dur-base`. **Reload:** the glyph turns once over `dur-enter`.
- Switching the size never animates.
- **Reduced motion:** the line stays lit without breathing; overlays fade without the rise; the glyph does not turn; Cinder holds still.

## Accessibility

- The toolbar is a group of labelled controls; the size control is a segmented group. The switch is `role="switch"` with an accessible name.
- The app is a `role="img"` with a description in the specimen; a real preview is an iframe with a title.
- Overlays are `role="status"` and hidden with `visibility` when off. Cinder is decorative: the words beside it say the same.

## Writing

- One short line per overlay: "Editing Today", "Updating Today", "Today didn't build", "The preview is asleep". Button: "Wake it".
- The page name is the person's word for it.


## Variants

- `k-deviceframe--fill`: the frame fills the panel it is in (the ground flexes, the device is 100% tall, the page picker takes the room its wrapper gives it, an `iframe` fills the screen) and shows the app at real viewport widths: a tablet is 768px and a phone 390px (the specimen's 480 and 232 are for its 296px-tall thumbnail). On a frame under 520px the size control steps aside, so the page picker keeps its name.

## Markup

```html
<div class="k-deviceframe" data-state="failed" data-device="desktop">
  <div class="k-deviceframe__bar">
    <div class="k-seg" role="group" aria-label="Device size">…</div>
    <button class="k-iconbtn k-deviceframe__reload" aria-label="Reload the preview">…</button>
    <button class="k-deviceframe__page"><span class="k-deviceframe__page-name">Today</span><span class="k-deviceframe__page-path">/today</span></button>
    <span class="k-deviceframe__switch"><button class="k-switch" role="switch" aria-checked="true" aria-label="Follow Studio"></button><span class="k-deviceframe__switch-label">Follow Studio</span></span>
    <button class="k-iconbtn" aria-label="Open in a new tab">…</button>
  </div>
  <div class="k-deviceframe__ground">
    <div class="k-deviceframe__device">
      <span class="k-deviceframe__edge"><i></i></span>
      <div class="k-deviceframe__screen">the app</div>
      <div class="k-deviceframe__notice" role="status"><span class="k-cinder" data-cinder="mark" data-scale="2" data-mood="help"></span><span>Today didn't build</span><span class="k-deviceframe__more">This is the last working version</span></div>
    </div>
  </div>
</div>
```
