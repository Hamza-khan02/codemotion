import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Clapperboard,
  Download,
  Grid3x3,
  ImagePlus,
  Lock,
  MousePointer2,
  Palette,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import type { CodeLanguage, DensityPreset, StageId } from '../../types';
import { STAGE_HINTS, STAGE_LABELS, STAGE_ORDER } from '../../types';
import { Logo } from '../ui/Logo';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Controls';
import { useToast } from '../ui/Toast';
import { HeroCanvas, HERO_BG } from './HeroCanvas';
import { MosaicPreview } from './MosaicPreview';
import { CodeView } from '../code/CodeView';
import { loadDemo } from '../../data/demos';
import { buildCode, LANGUAGE_FILES, LANGUAGE_LABELS } from '../../data/codeSnippets';
import { ACCEPT_ATTR, loadImageFile, type LoadedImage } from '../../image/loadImage';
import { defaultProjectSettings } from '../../state/defaults';
import { saveSessionImage } from '../../storage/db';
import { useAnimationFrame } from '../../hooks';

const reveal = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] },
};

const FEATURES = [
  {
    icon: ScanLine,
    title: 'True-colour sampling',
    text: 'Pixel data comes straight from getImageData(). Every square is the averaged colour of its exact cell — no random colours, no placeholders.',
  },
  {
    icon: Grid3x3,
    title: 'Seamless pixel grid',
    text: 'Squares snap to the device pixel grid, so neighbours tile without seams. Push density up and the mosaic becomes the photograph.',
  },
  {
    icon: Clapperboard,
    title: 'Cinematic timeline',
    text: 'Read, scatter, reconstruct, reveal, disintegrate — with a scrubbable timeline, loopable cycles and synthesised sound.',
  },
  {
    icon: MousePointer2,
    title: 'Hands-on pixels',
    text: 'Repel, attract, magnify with a lens, freeze or explode individual pixels — and inspect any square’s source colour.',
  },
  {
    icon: Palette,
    title: 'Tone & palettes',
    text: 'Brightness, contrast and saturation, grayscale, or palettes mapped by luminance so the image stays recognisable.',
  },
  {
    icon: Download,
    title: 'Export & record',
    text: 'PNG up to 8K with transparent backgrounds, WebM video of a full cycle, and projects saved locally in your browser.',
  },
];

function useInView<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.1 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, inView];
}

function CodeShowcase() {
  const [lang, setLang] = useState<CodeLanguage>('typescript');
  const code = useMemo(() => buildCode(lang, defaultProjectSettings()), [lang]);
  const [typed, setTyped] = useState(0);
  const [ref, inView] = useInView<HTMLDivElement>();
  const holdRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTyped(0);
    holdRef.current = 0;
  }, [lang]);

  useAnimationFrame((dt) => {
    setTyped((t) => {
      if (t >= code.length) {
        holdRef.current += dt;
        if (holdRef.current > 4) {
          holdRef.current = 0;
          return 0;
        }
        return t;
      }
      return Math.min(code.length, t + dt * 90);
    });
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, inView);

  return (
    <div className="code-showcase" ref={ref}>
      <div className="code-showcase__copy">
        <span className="eyebrow">Under the hood</span>
        <h2>The same algorithm, in a few dozen lines.</h2>
        <p>
          Shrink the photo so each output pixel equals one grid cell, read it with <code>getImageData()</code>, and draw one square per
          cell. The studio exports this exact code — matched to your settings — in four languages.
        </p>
        <Segmented<CodeLanguage>
          size="sm"
          value={lang}
          onChange={setLang}
          options={(Object.keys(LANGUAGE_LABELS) as CodeLanguage[]).map((l) => ({ value: l, label: LANGUAGE_LABELS[l] }))}
        />
      </div>
      <div className="code-block code-showcase__code">
        <div className="code-block__bar">
          <span>{LANGUAGE_FILES[lang]}</span>
        </div>
        <div className="code-block__scroll" ref={scrollRef} style={{ maxHeight: 400, overflow: 'hidden' }}>
          <CodeView code={code} language={lang} typed={typed} showCursor />
        </div>
      </div>
    </div>
  );
}

