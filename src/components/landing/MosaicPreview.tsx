import { useEffect, useRef } from 'react';
import type { LoadedImage } from '../../image/loadImage';
import { sampleImage } from '../../image/sampler';

interface MosaicPreviewProps {
  image: LoadedImage;
  pitch: number;
  label: string;
  detail: string;
  background?: string;
}

const W = 360;
const H = 240;

/** A static reconstruction at one density, drawn once with fillRect. */
export function MosaicPreview({ image, pitch, label, detail, background = '#090b11' }: MosaicPreviewProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const t = sampleImage(image.source, image.width, image.height, {
      canvasWidth: W,
      canvasHeight: H,
      spacing: pitch,
      maxParticles: 120_000,
      brightnessThreshold: 0,
      alphaThreshold: 0.1,
      fit: 'cover',
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      padding: 0,
    });
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, c.width, c.height);
    const gap = pitch >= 8 ? 1 : 0;
    for (let i = 0; i < t.count; i++) {
      // Snap both edges to device pixels so neighbouring squares never seam.
      const x0 = Math.round((t.x[i] - t.spacing / 2) * dpr);
      const y0 = Math.round((t.y[i] - t.spacing / 2) * dpr);
      const x1 = Math.round((t.x[i] + t.spacing / 2) * dpr) - gap;
      const y1 = Math.round((t.y[i] + t.spacing / 2) * dpr) - gap;
      ctx.fillStyle = `rgb(${t.r[i]},${t.g[i]},${t.b[i]})`;
      ctx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    }
    if (countRef.current) countRef.current.textContent = `${t.cols} × ${t.rows} · ${t.count.toLocaleString()} pixels`;
  }, [image, pitch, background]);

  return (
    <figure className="mosaic">
      <canvas ref={ref} style={{ width: '100%', aspectRatio: `${W} / ${H}` }} role="img" aria-label={`${label}: ${image.name}`} />
      <figcaption>
        <strong>{label}</strong>
        <span>{detail}</span>
        <span className="mono" ref={countRef} />
      </figcaption>
    </figure>
  );
}
