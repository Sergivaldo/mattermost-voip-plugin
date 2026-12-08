const waveformBars = 48;
const waveformSampleRate = 4_000;
let metadataAudioContext: AudioContext | null = null;
let metadataAudioContextConstructor: typeof AudioContext | null = null;
let activeDecodes = 0;
let suspendTimer: ReturnType<typeof setTimeout> | null = null;

function getMetadataAudioContext(): AudioContext {
  if (metadataAudioContext && metadataAudioContextConstructor === AudioContext) return metadataAudioContext;
  if (metadataAudioContext) void metadataAudioContext.close().catch(() => undefined);
  try {
    metadataAudioContext = new AudioContext({sampleRate: waveformSampleRate});
  } catch {
    metadataAudioContext = new AudioContext();
  }
  metadataAudioContextConstructor = AudioContext;
  return metadataAudioContext;
}

export interface AudioMetadata {
  duration: number;
  waveform: number[];
}

const metadataByBlob = new WeakMap<Blob, Promise<AudioMetadata>>();

export function waveformToHeights(waveform: number[]): number[] {
  return waveform.map((value) => Math.max(4, Math.round(value / 255 * 28)));
}

export function normalizeWaveformPeaks(rawPeaks: number[]): number[] {
  const buckets = Array.from({length: waveformBars}, (_, barIndex) => {
    if (!rawPeaks.length) return 0;
    const start = Math.floor(barIndex * rawPeaks.length / waveformBars);
    const end = Math.max(start + 1, Math.floor((barIndex + 1) * rawPeaks.length / waveformBars));
    let peak = 0;
    for (let i = start; i < Math.min(end, rawPeaks.length); i++) {
      peak = Math.max(peak, rawPeaks[i]);
    }
    return peak;
  });
  const maximum = Math.max(...buckets, 0.001);
  return buckets.map((peak) => Math.max(0, Math.min(255, Math.round(Math.sqrt(peak / maximum) * 255))));
}

export function seedAudioMetadata(blob: Blob, duration: number, rawPeaks: number[]): void {
  if (!rawPeaks.length || !Number.isFinite(duration) || duration <= 0) return;
  metadataByBlob.set(blob, Promise.resolve({
    duration,
    waveform: normalizeWaveformPeaks(rawPeaks),
  }));
}

async function decodeAudioMetadata(blob: Blob): Promise<AudioMetadata> {
  const context = getMetadataAudioContext();
  activeDecodes += 1;
  if (suspendTimer !== null) clearTimeout(suspendTimer);
  suspendTimer = null;
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    const peaks = Array.from({length: waveformBars}, (_, barIndex) => {
      const start = Math.floor(barIndex * decoded.length / waveformBars);
      const end = Math.max(start + 1, Math.floor((barIndex + 1) * decoded.length / waveformBars));
      let peak = 0;
      for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
        const samples = decoded.getChannelData(channel);
        for (let sampleIndex = start; sampleIndex < Math.min(end, samples.length); sampleIndex++) {
          peak = Math.max(peak, Math.abs(samples[sampleIndex]));
        }
      }
      return peak;
    });
    return {
      duration: decoded.duration,
      waveform: normalizeWaveformPeaks(peaks),
    };
  } finally {
    activeDecodes -= 1;
    if (activeDecodes === 0) {
      suspendTimer = setTimeout(() => {
        suspendTimer = null;
        if (activeDecodes === 0 && context.state === 'running') void context.suspend().catch(() => undefined);
      }, 1000);
    }
  }
}

export function readAudioMetadata(blob: Blob): Promise<AudioMetadata> {
  const cached = metadataByBlob.get(blob);
  if (cached) return cached;

  const pending = decodeAudioMetadata(blob).catch((error: unknown) => {
    metadataByBlob.delete(blob);
    throw error;
  });
  metadataByBlob.set(blob, pending);
  return pending;
}
