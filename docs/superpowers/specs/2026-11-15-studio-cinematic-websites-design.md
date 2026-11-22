# Studio: cinematic websites (background video, layered parallax, scroll-played video)

Date: 2026-11-15. Status: implemented behind an explicit opt-in.

> **Who chooses: superseded by `2026-11-19-studio-one-website-kit-design.md`.** There is one kit and no cards: Studio
> chooses film, depth and live 3D from the organisation's needs, and the person's own words win. The pieces, checks
> and media described here stand.

## What and why

A person making a website in Studio can ask for a **cinematic** site: it opens on a moving picture (a background clip, or
pictures layered in depth), and has one or two more moving moments on the way down (a full-width clip band, a section
whose clip the scroll plays). Photographs come from Unsplash by id; clips come from **Pixabay** by search (Pexels paused
new API keys in November 2026; an existing Pexels key still works), and are prepared into the site itself with ffmpeg,
so nothing is hot-linked.

**Strictly opt-in.** The person presses *Make it cinematic* on the interview (or later undoes it). Nothing else turns it
on: the interviewer's patches to `cinematic` are dropped, and Explore keeps the stored value. With it off, every prompt,
tool, design-library match and check is exactly as before.

## The flag

`siteBriefSchema.cinematic: boolean` (default `false`, `studio/shared/src/site/brief.ts`). Set by
`studio/web/src/components/studio/site/cinematic.tsx` (a `PATCH /brief` with `{ path: 'cinematic' }`), shown on the
interview above the answer box and as a line under Motion on the Brief page.

## What changes when it is on (and only then)

| Stage | Cinematic only |
|---|---|
| Plan: content agent | `find_videos(query)` (shows each clip's first frame, id `pixabay:<n>`) and `choose_video(key, clip, alt, scroll?)`; prompt `plan-content-cinematic.md` |
| Plan: checks | `video:<key>` media and the moves `video`, `video-band`, `parallax-layers`, `scroll-video` (`CINEMATIC_EFFECTS`, never in a family's moves) are allowed; `cinematicProblems` in `plan-run.ts`: clips chosen, one clip per video section, 2–4 layers, ≤2 moving sections a page, one scroll-video a site and never first |
| Plan: design | Library offers only designs saved from cinematic sites (`card.cinematic`), and never offers them to other sites; the inventor gets `plan-family-cinematic.md` and must keep pictures; look and composer get `plan-look-cinematic.md`, `plan-compose-cinematic.md`; a moving section is never a ready-made block, and may sit on the ink tone whatever the family's tones |
| Kit reference | `KIT.md` + `KIT-CINEMATIC.md` (`kitDoc(brief)` in `common.ts`) for the look agent, inventor, writers, fixers and change agent |
| Checker | `loadCheckContext(assets, clipKeys)`: the four pieces exist only with clip keys; `video:` literals must be chosen clips; a raw `<video>` is refused |
| Build | `syncVideos` copies `site-specs/<slug>/videos/<key>/` to `public/media/video/<key>/` and writes `src/site/videos.ts` (empty on every other site) |

## Clips (`studio/builder/src/site/video-source.ts`)

- Search: `GET pixabay.com/api/videos/` (`video_type=film`, safesearch), landscape by default (or portrait), ≥5 s, the
  sharpest file ≤1920 px. Searches are cached for 24 hours (`studio-data/video-cache/searches/`), as Pixabay asks. Key:
  `PIXABAY_API_KEY` in `studio/api/.env` (free with an account, shown on pixabay.com/api/docs), passed to site jobs by
  `site-worker.ts`; `PEXELS_API_KEY` is the fallback. Without either, the content agent is told to make the moving
  moments from photographs (`parallax-layers`). Try a key: `bun studio/builder/src/site/video-source.ts --search "surf"`.
- Prepare (on `choose_video`, in the background; the Plan's `done` waits): download once to
  `studio-data/video-cache/<provider>-<id>/`, then ffmpeg makes `clip.mp4` (1080p H.264, CRF 25, muted, `+faststart`, ≤12 s,
  re-made at CRF 30 if over 4.5 MB), `mobile.mp4` (960 px), `poster.jpg`, and for the scroll `scrub.mp4` (1280 px, every
  frame a keyframe, ≤8 s). Recorded in `site-specs/<slug>/videos.json` (`siteVideoSchema`). Clips no page uses are
  dropped when the Plan passes.
- The Plan page shows a clip by its poster: `GET /studio/projects/:slug/site/videos/:key/poster`.

## Kit pieces (`studio/sitekit/src/kit`)

- `BackgroundVideo`: poster in the server HTML; the `<video>` mounts only with JS, without reduced motion or Save-Data,
  plays only on screen, a smaller file on phones, fades in once playing. `.kit-video-scrim` veils (`soft`, `strong`,
  `bottom`) in the tone's own colour, never fully clear.
- The **cinema tone** (`data-tone="cinema"`, `Section tone="cinema"`): the darker of the site's canvas and ink behind
  a clip, the lighter on it, whichever way the palette runs (tokens.css writes `--cine-dark`/`--cine-light` for the
  light palette and the dark one). Every cinematic piece sits on it; the ink tone is light on a dark-canvas site.
- `VideoBand`: a whole section on a clip, cinema tone, words in a Container; `height="screen" priority` is the hero.
- `ParallaxLayers`: 2–4 layers (photo or clip), each translating by its own depth as the section scrolls away
  (transforms only), the backdrop easing in; still under reduced motion and without JS.
- `ScrollVideo`: pinned, the scroll sets `currentTime` (once a frame) while captions change; without JS or with
  reduced motion, the poster with every caption stacked.
- Gallery `/kit/cinematic` (one ink run, the sample clip drawn by ffmpeg: `video-source.ts --sample`), measured on its
  own so the standard run is unchanged: `bun run kit:fit --pages /kit/cinematic` (every look, desktop and phone, still,
  no-JS and motion). Passed with nothing left over on 2026-11-15 (6 looks, 36 visits).

## Not done (next)

- The person's own clips as uploads (MP4/MOV sniffing, size cap, the same encoder): `prepareVideo` already takes a file.
- Ready-made hero blocks (`VideoHero`, `ParallaxHero`) in the block catalog: today writers compose the pieces.
- Seeded cinematic designs: the library fills with them from cinematic sites that build cleanly.
