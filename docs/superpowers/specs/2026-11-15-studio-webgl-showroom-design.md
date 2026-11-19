# Studio 3D WebGL: the showroom

Date: 2026-11-15. Status: implemented. Extends the 3D WebGL style (`2026-11-15-studio-website-styles-design.md`). Like
that style it is opt-in: a site gets the showroom only when the person picks the **3D WebGL** card on the interview, and
nothing changes for standard, cinematic or 3D parallax sites.

> **Who chooses: superseded by `2026-11-19-studio-one-website-kit-design.md`.** There is one kit and no cards: Studio
> chooses film, depth and live 3D from the organisation's needs, and the person's own words win. The pieces, checks
> and media described here stand.

## Why
The first WebGL style drew scenes and turned a model with the scroll, but the visitor couldn't touch anything. A
business that sells objects (shoes, furniture, cameras) wants what the best 3D product sites do:
- the product in your hands: drag, pinch, views, features you can click;
- every product, and every colourway, shown in 3D;
- materials and colours you can change, and close-ups of the materials;
- guided tours and exploded views.

## How a model becomes a product

| Step | Where | What |
|---|---|---|
| Find | `model-source.ts searchModels` | The person's own uploads first, then a curated Khronos set (`khronos-models.ts`), Poly Haven, and Sketchfab when the operator has a token (`remote-models.ts`) |
| Make | `model-source.ts prepareModel` | `gltf-transform optimize` with meshopt and WebP, **without** palette merging or joining named meshes, so parts stay paintable and separable. Budget 2.5 MB; simplified past 150k triangles |
| Look | `model-studio.ts` + `model-studio-page.ts` | Headless Chrome (SwiftShader) runs the kit's own `three` and `product/core.ts`. It lists the materials, meshes, variants and size, and renders five fixed views and the poster |
| Describe | `model-details.ts` | The Plan names parts (material → "upper"), sets looks (a KHR variant, or parts painted with a colour and a finish) and pins hotspots by picking a point on a gridded view. The studio raycasts each pick to a surface point and normal, and snaps a near miss onto thin parts |
| Ship | `scaffold.ts syncModels` | `src/site/models.ts` carries `parts`, `variants`, `looks`, `hotspots` and `meshes`. Credit lines go to `credits.ts`, and the finish detail maps are copied, only on sites with models |

Because the builder renders with the same code and the same framing (`FOV`, `frameDistance`, the view directions), the
poster is the piece's first frame, and a hotspot picked on a render lands on the same point live.

### Sources and licences
- **Khronos:** curated, each checked from its `metadata.json`.
  - In: `MaterialsVariantsShoe` (CC BY, Shopify) and the Wayfair sofas, chairs and lamps, plus BoomBox, Lantern, WaterBottle, ToyCar and CommercialRefrigerator.
  - Out: models carrying Khronos, DGG or UX3D logo trademarks, and DamagedHelmet (an NC original).
- **Uploads:** `.glb` only, ≤ 40 MB, eight a site, checked by the GLB header. Stored in `site-specs/<slug>/own-models/`; API at `POST/DELETE :slug/site/own-models`. The interview shows the uploader only once 3D WebGL is chosen.
- **Sketchfab:** `SKETCHFAB_API_TOKEN` is the operator's own token, because Sketchfab's terms want downloads made with the downloader's own account. Only CC0 and CC BY models are offered (not NC, and not ND, since sites recolour models), each credited with its author.
- **AI:** `MESHY_API_KEY` turns on `model_from_photo`, which uses Meshy image-to-3D on one of the person's own photos. It takes 1–3 min and costs roughly $0.30–0.60.
- **Finishes:** 512 px detail normal maps from ambientCG (CC0) in `sitekit/public/media/finishes/`.

## The kit (`studio/sitekit/src/kit/webgl`)

**Shared runtime**
- `product/core.ts`: normalise, list materials, view maths, KHR variants, painting with finishes, explode vectors.
- `product/control.ts`: the state shared between page and canvas without re-rendering: yaw, pitch, zoom, focus, look, explode, pointer.
- `product/gestures.ts`:
  - drag and flick turn the product; on touch, `touch-action: pan-y` keeps vertical swipes scrolling the page;
  - pinch, or ctrl + wheel, zooms; a plain wheel always scrolls;
  - keys turn and zoom it.
- `product/stage.tsx`:
  - Lightformer rigs: studio, warm, cool, neon, daylight;
  - floors: shadow, plinth, mirror;
  - the orbit camera, which turns on its own after a pause unless still, and comes round to a hotspot it is sent to;
  - hotspot projection.
