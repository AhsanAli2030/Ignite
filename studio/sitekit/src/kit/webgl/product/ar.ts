'use client';

/**
 * A USDZ of a site's model for AR Quick Look on an iPhone or iPad, made in the browser (as <model-viewer> does) the first
 * time the visitor asks: the GLB loaded, exported, kept as a blob URL. Sheen and glass don't carry into USDZ.
 */
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';

const made = new Map<string, Promise<string>>();

export function usdzFor(glb: string): Promise<string> {
  let p = made.get(glb);
  if (!p) {
    p = (async () => {
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(glb);
      const data = await new USDZExporter().parseAsync(gltf.scene, { quickLookCompatible: true });
      return URL.createObjectURL(new Blob([data as BlobPart], { type: 'model/vnd.usdz+zip' }));
    })();
    made.set(glb, p);
  }
  return p;
}
