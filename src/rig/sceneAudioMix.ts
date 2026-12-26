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
      const envelope = computeSecondaryAudioEnvelopePoints(durationSec, cfg);
      gain.gain.setValueAtTime(0, 0);
      if (envelope.length > 0) {
        gain.gain.setValueAtTime(envelope[0].gain, envelope[0].timeSec);
        for (let i = 1; i < envelope.length; i++) {
          gain.gain.linearRampToValueAtTime(envelope[i].gain, envelope[i].timeSec);
        }
      }

      src.connect(gain);
      gain.connect(offline.destination);
      const startAt = Math.min(durationSec, Math.max(0, cfg.offsetSec));
      src.start(startAt);
    } catch {
      // ignore undecodable secondary audio
    }
  }

  const rendered = await offline.startRendering();
  return encodeAudioBufferToWav(rendered);
}

/**
 * Returns chronological piecewise-linear gain vertices [0..durationSec] matching
 * computeSecondaryAudioGainAtTime, avoiding abrupt jumps when fadeIn + fadeOut > span.
 */
export function computeSecondaryAudioEnvelopePoints(
  durationSec: number,
  config: SecondaryAudioConfig
): Array<{ timeSec: number; gain: number }> {
  const safeDur = Math.max(0, durationSec);
  if (config.muted || config.volume <= 0 || safeDur <= 0) return [];
  const startAt = Math.min(safeDur, Math.max(0, config.offsetSec));
  const span = safeDur - startAt;
  if (span <= 0) return [{ timeSec: safeDur, gain: 0 }];

  const peak = Math.max(0, Math.min(1, config.volume));
  const fadeIn = config.fadeInSec > 0 ? config.fadeInSec : 0;
  const fadeOut = config.fadeOutSec > 0 ? config.fadeOutSec : 0;

  if (fadeIn + fadeOut > span) {
    // Two linear ramps intersect where elapsed / fadeIn === remaining / fadeOut.
    const ratio = fadeIn / (fadeIn + fadeOut);
    const tCross = startAt + span * ratio;
    const crossGain = peak * (span / (fadeIn + fadeOut));
    const pts: Array<{ timeSec: number; gain: number }> = [
      { timeSec: startAt, gain: fadeIn > 0 ? 0 : crossGain },
    ];
    if (tCross > startAt && tCross < safeDur) {
      pts.push({ timeSec: tCross, gain: crossGain });
    }
    pts.push({ timeSec: safeDur, gain: fadeOut > 0 ? 0 : crossGain });
    return pts;
  }

  const pts: Array<{ timeSec: number; gain: number }> = [];
  if (fadeIn > 0) {
    pts.push({ timeSec: startAt, gain: 0 });
    pts.push({ timeSec: startAt + fadeIn, gain: peak });
  } else {
    pts.push({ timeSec: startAt, gain: peak });
  }

  const tOutStart = safeDur - fadeOut;
  const last = pts[pts.length - 1];
  if (tOutStart > last.timeSec) {
    pts.push({ timeSec: tOutStart, gain: peak });
  }
  if (fadeOut > 0) {
    pts.push({ timeSec: safeDur, gain: 0 });
  } else if (safeDur > last.timeSec) {
    pts.push({ timeSec: safeDur, gain: peak });
  }

  return pts;
}
