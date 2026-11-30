export interface LoadedImage {
  /** Normalised raster source (never larger than MAX_DIMENSION). */
  source: HTMLCanvasElement;
  width: number;
  height: number;
  name: string;
  /** Original file, kept so projects can be saved with their image. */
  blob: Blob | null;
  kind: 'upload' | 'demo';
  demoId?: string;
}

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_DIMENSION = 1600;
export const ACCEPT_ATTR = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif,image/bmp';

export class ImageLoadError extends Error {}

function isImageType(type: string, name: string): boolean {
  if (type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(name);
}

function loadViaElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageLoadError('This file could not be decoded as an image.'));
    };
    img.src = url;
  });
}

/** Draws any image source into a canvas no larger than `max` on its long edge. */
export function rasterize(
  src: CanvasImageSource,
  srcW: number,
  srcH: number,
  max = MAX_DIMENSION,
): HTMLCanvasElement {
  const ratio = Math.min(1, max / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * ratio));
  const h = Math.max(1, Math.round(srcH * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageLoadError('Canvas is not available in this browser.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  return canvas;
}

export async function loadImageFile(file: Blob, name = 'image'): Promise<LoadedImage> {
  const fileName = (file as File).name ?? name;
  if (!isImageType(file.type, fileName)) {
    throw new ImageLoadError('That file is not an image. Try a PNG, JPG, WebP, GIF or SVG.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new ImageLoadError(`Images up to ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB are supported.`);
  }
  if (file.size === 0) throw new ImageLoadError('This file is empty.');

  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(fileName);
  let source: CanvasImageSource;
  let w: number;
  let h: number;
  let bitmap: ImageBitmap | null = null;

  if (!isSvg && typeof createImageBitmap === 'function') {
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      bitmap = null;
    }
  }
  if (bitmap) {
    source = bitmap;
    w = bitmap.width;
    h = bitmap.height;
  } else {
    const img = await loadViaElement(file);
    w = img.naturalWidth || (isSvg ? 1024 : 0);
    h = img.naturalHeight || (isSvg ? 1024 : 0);
    source = img;
  }
  if (!w || !h) throw new ImageLoadError('This image has no size.');

  // SVGs are rasterised at a generous size so edges stay crisp.
  const max = isSvg ? MAX_DIMENSION : Math.min(MAX_DIMENSION, Math.max(w, h));
  const scaleUp = isSvg ? MAX_DIMENSION / Math.max(w, h) : 1;
  const canvas = rasterize(source, w * scaleUp, h * scaleUp, max);
  bitmap?.close();

  return {
    source: canvas,
    width: canvas.width,
    height: canvas.height,
    name: fileName.replace(/\.[^.]+$/, '') || 'image',
    blob: file,
    kind: 'upload',
  };
}

/** Builds a small JPEG/PNG thumbnail from any canvas. */
export function makeThumbnail(source: HTMLCanvasElement, size = 240): Promise<Blob | null> {
  const ratio = Math.min(1, size / Math.max(source.width, source.height));
  const c = rasterize(source, source.width, source.height, Math.max(source.width, source.height) * ratio);
  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'));
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the image.'))), type, quality),
  );
}
