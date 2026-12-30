const mp4InputGain = 1.6;
const peakSampleIntervalMs = 100;

export default class AudioLevelMeter {
  private context: AudioContext | null = null;
  private processedStream: MediaStream | null = null;
  private sample: (() => void) | null = null;
  private timer: number | null = null;
  private readonly recordedPeaks: number[] = [];

  // Must be constructed during the user gesture, otherwise the AudioContext may stay suspended.
  constructor(private readonly onLevel?: (peak: number) => void) {
    if (typeof AudioContext === 'undefined') return;
    try {
      const context = new AudioContext();
      void context.resume?.().catch(() => undefined);
      this.context = context;
    } catch {
      this.context = null;
    }
  }

  get peaks(): number[] {
    return this.recordedPeaks;
  }

  // Returns the stream to be recorded: the boosted one when requested and supported, otherwise the input.
  connect(stream: MediaStream, boostLevel: boolean): MediaStream {
    const context = this.context;
    if (!context) return stream;
    try {
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      let recordedStream = stream;
      let meterInput: AudioNode = source;

      if (boostLevel && context.state === 'running'
        && typeof context.createMediaStreamDestination === 'function'
        && typeof context.createGain === 'function') {
        const gainNode = context.createGain();
        gainNode.gain.value = mp4InputGain;
        source.connect(gainNode);
        let destinationInput: AudioNode = gainNode;

        if (typeof context.createDynamicsCompressor === 'function') {
          const compressor = context.createDynamicsCompressor();
          compressor.threshold.value = -6;
          compressor.knee.value = 12;
          compressor.ratio.value = 12;
          compressor.attack.value = 0.003;
          compressor.release.value = 0.1;
          gainNode.connect(compressor);
          destinationInput = compressor;
        }

        const destination = context.createMediaStreamDestination();
        destinationInput.connect(destination);
        if (destination.stream.getAudioTracks().length > 0) {
          recordedStream = destination.stream;
          this.processedStream = destination.stream;
          meterInput = destinationInput;
        }
      }

      meterInput.connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      this.sample = (): void => {
        analyser.getFloatTimeDomainData(buffer);
        let peak = 0;
        for (let i = 0; i < buffer.length; i++) {
          peak = Math.max(peak, Math.abs(buffer[i]));
        }
        this.recordedPeaks.push(peak);
        this.onLevel?.(peak);
      };
      this.sample();
      this.resume();
      return recordedStream;
    } catch {
      this.closeContext();
      return stream;
    }
  }

  pause(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  resume(): void {
    if (this.sample && this.timer === null) this.timer = window.setInterval(this.sample, peakSampleIntervalMs);
  }

  close(): void {
    this.closeContext();
    this.processedStream?.getTracks().forEach((track) => track.stop());
    this.processedStream = null;
  }

  private closeContext(): void {
    this.pause();
    this.sample = null;
    if (this.context) {
      void this.context.close().catch(() => undefined);
      this.context = null;
    }
  }
}
