const waveformBars = 48;
const waveformSampleRate = 4_000;

export interface AudioMetadata {
  duration: number;
  waveform: number[];
}

const metadataByBlob = new WeakMap<Blob, Promise<AudioMetadata>>();

export function waveformToHeights(waveform: number[]): number[] {
  return waveform.map((value) => Math.max(4, Math.round(value / 255 * 28)));
}

async function decodeAudioMetadata(blob: Blob): Promise<AudioMetadata> {
  let context: AudioContext;
  try {
    // The waveform only needs 48 broad peaks, so retain far fewer decoded samples.
    context = new AudioContext({sampleRate: waveformSampleRate});
  } catch {
    context = new AudioContext();
  }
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
    const maximum = Math.max(...peaks, 0.001);
    return {
      duration: decoded.duration,
      waveform: peaks.map((peak) => Math.max(0, Math.min(255, Math.round(Math.sqrt(peak / maximum) * 255)))),
    };
  } finally {
    await context.close();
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
