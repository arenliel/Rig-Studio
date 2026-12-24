export interface SecondaryAudioConfig {
  name: string | null;
  /** Linear volume multiplier 0..1 */
  volume: number;
  /** Fade-in duration in seconds */
  fadeInSec: number;
  /** Fade-out duration in seconds */
  fadeOutSec: number;
  /** Start offset on scene timeline in seconds */
  offsetSec: number;
  muted: boolean;
  loop: boolean;
}

export const DEFAULT_SECONDARY_AUDIO_CONFIG: SecondaryAudioConfig = {
  name: null,
  volume: 0.35,
  fadeInSec: 0.5,
  fadeOutSec: 0.8,
  offsetSec: 0,
  muted: false,
  loop: true,
};

export function resolveSecondaryAudioConfig(
  raw?: Partial<SecondaryAudioConfig> | null
): SecondaryAudioConfig {
  if (!raw) return { ...DEFAULT_SECONDARY_AUDIO_CONFIG };
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : null,
    volume: clamp(raw.volume, 0, 1, DEFAULT_SECONDARY_AUDIO_CONFIG.volume),
    fadeInSec: clamp(raw.fadeInSec, 0, 10, DEFAULT_SECONDARY_AUDIO_CONFIG.fadeInSec),
    fadeOutSec: clamp(raw.fadeOutSec, 0, 10, DEFAULT_SECONDARY_AUDIO_CONFIG.fadeOutSec),
    offsetSec: clamp(raw.offsetSec, 0, 600, 0),
    muted: Boolean(raw.muted),
    loop: raw.loop !== undefined ? Boolean(raw.loop) : true,
  };
}

/**
 * Computes effective linear gain (0..1) of the BGM/SFX track at a given scene time.
 */
export function computeSecondaryAudioGainAtTime(
  timeSec: number,
  durationSec: number,
  config: SecondaryAudioConfig
): number {
  if (config.muted || config.volume <= 0) return 0;
  if (timeSec < config.offsetSec) return 0;
  const elapsed = timeSec - config.offsetSec;
  const remaining = Math.max(0, durationSec - timeSec);
  let fadeFactor = 1;
  if (config.fadeInSec > 0 && elapsed < config.fadeInSec) {
    fadeFactor = Math.min(fadeFactor, Math.max(0, elapsed / config.fadeInSec));
  }
  if (config.fadeOutSec > 0 && remaining < config.fadeOutSec) {
    fadeFactor = Math.min(fadeFactor, Math.max(0, remaining / config.fadeOutSec));
  }
  return Math.max(0, Math.min(1, config.volume * fadeFactor));
}

export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const s = Math.max(-1, Math.min(1, channels[ch][i] || 0));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

/**
 * Mixes primary voice audio with optional secondary BGM/SFX track (volume, fade-in, fade-out, offset, loop)
 * into a single stereo PCM WAV Blob using OfflineAudioContext for faithful WebM/MP4 export parity.
 */
export async function mixAudioBlobsToWav(params: {
  primaryBlob?: Blob | null;
  secondaryBlob?: Blob | null;
  secondaryConfig?: Partial<SecondaryAudioConfig> | null;
  durationSec: number;
  sampleRate?: number;
}): Promise<Blob | null> {
  const { primaryBlob, secondaryBlob, durationSec, sampleRate = 48000 } = params;
  const cfg = resolveSecondaryAudioConfig(params.secondaryConfig);
  const useSecondary = Boolean(secondaryBlob && !cfg.muted && cfg.volume > 0);

  if (!primaryBlob && !useSecondary) return null;
  if (primaryBlob && !useSecondary) return primaryBlob;

  const totalSamples = Math.max(1, Math.ceil(Math.max(0.1, durationSec) * sampleRate));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) {
    return primaryBlob ?? secondaryBlob ?? null;
  }

  const offline = new OfflineCtx(2, totalSamples, sampleRate);

  if (primaryBlob) {
    try {
      const buf = await primaryBlob.arrayBuffer();
      const decoded = await offline.decodeAudioData(buf);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(0);
    } catch {
      // ignore undecodable primary audio
    }
  }

  if (secondaryBlob && useSecondary) {
    try {
      const buf = await secondaryBlob.arrayBuffer();
      const decoded = await offline.decodeAudioData(buf);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.loop = cfg.loop;

      const gain = offline.createGain();
      const startAt = Math.min(durationSec, Math.max(0, cfg.offsetSec));
      const peak = cfg.volume;

      gain.gain.setValueAtTime(0, 0);
      if (cfg.fadeInSec > 0) {
        gain.gain.setValueAtTime(0, startAt);
        gain.gain.linearRampToValueAtTime(peak, Math.min(durationSec, startAt + cfg.fadeInSec));
      } else {
        gain.gain.setValueAtTime(peak, startAt);
      }

      if (cfg.fadeOutSec > 0 && durationSec > startAt) {
        const fadeOutStart = Math.max(startAt, durationSec - cfg.fadeOutSec);
        gain.gain.setValueAtTime(peak, fadeOutStart);
        gain.gain.linearRampToValueAtTime(0, durationSec);
      }

      src.connect(gain);
      gain.connect(offline.destination);
      src.start(startAt);
    } catch {
      // ignore undecodable secondary audio
    }
  }

  const rendered = await offline.startRendering();
  return encodeAudioBufferToWav(rendered);
}
