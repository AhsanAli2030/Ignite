# Studio Cinematic: a site that plays like a film

Date: 2026-11-15. Status: implemented. Extends the Cinematic style (`2026-11-15-studio-cinematic-websites-design.md`,
`2026-11-15-studio-website-styles-design.md`). It is opt-in: only a site whose person picks **Cinematic** on the
interview gets it. Nothing changes for standard, 3D parallax or 3D WebGL sites.

> **Who chooses: superseded by `2026-11-19-studio-one-website-kit-design.md`.** There is one kit and no cards: Studio
> chooses film, depth and live 3D from the organisation's needs, and the person's own words win. The pieces, checks
> and media described here stand.

## Why
The first Cinematic style had four pieces, and every cinematic site used the same two: a video band and a
scroll-played clip. Its footage had problems:
- a blind trim, no grade and a poster grabbed at random;
- no cut detection and no loop seam handling;
- one heavy file for the scroll, even on phones.

The Plan saw only a provider's thumbnail. The person asked for the same depth of improvement the WebGL showroom and
the parallax worlds got.

## What the best cinematic sites do (the survey)
The survey covered Apple's AirPods and Vision Pro films, Seriti Films, First Frame, MANET, Snow Fall, Reuters'
ScrollerVideo, Aman and Rivian. Their moves:
- one grade across all footage;
- few, long shots;
- acts with title cards, cinema bars and dips to black;
- type the film plays through, and zooms through a letter;
- clip-path portals that grow to full screen, and sticky stacking scenes;
- one-decoder mosaics, diptychs, and hover-scrub galleries;
- a showreel player with real controls;
- lower-third subtitles, timecodes and credits rolls;
- grain and vignette laid on in CSS;
- eased scrubbing, with frame sequences on phones.

At build time they make stock footage their own:
- scene-cut detection to pick the best seconds;
- a brand grade or a duotone;
- a crossfaded loop seam and a subject-centred reframe;
- AV1 first, H.264 behind it.

## The footage studio (`studio/builder/src/site/footage.ts`)