export function Landing({ onOpenStudio }: { onOpenStudio: () => void }) {
  const toast = useToast();
  const sample = useMemo(() => loadDemo('sunset'), []);
  const [image, setImage] = useState<LoadedImage>(sample);
  const [density, setDensity] = useState<Exclude<DensityPreset, 'custom'>>('high');
  const [stage, setStage] = useState<StageId>('init');
  const fileRef = useRef<HTMLInputElement>(null);
  const userPhoto = image.kind === 'upload';

  const onFile = useCallback(
    async (file: File) => {
      try {
        const img = await loadImageFile(file);
        setImage(img);
        toast({ title: 'Reconstructing your photo', description: 'It never leaves this device.', tone: 'success' });
      } catch (err) {
        toast({ title: 'Could not load this image', description: err instanceof Error ? err.message : String(err), tone: 'error' });
      }
    },
    [toast],
  );

  const openInStudio = useCallback(async () => {
    if (userPhoto && image.blob) {
      try {
        localStorage.removeItem('codemotion:session:demo');
        await saveSessionImage({ blob: image.blob, name: image.name });
      } catch {
        /* the studio will simply open without it */
      }
    }
    onOpenStudio();
  }, [userPhoto, image, onOpenStudio]);

  return (
    <div className="landing">
      <header className="lnav">
        <div className="lnav__inner">
          <a href="/" className="lnav__brand" aria-label="CODEMOTION home" onClick={(e) => e.preventDefault()}>
            <Logo size={28} />
          </a>
          <nav className="lnav__links" aria-label="Sections">
            <a href="#how">How it works</a>
            <a href="#stages">Stages</a>
            <a href="#features">Features</a>
            <a href="#code">Code</a>
          </nav>
          <Button variant="primary" size="sm" iconRight={ArrowRight} onClick={onOpenStudio}>
            Open studio
          </Button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero__copy">
            <motion.span className="eyebrow" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
              <Sparkles size={13} aria-hidden /> Pixel-based image reconstruction
            </motion.span>
            <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.05 }}>
              Turn images
              <br />
              into <span className="grad">motion.</span>
            </motion.h1>
            <motion.p
              className="hero__lead"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.12 }}
            >
              CODEMOTION reads the real pixel data of your photo and rebuilds it from thousands of tiny squares — scattering them, flying
              them home and breaking them apart on a live canvas. Every square carries the true colour of its place in the image.
            </motion.p>
            <motion.div className="hero__ctas" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.2 }}>
              <Button variant="primary" size="lg" iconRight={ArrowRight} onClick={onOpenStudio}>
                Open the studio
              </Button>
              <Button variant="glow" size="lg" icon={ImagePlus} onClick={() => fileRef.current?.click()}>
                Try your photo
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPT_ATTR}
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void onFile(f);
                }}
              />
            </motion.div>
            <motion.ul className="hero__facts" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.35 }}>
              <li>
                <Lock size={13} aria-hidden /> Runs in your browser
              </li>
              <li>No uploads · no sign-up</li>
              <li>Up to {Math.round(defaultProjectSettings().particles.maxParticles / 1000)}k pixels</li>
            </motion.ul>
          </div>

          <motion.div
            className="hero-card"
            initial={{ opacity: 0, scale: 0.97, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            style={{ background: HERO_BG }}
          >
            <HeroCanvas image={image} density={density} onStage={setStage} onDropFile={(f) => void onFile(f)} />
            <div className="hero-card__top">
              <span className="chip">
                <span className="chip__dot" />
                {STAGE_LABELS[stage]}
              </span>
              <Segmented<Exclude<DensityPreset, 'custom'>>
                size="sm"
                value={density}
                onChange={setDensity}
                options={[
                  { value: 'low', label: 'Low' },
                  { value: 'medium', label: 'Med' },
                  { value: 'high', label: 'High' },
                  { value: 'ultra', label: 'Ultra' },
                ]}
              />
            </div>
            <div className="hero-card__bottom">
              {userPhoto ? (
                <>
                  <span className="hero-card__caption">
                    <b>{image.name}</b> · reconstructed locally
                  </span>
                  <Button size="sm" variant="primary" iconRight={ArrowRight} onClick={() => void openInStudio()}>
                    Open in studio
                  </Button>
                </>
              ) : (
                <span className="hero-card__caption">
                  Sample image · <b>drop your own photo here</b> · hover to push pixels
                </span>
              )}
            </div>
          </motion.div>
        </section>

        <section className="lsection" id="how">
          <motion.div className="lsection__head" {...reveal}>
            <span className="eyebrow">How it works</span>
            <h2>From photo to pixels in three steps.</h2>
          </motion.div>
          <div className="steps">
            {[
              ['01', 'Read', 'The photo is drawn to an offscreen canvas and read with getImageData() — real RGBA values, nothing guessed.'],
              ['02', 'Sample', 'A square grid covers the image. Each cell becomes one pixel holding the average colour of the area it covers.'],
              ['03', 'Animate', 'Pixels scatter, fly home along curved paths and lock into place — then disintegrate and return.'],
            ].map(([n, title, text], i) => (
              <motion.div key={n} className="step" {...reveal} transition={{ ...reveal.transition, delay: i * 0.08 }}>
                <span className="step__n mono">{n}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </motion.div>
            ))}
          </div>

          <motion.div className="mosaics" {...reveal}>
            <MosaicPreview image={image} pitch={14} label="Low density" detail="A visible mosaic" />
            <MosaicPreview image={image} pitch={6} label="Medium density" detail="Clearly recognisable" />
            <MosaicPreview image={image} pitch={2} label="High density" detail="The photograph" />
          </motion.div>
          <p className="mosaics__note">
            Same {userPhoto ? 'photo' : 'image'}, three grid sizes. Each square is the averaged colour of its cell — nothing else.
          </p>
        </section>

        <section className="lsection" id="stages">
          <motion.div className="lsection__head" {...reveal}>
            <span className="eyebrow">The sequence</span>
            <h2>Five stages, one continuous shot.</h2>
          </motion.div>
          <ol className="stages">
            {STAGE_ORDER.map((id, i) => (
              <motion.li
                key={id}
                className={`stage-card${stage === id ? ' is-active' : ''}`}
                {...reveal}
                transition={{ ...reveal.transition, delay: i * 0.06 }}
              >
                <span className="stage-card__n mono">{String(i + 1).padStart(2, '0')}</span>
                <h3>{STAGE_LABELS[id]}</h3>
                <p>{STAGE_HINTS[id]}</p>
                <span className="stage-card__bar" aria-hidden />
              </motion.li>
            ))}
          </ol>
        </section>

        <section className="lsection" id="features">
          <motion.div className="lsection__head" {...reveal}>
            <span className="eyebrow">Studio</span>
            <h2>Everything you need to direct the pixels.</h2>
          </motion.div>
          <div className="features">
            {FEATURES.map(({ icon: Icon, title, text }, i) => (
              <motion.article key={title} className="feature" {...reveal} transition={{ ...reveal.transition, delay: (i % 3) * 0.07 }}>
                <span className="feature__icon" aria-hidden>
                  <Icon size={18} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </motion.article>
            ))}
          </div>
        </section>

        <section className="lsection" id="code">
          <CodeShowcase />
        </section>

        <section className="lsection">
          <motion.div className="cta" {...reveal}>
            <h2>Bring a photo. Watch it rebuild.</h2>
            <p>Open the studio, drop an image and tune density, pixel size, spacing, colour and motion — all on your device.</p>
            <Button variant="primary" size="lg" iconRight={ArrowRight} onClick={onOpenStudio}>
              Open the studio
            </Button>
          </motion.div>
        </section>
      </main>

      <footer className="lfoot">
        <Logo size={22} />
        <span>Runs entirely in your browser. Your images never leave this device.</span>
        <span className="lfoot__year">© {new Date().getFullYear()} CODEMOTION</span>
      </footer>
    </div>
  );
}