- `product/canvas.tsx`: a single product, in the modes viewer, hero, tour or explode. Bloom only on desktops that keep up, and dropped by `PerformanceMonitor`.
- `product/multi.tsx`: many products on **one** WebGL context.
  - `cards`: each card's scene drawn into its own rectangle, measured every frame, so nothing lags the scroll;
  - `ring`: the carousel;
  - `row`: the shelf.
- `product/ui.tsx`: real DOM controls (swatches, view chips, toolbar, hotspot dots, feature list, AR button). `GlMount.tsx` is GlLayer's general form.
- **Reduced motion:** interactive pieces still draw, but nothing moves unless the visitor moves it, and view changes snap.
- **Without WebGL or JS:** the poster, plus the features, colourways and specs as real text.

**Pieces and effect ids**
| Effect | Piece | Notes |
|---|---|---|
| `product-hero` | `ProductHero` | Drops in, leans to the pointer, spins when grabbed; first section only |
| `product-viewer` | `ProductViewer` | Drag and zoom, views, hotspots with cards, swatches, full screen, AR (Scene Viewer / Quick Look via USDZExporter) |
| `model-lineup` | `ProductLineup` | grid, carousel or shelf; `Inspector` dialog to hold any one |
| `model-configure` | `Configurator3D` | Parts × colours × finishes, build name, `#build=` share link, reset |
| `model-tour` | `ModelTour` | Pinned; the camera visits each hotspot as its words show; once a site |
| `model-explode` | `ExplodedView` | Pinned; parts move out from the parts' centroid; a button too; once a site; ≥3 meshes |
| `model-compare` | `Compare3D` | 2–3 products turned together, specs aligned |
| `material-study` | `MaterialStudy` | Finish samples that sway and are lit by the pointer |
| `scene-3d` | `Scene3D` | Every preset leans to the pointer; new: pedestal, liquid, crystal |

**Plan side**
- **Tools** (`plan-run.ts`, WebGL only): `find_models`, `choose_model`, `look_at_model`, `set_model_details`, and `model_from_photo` when a key is set.
- **Checks** (`webglProblems`):
  - one model for the single-model pieces;
  - `copy.items` counts, models and looks for lineups, comparisons and material studies;
  - a tour needs ≥2 hotspots, an exploded view ≥3 meshes, a configurator parts or looks;
  - `product-hero` comes first on its page;
  - at most three 3D sections a page;
  - a tour, an explode and a scroll scene are each once a site.
- **Models in use:** `modelRefs` counts the models named in `copy.items`, so an unused model is still dropped and a lineup's are kept.
- **Checker:** `STYLE_KIT.webgl` unlocks the new pieces on WebGL sites only.

## Verified (2026-11-15, replica)
- **Typecheck and self-test:** builder, API, web and kit typecheck. The checker self-test passes, 61 cases.
- **Gallery** (`/kit/webgl`), driven with SwiftShader WebGL:
  - the viewer: drag turns it, swatches change the look, a hotspot brings the camera round with its card showing;
  - the grid draws three cards on one canvas, and opening one puts it in the inspector dialog;
  - the carousel moves on, and the configurator builds "Clay suede body";
  - compare turns all the items together, and the tour steps through its stops;
  - the explode separates the parts, and the material samples take their finishes;
  - on a phone, a sideways swipe turns the product without scrolling, and a vertical swipe scrolls.
- **Model studio:** prepares the Khronos shoe (7.8 MB → 0.55 MB) and the sofa, camera, watch, lamp and boombox in 5–11 s each. Variants, masks and hotspot resolve all work.
- `kit:fit --pages /kit/webgl`: everything fits (12 looks, desktop and phone, still/no-JS/motion; all 13 planted misfits caught).
- Three showroom sites built end to end by the replica Studio from interview briefs (plan → build → live), every model
  set up by the Plan agent (parts, looks, hotspots):
  - **Stride Lab** (running shoe): ProductHero, a carousel of colourways, ModelTour, ProductViewer, Configurator3D,
    MaterialStudy; its steel bottle is the person's own uploaded .glb (`upload:own1`).
  - **Velvet & Oak** (furniture): ProductHero, ProductLineup, MaterialStudy, Configurator3D, Compare3D; Khronos sofa and
    chair variants, Poly Haven and Khronos lamps.
  - **Tick & Shutter** (watches and cameras): ProductHero, lineups, ExplodedView, ModelTour, Compare3D; Poly Haven
    cameras and watches.
  On the live pages drag turns, swatches change looks, hotspots bring the camera round, the tour steps through its stops.
- Fixes from those builds: a ProductHero given no words is the stage alone, filling its box (a writer had boxed it);
  a heading broken mid-word on Velvet & Oak, fixed by a Studio change request.
- Not run live: Sketchfab and Meshy (they need the operator's token or key); iOS Quick Look AR (needs a device).
