# MERIDIAN — design

## The reference site's language (*observed*)

| Trait | How it looks |
|---|---|
| Palette | Pure black bands alternating with white and very light grey; one accent, a lime green (`#90C74B`-ish, also the browser theme colour); text on black is white, captions grey |
| Display type | A heavy geometric grotesk in capitals. Every section title is **two-tone**: the first word(s) outlined (stroke only), the rest solid, ending in a lime full stop ("LIFE **AT THE PARK.**") |
| Stats | White circles with a black line icon, a big bold figure, a lime unit, a grey caption |
| Texture | Dark bands carry a radial green glow, scattered dots and thin diagonal lines (particles) |
| Imagery | Real event photos in a masonry mosaic; logo tiles on black; flags |
| Shape | Pill buttons (black, or lime), rounded cards (12–16 px) with a lime top border on job and mentor cards |
| Motion | Fade-up on scroll, floating particles, a rotating circular-text badge, an infinite news marquee, hover lift on cards |

## MERIDIAN: same feel, cleaner

- **Keep:** black and lime, outline + solid titles with the lime full stop, icon-circle stats, dark glow bands,
  mosaics, pill buttons.
- **Drop:**
  - centred justified paragraphs, which become left-aligned at reading width;
  - duplicated sections;
  - carousels with no controls;
  - grey-on-grey captions under 4.5:1 contrast;
  - hover-only content (the flip cards).
- **Add:** a real dark mode (the reference site has none); focus rings; detail pages; and one shared look for cards,
  tiles and forms through `design.elements`.

## `frontend.design`

| Key | Value | Why |
|---|---|---|
| colors | background `#FFFFFF`, foreground `#0B0C0A`, card `#FFFFFF`, muted `#F3F5EF`, mutedForeground `#5B6155`, primary `#0B0C0A` (black buttons), primaryForeground `#FFFFFF`, accent `#8DC63F` (lime), border `#E3E7DC` | Black is the action colour, as on the reference site; lime marks accents (eyebrows, dots, focus, the first chart series) |
| colors.dark | background `#070806`, foreground `#F1F4EC`, card `#10120E`, muted `#171A14`, mutedForeground `#A3AA9A`, primary `#9BD34C`, primaryForeground `#070806`, accent `#9BD34C`, border `#252A20` | In dark mode lime becomes the action colour |
| typography | heading `archivo`, weight 800, `headingCase: upper`, tracking tight; body `inter`; `labels: upper`; `scale: large` | The capitals grotesk of the reference site |
| shape | corners `rounded`, buttons `pill`, shadows `soft` | |
| spacing | `airy` | |
| footer.tone | `dark` | Black footer |
| console | nav `sidebar`, sidebar `dark` | |
| styles | `band` (dark glow section), `wrap` (container), `h2` (section title), `lime` (accent dot), `tile` (icon tile), `iconDot` (white icon circle), `chip`, `btn`, `btnLime`, `btnGhost` | Named once, used as `@name` |
| elements | `pageHeader.parts.emphasis` = outline text; `card` media 4:3 and a lime hover ring; `siteHeader` dark bar; `accordion` separated; `field.control` rounded inputs | Restyles every use |
| customCss | `.mr-outline` (text stroke), `.mr-glow` (radial lime glow + dot texture), `.mr-masonry` (CSS columns), `.mr-marquee` keyframes (reserved), `@media (prefers-reduced-motion)` | What classes can't express |

**Outline + solid titles.** A `pageHeader` title such as `"*Meet our* team"` puts the emphasised words in the
`emphasis` part, which `design.elements` draws as outlined text. Section titles in markup use
`{"el":"h2","class":"@h2","children":[{"el":"span","class":"mr-outline","text":"Life"}," at the park",{"el":"span","class":"text-accent","text":"."}]}`,
as the `sectionTitle` fragment with params (`outline`, `solid`).

## Wireframes

**Home (desktop)**
```
┌────────────────────────────────────────────────────────────┐
│ ▲ MERIDIAN   About Programmes Space Residents Jobs News  (Visit)(Apply) ☺ │  dark bar
├────────────────────────────────────────────────────────────┤
│ [campus photo, dark scrim]                                  │
│  SPECIAL ECONOMIC & TECHNOLOGY ZONE                         │
│  MERIDIAN  SCIENCE & TECHNOLOGY PARK   (outline middle)     │
│  lead line ……                        (Apply) (Plan a visit) │
├────────────────────────────────────────────────────────────┤
│  POWERED BY …  ECOSYSTEM.        paragraph …  About →       │
├──────────────────── dark glow band ────────────────────────┤
│   (◎) 71.3 Acres     (◎) 530,680 Sq ft    (◎) 350+ Labs     │
│   (◎) SEZ & STZ      (◎) 27+ Intl firms   (◎) 115+ Companies│
│   (◎) PKR 15B+       (◎) PKR 2.5B+        (◎) Top 50 SDG    │
├────────────────────────────────────────────────────────────┤
│  LIFE AT THE PARK.   [masonry of 8 photos]                  │
├──────────────────── black ─────────────────────────────────┤
│  HOME TO 100+ COMPANIES.   [logo tiles 6×3]  View all →     │
├────────────────────────────────────────────────────────────┤
│  OUR PARTNERS.  [logo row]                                  │
│  [CTA band: Visit the park — Book a visit]                  │
│  IN THE NEWS.  [card rail →]                                │
├──────────────────── black footer ──────────────────────────┤
```

**Programme page**
```
[closed bar? ] Breadcrumbs › Programmes › Launchpad
[hero photo + name, tagline, duration · cohort, (Apply now)(Brochure)]
PROGRAMME OVERVIEW. [text | photo]
[stat tiles]
── dark ── WHAT WE OFFER. [icon grid 4 cols]
ELIGIBILITY. [3×2 cards]
TIMELINE. ①──②──③──④──⑤ (Month 1 … Month 5)
ALUMNI. [logos]
FAQ. [accordion]
HOW TO APPLY. [CTA + countdown | Applications closed]
```

**Phone:** a single column; the stat grid in 2 columns; the masonry in 2 columns; rails swipe; the timeline scrolls
sideways; the burger drawer opens the full menu.
