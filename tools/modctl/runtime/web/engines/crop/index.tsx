'use client';

/**
 * The crop engine (react-easy-crop, MIT): a picture under a frame of the asked shape that can be dragged and zoomed
 * (pointer, pinch, wheel, and the arrow keys on the frame). It reports the chosen area in the picture's own pixels.
 */
import * as React from 'react';
import Cropper, { type Area } from 'react-easy-crop';

export interface CropEngineProps {
  src: string;
  aspect: number;
  round?: boolean;
  zoom: number;
  onZoom: (z: number) => void;
  onArea: (a: { x: number; y: number; width: number; height: number }) => void;
  label?: string;
}

export default function CropEngine({ src, aspect, round, zoom, onZoom, onArea, label }: CropEngineProps) {
  const [crop, setCrop] = React.useState({ x: 0, y: 0 });
  return (
    <div className="relative h-full w-full" aria-label={label}>
      <Cropper
        image={src}
        crop={crop}
        zoom={zoom}
        aspect={aspect}
        cropShape={round ? 'round' : 'rect'}
        showGrid={!round}
        onCropChange={setCrop}
        onZoomChange={onZoom}
        onCropComplete={(_: Area, px: Area) => onArea(px)}
        keyboardStep={8}
        style={{ containerStyle: { background: 'var(--muted)' }, cropAreaStyle: { border: '2px solid var(--background)', color: 'color-mix(in oklab, var(--foreground) 55%, transparent)' } }}
      />
    </div>
  );
}
