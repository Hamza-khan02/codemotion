import { useRef, useState } from 'react';
import { Download, FileJson, FileUp, Film, Image as ImageIcon, Info, Square, Video } from 'lucide-react';
import { useSettings } from '../../../state/store';
import { Modal } from '../../ui/Modal';
import { Button } from '../../ui/Button';
import { Segmented, Toggle } from '../../ui/Controls';
import { useToast } from '../../ui/Toast';
import { downloadBlob, formatBytes, slugify, timestamp } from '../../../export/download';
import { parseProjectFile, serializeProject } from '../../../export/projectFile';
import { CanvasRecorder } from '../../../export/recorder';
import { useStudio, type ExportTab } from '../StudioContext';
import { formatClock } from '../Toolbar';

interface ExportModalProps {
  open: boolean;
  tab: ExportTab;
  onTab: (tab: ExportTab) => void;
  onClose: () => void;
}

type Quality = 'standard' | 'high' | 'max';
const BITRATE: Record<Quality, number> = { standard: 5_000_000, high: 10_000_000, max: 20_000_000 };

export function ExportModal({ open, tab, onTab, onClose }: ExportModalProps) {
  const { settings, replace } = useSettings();
  const { engine, project, recording, startRecording, stopRecording, openModal, image } = useStudio();
  const toast = useToast();

  const [frame, setFrame] = useState<'final' | 'current'>('final');
  const [scale, setScale] = useState<'1' | '2' | '3' | '4'>('2');
  const [bg, setBg] = useState<'canvas' | 'transparent'>('canvas');
  const [glow, setGlow] = useState(true);
  const [caption, setCaption] = useState(false);
  const [busy, setBusy] = useState(false);

  const [fullCycle, setFullCycle] = useState(true);
  const [fps, setFps] = useState<'30' | '60'>('60');
  const [quality, setQuality] = useState<Quality>('high');
  const [withAudio, setWithAudio] = useState(true);
  const importRef = useRef<HTMLInputElement>(null);

  const size = engine ? engine.exportSize(Number(scale)) : { width: 0, height: 0 };
  const capped = engine ? Number(scale) > engine.maxExportScale() : false;
  const recSupported = CanvasRecorder.isSupported();
  const isRecording = recording.status === 'recording' || recording.status === 'stopping';
  const c = settings.cinematic;
  const cycle = c.initDuration + c.appearDuration + c.formationDuration + c.holdDuration + c.disintegrationDuration;
  const audioOn = settings.audio.enabled && !settings.audio.muted;

  const exportPng = async () => {
    if (!engine) return;
    setBusy(true);
    try {
      const blob = await engine.exportPNG({
        scale: Number(scale),
        background: bg,
        includeGlow: glow,
        frame,
        includeMessages: caption,
      });
      downloadBlob(blob, `codemotion-${slugify(project.name)}-${timestamp()}.png`);
      toast({ title: 'PNG exported', description: `${size.width} × ${size.height} · ${formatBytes(blob.size)}`, tone: 'success' });
    } catch (err) {
      toast({ title: 'Export failed', description: err instanceof Error ? err.message : String(err), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export"
      description="Everything is rendered on this device — nothing is uploaded."
      icon={Download}
      width={540}
    >
      <div className="export-tabs">
        <Segmented<ExportTab>
          value={tab}
          onChange={onTab}
          options={[
            { value: 'image', label: 'Image', icon: ImageIcon },
            { value: 'video', label: 'Video', icon: Film },
            { value: 'project', label: 'Settings', icon: FileJson },
          ]}
        />
      </div>

      {tab === 'image' && (
        <div className="export-grid">
          <Segmented<'final' | 'current'>
            label="Frame"
            value={frame}
            onChange={setFrame}
            options={[
              { value: 'final', label: 'Finished reconstruction' },
              { value: 'current', label: 'Current frame' },
            ]}
          />
          <Segmented<'1' | '2' | '3' | '4'>
            label="Resolution"
            value={scale}
            onChange={setScale}
            options={[
              { value: '1', label: '1×' },
              { value: '2', label: '2×' },
              { value: '3', label: '3×' },
              { value: '4', label: '4×' },
            ]}
          />
          <Segmented<'canvas' | 'transparent'>
            label="Background"
            value={bg}
            onChange={setBg}
            options={[
              { value: 'canvas', label: 'Canvas colour' },
              { value: 'transparent', label: 'Transparent' },
            ]}
          />
          <div>
            <Toggle label="Include glow" checked={glow} onChange={setGlow} disabled={!settings.particles.effects.glow} />
            <Toggle
              label="Include caption"
              description={c.finalMessage ? `“${c.finalMessage}”` : 'Set a reveal caption in Motion → Captions.'}
              checked={caption && !!c.finalMessage}
              disabled={!c.finalMessage}
              onChange={setCaption}
            />
          </div>
          <div className="export-summary">
            <span>
              PNG · <strong>{size.width} × {size.height}</strong>
              {capped && ' (capped)'}
            </span>
            <Button variant="primary" icon={Download} loading={busy} onClick={exportPng} disabled={!image}>
              Download PNG
            </Button>
          </div>
        </div>
      )}

      {tab === 'video' && (
        <div className="export-grid">
          {!recSupported && (
            <div className="note note--warn">
              <Info size={14} aria-hidden />
              <span>This browser cannot record a canvas. Chrome, Edge and Firefox support WebM recording.</span>
            </div>
          )}
          <Segmented<'cycle' | 'manual'>
            label="Length"
            value={fullCycle ? 'cycle' : 'manual'}
            onChange={(v) => setFullCycle(v === 'cycle')}
            options={[
              { value: 'cycle', label: `One full cycle (${cycle.toFixed(1)} s)` },
              { value: 'manual', label: 'Until I stop' },
            ]}
          />
          <Segmented<'30' | '60'>
            label="Frame rate"
            value={fps}
            onChange={setFps}
            options={[
              { value: '30', label: '30 fps' },
              { value: '60', label: '60 fps' },
            ]}
          />
          <Segmented<Quality>
            label="Quality"
            value={quality}
            onChange={setQuality}
            options={[
              { value: 'standard', label: 'Standard' },
              { value: 'high', label: 'High' },
              { value: 'max', label: 'Maximum' },
            ]}
          />
          <Toggle
            label="Record sound"
            description={audioOn ? 'Mixes the synthesised audio into the video.' : 'Enable sound in Controls → Audio first.'}
            checked={withAudio && audioOn}
            disabled={!audioOn}
            onChange={setWithAudio}
          />
          <p className="field__hint">
            The video is captured straight from the canvas at its on-screen size. The code terminal and studio controls are not included.
          </p>
          <div className="export-summary">
            <span>
              {isRecording ? (
                <>
                  Recording · <strong>{formatClock(recording.elapsed)}</strong>
                </>
              ) : (
                <>
                  WebM · <strong>{(BITRATE[quality] / 1_000_000).toFixed(0)} Mbps</strong>
                </>
              )}
            </span>
            {isRecording ? (
              <Button variant="danger" icon={Square} onClick={stopRecording}>
                Stop & save
              </Button>
            ) : (
              <Button
                variant="primary"
                icon={Video}
                disabled={!recSupported || !image}
                onClick={() => startRecording({ fullCycle, fps: Number(fps), bitrate: BITRATE[quality], audio: withAudio && audioOn })}
              >
                Start recording
              </Button>
            )}
          </div>
        </div>
      )}

      {tab === 'project' && (
        <div className="export-grid">
          <p className="field__hint">
            A settings file captures density, pixel style, colour, timing and interaction — but never your photo. Use{' '}
            <b>Save project</b> to keep the photo too (stored in this browser).
          </p>
          <div className="btn-row">
            <Button icon={Download} onClick={() => downloadBlob(serializeProject(settings), `${slugify(project.name)}.codemotion.json`)}>
              Export settings
            </Button>
            <Button icon={FileUp} onClick={() => importRef.current?.click()}>
              Import settings
            </Button>
          </div>
          <Button variant="glow" disabled={!image} onClick={() => openModal('save')}>
            Save project with photo…
          </Button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                replace(await parseProjectFile(f));
                toast({ title: 'Settings imported', description: 'Undo with Ctrl+Z.', tone: 'success' });
                onClose();
              } catch (err) {
                toast({ title: 'Could not import', description: err instanceof Error ? err.message : String(err), tone: 'error' });
              }
            }}
          />
        </div>
      )}
    </Modal>
  );
}