| Step | What |
|---|---|
| Analyse | Reads the clip four times a second, small and grey: brightness, motion, cuts (a change far above the shot's usual), flashes (more than 3 a second is refused, WCAG 2.3.1) |
| Best window | A stretch with no cut, steady motion and good light, 6–12 s (or the Plan's `window`) |
| Grade | natural, warm, cool, teal-orange, bleach, noir, or a duotone mapped from the palette's darkest to its lightest colour. The same for every clip, poster and still of a site |
| Loop | The clip's head crossfaded into its tail (`xfade`), so it loops with no seam |
| Subject | The picture studio's BiRefNet on the poster gives the focal point. It sets the `object-position` and centres an upright 9:16 phone crop |
| Poster | The sharpest of eight frames (edge spread), neither black nor blown out, plus a 24 px placeholder |
| Encode | H.264 and AV1 (`libsvtav1`) at full size and for phones, within budgets that go softer, then smaller (1280), until they fit. For the scroll: an all-keyframe file plus 40–60 stills. For a pointer: a 12-frame strip |
| Reels | `makeMontage`: chosen clips joined with fade, fadeblack, wipeleft or hblur into one file |

Budgets for a 12 s clip at 1920 (smaller frames and shorter clips get proportionally less):

| File | Budget |
|---|---|
| H.264 | 4.5 MB |
| AV1 | 2.5 MB |
| Phone | 2 MB |
| Phone AV1 | 1.2 MB |
| Scroll file | 8 MB |

**What the Plan sees:**
- **`find_videos`** returns a contact sheet for each clip: six frames with timecodes, cuts marked red, the best
  stretch outlined green. With it comes a line on its length, cuts and pace.
- **`video_frames`** shows a clip as it was made.
- **The person's own clips** (uploaded on the interview: `.mp4` or `.mov`, up to 200 MB, four a site) come first.
- **Caches:** downloads and contact sheets are cached in the main checkout's `studio-data/video-cache`, shared by
  replicas.

## The kit (`studio/sitekit/src/kit/cinema`)

**Shared core:**
- **`ClipVideo` and `ClipPoster`:**
  - AV1 first, the phone's own framing on phones;
  - plays only in view and while the tab shows;
  - a refused autoplay (iOS Low Power) keeps the poster;
  - Save-Data is listened to;
  - fades in on its first painted frame (`requestVideoFrameCallback`).
- **One page-wide "Pause video" switch** (`MotionToggle`, mounted by the clips themselves), for WCAG 2.2.2.
- **`useScrub`:** an eased scrub that seeks only when not already seeking. It draws stills on phones and in Firefox,
  and loads only when the piece is near.
- **`Film`:** grain (a noise tile shivered by a script, stopped by the switch), vignette, cinema bars and light
  leaks.
- **Learned on the depth pieces:** scroll targets sit on the still layout's root, and progress stays in JavaScript.

| Effect | Piece | What the visitor sees |
|---|---|---|
| `video-reel` | `Showreel` | A reel loops behind the words; "Watch the film" opens it in an accessible player |
| `video` / `video-band` | `VideoBand` | Screen, tall, band or `scope` (a 2.39 cinema frame), with `film` |
| `video-type` | `TitleKnockout` | One giant word cut from a wall in the tone's colour (a canvas in the heading font), the clip inside its letters; `zoom` flies into a letter |
| `video-acts` | `FilmActs` | Acts: title card, dissolve, subtitle, cinema bars, each sinking as the next slides over |
| `video-portal` | `VideoPortal` | A window of film grows to full screen |
| `scroll-video` | `ScrollVideo` | Eased scrub, stills on phones, `captions="subtitles"`, `letterbox`, `timecode` |
| `video-split` | `SplitReel` | Two clips, a sliding divider; stacked on phones |
| `video-mosaic` | `VideoMosaic` | One decoder drawn as tiles that part and return |
| `video-words` | `VideoWords` | Lines said word by word in time with the clip |
| `video-gallery` | `ReelGallery` | A pointer scrubs a card's frames (from its strip); the centre card plays on touch; an accessible player |
| `video-credits` | `CreditsRoll` | End credits rolling over a slow, dimmed clip |
| `film` | `Film` | Grain, vignette, bars, leaks over a section |

## Plan
- **`set_cinema_look`:** once a site, before any clip (`choose_video` refuses until it is set). It sets the grade, the
  film, the pace (slow or cut) and the type (display, subtitles or credits).
  - The content agent is told the studio's last cinematic looks (`recentCinemaLooks`).
  - The composer turns the look into each piece's settings.
- **`make_reel`** joins three to six chosen clips.
- **Checks** (`cinematicProblems`):
  - one piece a section, each with its media or items counts;
  - one word for video-type;
  - acts, split and gallery need a clip per item;
  - the once-a-site moments: scroll-video, acts, reel, credits;
  - which pieces never come first;
  - at most three sections on clips and two pinned moments a page;
  - `done` is refused without a look.
- **Checker:**
  - the new names in `STYLE_KIT.cinematic`;
  - raw `<video>` and `<canvas>` refused on cinematic sites;
  - the cinema-tone rule covers the new pieces;
  - 74 self-tests.
- **Studio:** effect labels, the new pitch, and the own-footage uploader (`own-videos.tsx`, `GET/POST/DELETE
  :slug/site/own-videos`).

## Verified (2026-11-15, replica)
- Builder, kit, API and web typecheck; the checker self-test passes 74 cases.
- **Footage studio:**
  - surf (teal-orange), fire (warm, duotone) and boxing (noir) clips came out within budget;
  - each in 40–130 s, with AV1 at about 60% of H.264's size;
  - phone crops centred on the subject;
  - the sharpest-frame poster replaced the boxing clip's focus-pull frame.
- **`kit:fit --pages /kit/cinematic`:** everything fits (19 looks, desktop and phone, still / no-JS / motion; all 13
  planted misfits caught). The first run found 333 misfits, all fixed. After all of it, `/kit/depth` and `/kit/webgl`
  still fit (22 looks each). Run together, the three galleries crashed the measuring browser; run one at a time, they pass.
- **22 interaction checks pass:**
  - a clip plays, AV1 is offered first, and the page switch pauses and resumes every clip;
  - the knockout is cut, then opens as it zooms, and its words arrive;
  - the portal opens to full screen, and the title card dissolves;
  - the scrub moves on a desktop and draws stills on a phone;
  - the mosaic's tiles part, from one decoder;
  - the gallery's pointer scrub works, and its player opens, steps with the arrow key and closes on Escape;
  - reduced motion shows posters only;
  - a phone never scrolls sideways.
- **The six older cinematic sites** were refreshed onto the new kit and still typecheck. Their old clip records still
  work: the new fields are optional.
- **Three sites built end to end by the replica Studio from interview briefs, each a different look** (driver:
  scratchpad `cine3/`):
  - **Ashcroft Hearth** (fire-cooking restaurant): warm, slow, letterbox.
    - Opens on "HEARTH" with fire inside the letters, flying through a letter into the hero.
    - An evening in acts with title cards and subtitles; end credits over embers.
    - Six clips, all graded warm.
  - **Saltline Swim Co.** (open-water swimming): cool, slow, subtitles.
    - A full-screen sea opening, a scroll-played swim with subtitles, the cove and the open sea split side by side.
  - **Northlight Films** (production studio): noir, slow, credits, letterbox.
    - A black-and-white reel opening, a wall of films (pointer scrub, player), end credits.
    - Its first plan stopped when Claude stopped answering for 12 minutes (a usage-limit pause), and its first builds
      timed out starting while the machine was busy. Both were retried, and it went live.
- **Fixes from those builds:**
  - **ScrollHeader:** a clear header whose words were dark (Saltline's) vanished over a dark opening. It now takes the
    tone of the section under it while it is clear, but only when its own words are dark; Northlight's header, already
    set light, is left alone.
  - **Northlight's opening:** its writer wrapped the Showreel's words in a full-screen block of its own, which pushed
    the reel's "Watch the film" button off the first screen. The kit doc now says a Showreel's children are only its
    words, and a Studio change request fixed the site.
