import type { RecordingConfig } from '../types';
import { pickRecordingMimeType } from '../utils/device';

export interface RecorderResult {
  blob: Blob;
  mimeType: string;
  duration: number;
}

/** Thin wrapper over MediaRecorder for a canvas stream (+ optional audio). */
export class CanvasRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private stream: MediaStream | null = null;
  private resolveStop: ((r: RecorderResult) => void) | null = null;
  private rejectStop: ((e: Error) => void) | null = null;

  static isSupported(): boolean {
    return (
      typeof MediaRecorder !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      'captureStream' in HTMLCanvasElement.prototype &&
      pickRecordingMimeType() !== null
    );
  }

  get recording(): boolean {
    return this.recorder?.state === 'recording';
  }

  get elapsed(): number {
    return this.recording ? (performance.now() - this.startedAt) / 1000 : 0;
  }

  start(video: MediaStream, audio: MediaStream | null, config: Partial<RecordingConfig> = {}): string {
    if (this.recording) throw new Error('Already recording.');
    const tracks = [...video.getVideoTracks()];
    const audioTrack = audio?.getAudioTracks()[0];
    if (audioTrack) tracks.push(audioTrack);
    const stream = new MediaStream(tracks);
    const mimeType = config.mimeType || pickRecordingMimeType(!!audioTrack);
    if (!mimeType) throw new Error('Video recording is not supported in this browser.');
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: config.videoBitsPerSecond ?? 8_000_000,
    });
    this.chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    recorder.onstop = () => {
      const duration = (performance.now() - this.startedAt) / 1000;
      const blob = new Blob(this.chunks, { type: mimeType.split(';')[0] });
      this.chunks = [];
      video.getTracks().forEach((t) => t.stop());
      this.recorder = null;
      this.stream = null;
      this.resolveStop?.({ blob, mimeType, duration });
      this.resolveStop = null;
      this.rejectStop = null;
    };
    recorder.onerror = () => {
      this.rejectStop?.(new Error('Recording failed.'));
      this.resolveStop = null;
      this.rejectStop = null;
    };
    recorder.start(250);
    this.recorder = recorder;
    this.stream = stream;
    this.startedAt = performance.now();
    return mimeType;
  }

  stop(): Promise<RecorderResult> {
    return new Promise((resolve, reject) => {
      if (!this.recorder || this.recorder.state === 'inactive') {
        reject(new Error('Not recording.'));
        return;
      }
      this.resolveStop = resolve;
      this.rejectStop = reject;
      this.recorder.stop();
    });
  }

  cancel(): void {
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.resolveStop = null;
      this.rejectStop = null;
      this.recorder.stop();
    }
    this.stream?.getTracks().forEach((t) => t.stop());
  }
}
