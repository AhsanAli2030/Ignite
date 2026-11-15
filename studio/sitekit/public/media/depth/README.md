# Depth samples

The kit gallery's prepared photos (`/kit/depth`), made by Studio's picture studio
(`studio/builder/src/site/picture-studio.ts`): each photo, its subject cut out (`subject.webp`), the photo with the
subject removed and filled (`back.webp`) and its depth planes, far to near (`bands/<n>.webp`).

| Key | Photo (Unsplash licence: free to use and change) |
|---|---|
| portrait | unsplash:1517841905240-472988babdf9 |
| headphones | unsplash:1505740420928-5e560c06d30e |
| forest | unsplash:1441974231531-c6227db76b6e |
| valley | unsplash:1470071459604-3b5ec3a7fe05 |

Made with two open models, run on the CPU through transformers.js (Apache-2.0):
- BiRefNet lite (`onnx-community/BiRefNet_lite-ONNX`, MIT), for the cut-out;
- Depth Anything V2 Small (`onnx-community/depth-anything-v2-small`, Apache-2.0), for the depth. Its Base, Large and
  Giant sizes are CC BY-NC 4.0 and are never used.

The models' parts and turns (`../models/<key>/cut`, `../models/shoe/turn`) are rendered from the kit's sample models by
`model-studio.ts` (`renderCut`, `renderTurn`); their licences are in `src/site/models.ts`.
