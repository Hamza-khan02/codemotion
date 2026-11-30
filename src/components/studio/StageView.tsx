import { forwardRef, useEffect, useState, type RefObject } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bomb, ImagePlus, LoaderCircle, Minimize, RotateCcw, ScanSearch, Upload } from 'lucide-react';
import type { PixelInfo } from '../../types';
import { STAGE_LABELS } from '../../types';
import { useSettings } from '../../state/store';
import { toHex } from '../../engine/color';
import { DEMOS, demoThumbnail } from '../../data/demos';
import { IconButton } from '../ui/Button';
import { Button } from '../ui/Button';
import { CodeOverlay } from '../code/CodeOverlay';
import { useStudio } from './StudioContext';
import { formatClock } from './Toolbar';
import { MODE_INFO } from './inspector/InteractTab';

interface StageViewProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  cinema: boolean;
  onExitCinema: () => void;
}

export const StageView = forwardRef<HTMLDivElement, StageViewProps>(function StageView({ canvasRef, cinema, onExitCinema }, ref) {
  const { settings, update } = useSettings();
  const { engine, audio, status, image, imageLoading, openFilePicker, loadDemo, recording, showStats, dragOver } = useStudio();
  const [hover, setHover] = useState<PixelInfo | null>(null);
  const [stageWidth, setStageWidth] = useState(1000);
  const ia = settings.interaction;
  const cinematic = settings.mode === 'cinematic';

  useEffect(() => {
    if (!engine) return;
    return engine.on('hover', setHover);
  }, [engine]);

  useEffect(() => {
    if (!engine) return;
    setStageWidth(engine.renderer.cssWidth);
    return engine.on('sampled', () => setStageWidth(engine.renderer.cssWidth));
  }, [engine]);

  const d = status?.director;
  const isRecording = recording.status === 'recording' || recording.status === 'stopping';

  return (
    <div className="stage" ref={ref}>
      <canvas
        ref={canvasRef}
        className={`stage__canvas${ia.mode === 'lens' ? ' is-lens' : ''}`}
        role="img"
        aria-label={image ? `Pixel reconstruction of ${image.name}` : 'Empty canvas — load a photo to begin'}
      />

      {image && (
        <div className="stage__hud">
          <div className="stage__hud-group">
            {cinematic && d ? (
              <span className="chip">
                <span className="chip__dot" style={d.playing ? undefined : { background: 'var(--text-2)', boxShadow: 'none' }} />
                {STAGE_LABELS[d.stage]}
                <span className="chip__progress" aria-hidden>
                  <i style={{ width: `${Math.round(d.stageProgress * 100)}%` }} />
                </span>
              </span>
            ) : (
              <span className="chip">
                <span className="chip__dot" />
                Playground · {MODE_INFO.find((m) => m.id === ia.mode)?.label}
              </span>
            )}
            {isRecording && (
              <span className="chip chip--rec">
                <span className="chip__dot" />
                REC <span className="mono">{formatClock(recording.elapsed)}</span>
              </span>
            )}
          </div>
          <div className="stage__hud-group">
            {showStats && status && status.grid && (
              <span className="chip mono" title="Frames per second · pixels · sampling grid">
                {status.fps} fps · {status.particleCount.toLocaleString()} px · {status.grid.cols}×{status.grid.rows}
              </span>
            )}
            {cinema && (
              <button type="button" className="chip" onClick={onExitCinema}>
                <Minimize size={12} aria-hidden /> Exit · Esc
              </button>
            )}
          </div>
        </div>
      )}

      {image && <CodeOverlay engine={engine} settings={settings} onType={() => audio.typing()} />}

      {hover && ia.inspector && (
        <div
          className={`pixel-tip${hover.x > stageWidth - 230 ? ' is-flipped' : ''}`}
          style={{ left: hover.x, top: hover.y }}
          aria-live="polite"
        >
          <span className="pixel-tip__swatch" style={{ background: `rgb(${hover.display.join(',')})` }} />
          <span className="pixel-tip__lines">
            <strong>{toHex(hover.source[0], hover.source[1], hover.source[2])}</strong>
            <span>
              image ({hover.sourceX}, {hover.sourceY})
            </span>
            <span>
              cell {hover.col}, {hover.row}
            </span>
          </span>
        </div>
      )}

      {image && !cinema && (
        <div className="stage__dock" role="toolbar" aria-label="Pointer mode">
          {MODE_INFO.map((m, i) => (
            <IconButton
              key={m.id}
              icon={m.icon}
              label={`${m.label} — ${m.hint}`}
              shortcut={String(i + 1)}
              active={ia.mode === m.id}
              size="sm"
              tip="top"
              onClick={() => update('interaction', { mode: m.id })}
            />
          ))}
          <span className="stage__dock-sep" />
          <IconButton
            icon={ScanSearch}
            label="Pixel inspector"
            shortcut="I"
            active={ia.inspector}
            size="sm"
            tip="top"
            onClick={() => update('interaction', { inspector: !ia.inspector })}
          />
          <IconButton icon={Bomb} label="Explode" shortcut="E" size="sm" tip="top" onClick={() => engine?.explodeCenter()} />
          <IconButton icon={RotateCcw} label="Restore every pixel" shortcut="X" size="sm" tip="top" onClick={() => engine?.restoreAll()} />
        </div>
      )}

      <AnimatePresence>
        {!image && !imageLoading && (
          <motion.div
            className="stage__empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <div className={`empty-card${dragOver ? ' is-over' : ''}`}>
              <span className="empty-card__icon" aria-hidden>
                <ImagePlus size={26} />
              </span>
              <h2>Drop a photo to reconstruct it</h2>
              <p>
                CODEMOTION reads every pixel of your image and rebuilds the exact photograph from thousands of tiny squares —
                entirely on this device.
              </p>
              <Button variant="primary" size="lg" icon={Upload} onClick={openFilePicker}>
                Choose a photo
              </Button>
              <div className="empty-card__samples">
                <span>or try a sample</span>
                {DEMOS.map((demo) => (
                  <button key={demo.id} type="button" onClick={() => loadDemo(demo.id)}>
                    <img src={demoThumbnail(demo.id, 64)} alt="" />
                    {demo.name}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {imageLoading && (
        <div className="stage__loading chip" role="status">
          <LoaderCircle size={14} className="spin" aria-hidden /> Reading image…
        </div>
      )}

      {dragOver && image && (
        <div className="drop-veil">
          <div>
            <Upload size={30} />
            Drop to reconstruct this image
          </div>
        </div>
      )}
    </div>
  );
});
