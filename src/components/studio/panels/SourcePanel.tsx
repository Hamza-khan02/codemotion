import { useMemo } from 'react';
import { ImagePlus, LoaderCircle, Lock, Upload } from 'lucide-react';
import { Button } from '../../ui/Button';
import { DEMOS, demoThumbnail } from '../../../data/demos';
import { useStudio } from '../StudioContext';

function thumbOf(source: HTMLCanvasElement): string {
  const size = 104;
  const c = document.createElement('canvas');
  const r = Math.min(size / source.width, size / source.height);
  c.width = Math.max(1, Math.round(source.width * r));
  c.height = Math.max(1, Math.round(source.height * r));
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

export function SourcePanel() {
  const { image, imageLoading, openFilePicker, loadDemo, status, engine, dragOver } = useStudio();
  const thumb = useMemo(() => (image ? thumbOf(image.source) : ''), [image]);
  const targets = engine?.getTargets() ?? null;
  const grid = status?.grid ?? null;
  // How many source pixels each reconstructed square averages.
  const block = targets && targets.count > 0 ? (targets.spacing * targets.sourceWidth) / targets.bounds.width : 0;

  return (
    <>
      <div className="panel__pad">
        <button
          type="button"
          className={`dropzone${dragOver ? ' is-over' : ''}`}
          onClick={openFilePicker}
          aria-label="Upload a photo"
          style={{ width: '100%' }}
        >
          <span className="dropzone__icon" aria-hidden>
            {imageLoading ? <LoaderCircle size={20} className="spin" /> : <Upload size={20} />}
          </span>
          <strong>{image ? 'Replace photo' : 'Upload a photo'}</strong>
          <p>
            Drop an image anywhere, paste with <span className="mono">Ctrl+V</span>, or click to browse.
            <br />
            PNG, JPG, WebP, GIF, SVG · up to 25 MB
          </p>
        </button>
      </div>

      {image && (
        <div className="panel__pad">
          <span className="panel__label">Current image</span>
          <div className="current-image">
            {thumb && <img className="current-image__thumb" src={thumb} alt="" />}
            <div className="current-image__meta">
              <div className="current-image__name" title={image.name}>
                {image.name}
              </div>
              <div className="current-image__dims">
                {image.width} × {image.height} px · {image.kind === 'demo' ? 'sample' : 'your photo'}
              </div>
            </div>
          </div>
          {grid && (
            <div className="stat-grid" style={{ marginTop: 8 }}>
              <div className="stat">
                <span className="stat__label">Pixels</span>
                <span className="stat__value">{status?.particleCount.toLocaleString()}</span>
              </div>
              <div className="stat">
                <span className="stat__label">Grid</span>
                <span className="stat__value">
                  {grid.cols}×{grid.rows}
                </span>
              </div>
              <div className="stat">
                <span className="stat__label">Cell</span>
                <span className="stat__value">{block >= 1 ? `${block.toFixed(1)} px` : '<1 px'}</span>
              </div>
            </div>
          )}
          {grid && (
            <p className="field__hint" style={{ marginTop: 8 }}>
              Each square is the average colour of a {block >= 1 ? `${block.toFixed(1)} × ${block.toFixed(1)}` : 'sub-pixel'} block of the
              original image. Raise <b>Pixel Density</b> for a more detailed reconstruction.
            </p>
          )}
        </div>
      )}

      <div className="panel__pad">
        <span className="panel__label">Sample images</span>
        <div className="samples">
          {DEMOS.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`sample${image?.demoId === d.id ? ' is-active' : ''}`}
              onClick={() => loadDemo(d.id)}
              title={d.description}
            >
              <img src={demoThumbnail(d.id)} alt="" />
              <span>{d.name}</span>
            </button>
          ))}
        </div>
        <p className="field__hint" style={{ marginTop: 10 }}>
          Samples are painted in code so the app ships without assets. Your own photo shows the reconstruction best.
        </p>
      </div>

      <div className="panel__pad">
        <div className="note">
          <Lock size={14} aria-hidden />
          <span>Your photo never leaves this device. Sampling, rendering and export all run locally in your browser.</span>
        </div>
        {!image && (
          <Button variant="glow" block icon={ImagePlus} onClick={openFilePicker} style={{ marginTop: 12 }}>
            Choose a photo
          </Button>
        )}
      </div>
    </>
  );
}
