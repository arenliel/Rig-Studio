import {
  Link2,
  Pause,
  Play,
  RotateCcw,
  Unlink2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getAvailableAnglesFromCapabilities,
  resolveArmPoseForIntent,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from '../rig/armResolver';
import { applyMouthEmphasis } from '../rig/audioEmphasis';
import {
  analyzeAudioRmsEnvelope,
  mapEnergyToMouthLetter,
  synthesizeDemoSpeechWav,
  type AnalyzedAudioEnvelope,
} from '../rig/audioLipSyncProbe';
import {
  DEFAULT_EXPRESSION,
  formatMouthLabel,
  HEAD_ANGLE_LABELS,
  RIG_CONSTANTS,
} from '../rig/defaultProfiles';
import {
  buildLipSyncFrameState,
  computeLipSyncTracks,
  LIP_SYNC_MOODS,
  tokenizePhrase,
} from '../rig/lipSync';
import { getCameraViewsForBundle, paintRigThumbnail } from '../rig/renderer';
import type {
  AnimationStyle,
  BrowState,
  EyeState,
  HeadAngle,
  MouthChartId,
  RigAssetBundle,
  RigPoseProfile,
} from '../types/rig';

interface MouthActionViewProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  ang: HeadAngle;
  onChangeAngle: (ang: HeadAngle) => void;
  embedded?: boolean;
}

type AudioDriverMode = 'phrase_plus_audio' | 'audio_only';

const FPS = 24;

interface LoadedAudioState {
  name: string;
  url: string;
  isDemo: boolean;
  envelope: AnalyzedAudioEnvelope;
}

interface ChartTileProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  ang: HeadAngle;
  letter: string;
  mappedLetter: string;
  set: MouthChartId;
  rest: string;
  eyeR: EyeState;
  eyeL: EyeState;
  browR: BrowState;
  browL: BrowState;
  browY: number;
  active: boolean;
}

function ChartTile({
  bundle,
  profile,
  ang,
  letter,
  mappedLetter,
  set,
  rest,
  eyeR,
  eyeL,
  browR,
  browL,
  browY,
  active,
}: ChartTileProps) {
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const cropBox = useMemo(() => {
    if (bundle.rigDefinition.rigMode === 'aren_legacy') {
      const shift = ang === 'fr' ? 82 : 0;
      return { x: 418 + shift, y: 350, w: 124, h: 92 };
    }
    const face = getCameraViewsForBundle(bundle).face;
    return {
      x: Math.round(face.x + face.w * 0.25),
      y: Math.round(face.y + face.h * 0.56),
      w: Math.round(face.w * 0.5),
      h: Math.round(face.h * 0.36),
    };
  }, [bundle, ang]);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const caps = bundle.capabilities;
    paintRigThumbnail(
      cv,
      bundle,
      {
        ...DEFAULT_EXPRESSION,
        ang,
        mouthMode: letter === 'X' ? 'rest' : set,
        letter: mappedLetter === 'X' ? 'A' : mappedLetter,
        rest: resolveRestMouthForBundle(caps, rest),
        eyeR: resolveEyeForBundle(caps, eyeR),
        eyeL: resolveEyeForBundle(caps, eyeL),
        browR: resolveBrowForBundle(caps, browR),
        browL: resolveBrowForBundle(caps, browL),
        browRy: browY,
        browLy: browY,
        armR: resolveArmPoseForIntent(caps, 'Right', ang === 'fr' ? 'rest' : 'point', undefined, ang),
        armL: resolveArmPoseForIntent(caps, 'Left', ang === 'fr' ? 'rest' : 'palm', undefined, ang),
      },
      profile,
      cropBox,
      130
    );
  }, [bundle, profile, ang, letter, mappedLetter, set, rest, eyeR, eyeL, browR, browL, browY, cropBox]);

  return (
    <div
      className={`rounded-lg border overflow-hidden transition-colors ${
        active
          ? 'border-md-primary bg-md-secondary-container/70'
          : 'border-md-outline-variant bg-md-surface-lowest'
      }`}
    >
      <div className="stage-checker aspect-[4/3] flex items-center justify-center p-1">
        <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
      </div>
      <div className="px-2 py-1 border-t border-md-outline-variant text-[11px]">
        <div className="font-mono font-medium text-md-on-surface tabular-nums">
          {letter}
          {letter !== 'X' && mappedLetter !== letter ? ` → ${mappedLetter}` : ''}
        </div>
        <div className="text-[10px] text-md-on-surface-variant truncate">
          {letter === 'X' ? 'silencio' : RIG_CONSTANTS.sounds[letter]}
        </div>
      </div>
    </div>
  );
}

export function MouthActionView({
  bundle,
  profile,
  ang,
  onChangeAngle,
  embedded = false,
}: MouthActionViewProps) {
  const caps = bundle.capabilities;
  const restOptions = useMemo(
    () =>
      caps.restingMouths.length > 0
        ? caps.restingMouths
        : bundle.rigDefinition.rigMode === 'aren_legacy'
          ? [...RIG_CONSTANTS.restingMouths]
          : ['Neutral'],
    [caps.restingMouths, bundle.rigDefinition.rigMode]
  );
  const eyeOptions = useMemo<EyeState[]>(
    () =>
      caps.eyeStates.length > 0
        ? caps.eyeStates
        : bundle.rigDefinition.rigMode === 'aren_legacy'
          ? ([...RIG_CONSTANTS.eyes] as EyeState[])
          : (['Open'] as EyeState[]),
    [caps.eyeStates, bundle.rigDefinition.rigMode]
  );
  const browOptions = useMemo<BrowState[]>(
    () =>
      caps.browStates.length > 0
        ? caps.browStates
        : bundle.rigDefinition.rigMode === 'aren_legacy'
          ? ([...RIG_CONSTANTS.brows] as BrowState[])
          : (['Neutral'] as BrowState[]),
    [caps.browStates, bundle.rigDefinition.rigMode]
  );
  const letterOptions = useMemo(
    () =>
      caps.mouthLetters.length > 0
        ? caps.mouthLetters
        : [...RIG_CONSTANTS.letters],
    [caps.mouthLetters]
  );

  const [phraseInput, setPhraseInput] = useState(
    'Hola, ¿qué tal? Hoy vamos a probar cómo responde la boca al hablar.'
  );
  const [appliedPhrase, setAppliedPhrase] = useState(
    'Hola, ¿qué tal? Hoy vamos a probar cómo responde la boca al hablar.'
  );
  const [activePresetId, setActivePresetId] = useState<string>('neutro');
  const [mouthSet, setMouthSet] = useState<MouthChartId>(caps.mouthCharts[0] || 'Neutral');
  const [restMouth, setRestMouth] = useState(restOptions[0] || 'Neutral');

  // Independent eye & brow state (decoupled from mouth chart / mood preset)
  const [eyeR, setEyeR] = useState<EyeState>(() => resolveEyeForBundle(caps, 'Open'));
  const [eyeL, setEyeL] = useState<EyeState>(() => resolveEyeForBundle(caps, 'Open'));
  const [eyesLinked, setEyesLinked] = useState(true);
  const [browR, setBrowR] = useState<BrowState>(() => resolveBrowForBundle(caps, 'Neutral'));
  const [browL, setBrowL] = useState<BrowState>(() => resolveBrowForBundle(caps, 'Neutral'));
  const [browsLinked, setBrowsLinked] = useState(true);
  const [browY, setBrowY] = useState(0);

  const [remap, setRemap] = useState<Record<string, string>>({
    A: 'A',
    B: 'B',
    C: 'C',
    D: 'D',
    E: 'E',
    F: 'F',
    G: 'G',
    H: 'H',
  });

  // Animation style: fluida vs limitada (1s/2s/3s)
  const [animationStyle, setAnimationStyle] = useState<AnimationStyle>('limitada');
  const [limitedCadence, setLimitedCadence] = useState<1 | 2 | 3>(2);
  const [speed, setSpeed] = useState<0.5 | 1 | 1.5>(1);
  const [enableBlink, setEnableBlink] = useState(true);
  const [enableBob, setEnableBob] = useState(true);
  const [loop, setLoop] = useState(true);
  const [muted, setMuted] = useState(false);

  // Real audio / demo audio state
  const [loadedAudio, setLoadedAudio] = useState<LoadedAudioState | null>(null);
  const [audioDriverMode, setAudioDriverMode] = useState<AudioDriverMode>('phrase_plus_audio');
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [showRemap, setShowRemap] = useState(false);

  const [playing, setPlaying] = useState(false);
  const [timeSec, setTimeSec] = useState(0);

  const faceCvRef = useRef<HTMLCanvasElement | null>(null);
  const bustCvRef = useRef<HTMLCanvasElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const lastRafRef = useRef<number>(0);

  // Clean up object URLs on unmount or replacement
  const loadedAudioUrlRef = useRef<string | null>(null);
  useEffect(() => {
    loadedAudioUrlRef.current = loadedAudio?.url ?? null;
  }, [loadedAudio?.url]);
  useEffect(() => {
    return () => {
      if (loadedAudioUrlRef.current) URL.revokeObjectURL(loadedAudioUrlRef.current);
    };
  }, []);

  useEffect(() => {
    if (caps.mouthCharts.length > 0 && !caps.mouthCharts.includes(mouthSet)) {
      setMouthSet(caps.mouthCharts[0]);
    }
    if (restOptions.length > 0 && !restOptions.includes(restMouth)) {
      setRestMouth(restOptions[0]);
    }
    if (eyeOptions.length > 0 && !eyeOptions.includes(eyeR)) {
      setEyeR(eyeOptions[0]);
    }
    if (eyeOptions.length > 0 && !eyeOptions.includes(eyeL)) {
      setEyeL(eyeOptions[0]);
    }
    if (browOptions.length > 0 && !browOptions.includes(browR)) {
      setBrowR(browOptions[0]);
    }
    if (browOptions.length > 0 && !browOptions.includes(browL)) {
      setBrowL(browOptions[0]);
    }
  }, [caps.mouthCharts, restOptions, eyeOptions, browOptions, mouthSet, restMouth, eyeR, eyeL, browR, browL]);

  const activePreset = useMemo(
    () => LIP_SYNC_MOODS.find((m) => m.id === activePresetId) || LIP_SYNC_MOODS[0],
    [activePresetId]
  );

  const rawPhrase = useMemo(() => tokenizePhrase(appliedPhrase), [appliedPhrase]);

  // If audio is loaded in phrase_plus_audio mode, stretch phrase timing to match audio length
  const { segs, total } = useMemo(() => {
    if (!loadedAudio) return rawPhrase;
    if (audioDriverMode === 'audio_only') {
      return { segs: [], total: Math.max(0.2, loadedAudio.envelope.durationSec) };
    }
    const targetDur = Math.max(0.2, loadedAudio.envelope.durationSec);
    const scale = rawPhrase.total > 0.05 ? targetDur / rawPhrase.total : 1;
    return {
      segs: rawPhrase.segs.map((sg) => ({
        ...sg,
        start: sg.start * scale,
        dur: sg.dur * scale,
      })),
      total: targetDur,
    };
  }, [rawPhrase, loadedAudio, audioDriverMode]);

  const { blinks, bobs } = useMemo(
    () => computeLipSyncTracks(segs.length > 0 ? segs : rawPhrase.segs, total),
    [segs, rawPhrase.segs, total]
  );

  const availableAngles = useMemo(() => {
    const all = getAvailableAnglesFromCapabilities(caps);
    const faceViews = all.filter((a) => a === 'q3' || a === 'fr' || a === 'profile');
    return faceViews.length > 0 ? faceViews : all;
  }, [caps]);

  useEffect(() => {
    if (availableAngles.length > 0 && !availableAngles.includes(ang)) {
      onChangeAngle(availableAngles[0]);
    }
  }, [availableAngles, ang, onChangeAngle]);

  const handleApplyPreset = (id: string) => {
    const m = LIP_SYNC_MOODS.find((x) => x.id === id) || LIP_SYNC_MOODS[0];
    setActivePresetId(m.id);
    setMouthSet(caps.mouthCharts.includes(m.set) ? m.set : caps.mouthCharts[0] || m.set);
    setRestMouth(resolveRestMouthForBundle(caps, m.rest));
    setEyeR(resolveEyeForBundle(caps, m.eye[0]));
    setEyeL(resolveEyeForBundle(caps, m.eye[1]));
    setEyesLinked(m.eye[0] === m.eye[1]);
    setBrowR(resolveBrowForBundle(caps, m.brow[0]));
    setBrowL(resolveBrowForBundle(caps, m.brow[1]));
    setBrowsLinked(m.brow[0] === m.brow[1]);
    setBrowY(m.browY);
    setRemap({ ...m.remap });
  };

  const replaceAudioState = (next: LoadedAudioState | null) => {
    setPlaying(false);
    setTimeSec(0);
    setLoadedAudio((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return next;
    });
  };

  const handleLoadDemoAudio = () => {
    setAudioError(null);
    const clip = synthesizeDemoSpeechWav();
    const envelope = analyzeAudioRmsEnvelope(clip.pcm, clip.sampleRate, FPS, 96);
    setPhraseInput(clip.suggestedPhrase);
    setAppliedPhrase(clip.suggestedPhrase);
    setAudioDriverMode('phrase_plus_audio');
    replaceAudioState({
      name: clip.name,
      url: clip.url,
      isDemo: true,
      envelope,
    });
    // Start playing immediately so the user hears and sees the volume response right away
    window.setTimeout(() => setPlaying(true), 60);
  };

  const handleImportAudioFile = async (file: File | undefined) => {
    if (!file) return;
    setAudioError(null);
    setAudioBusy(true);
    try {
      const arrayBuf = await file.arrayBuffer();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        // Mix down to mono Float32Array
        const len = decoded.length;
        const chCount = decoded.numberOfChannels;
        const mono = new Float32Array(len);
        for (let c = 0; c < chCount; c++) {
          const chData = decoded.getChannelData(c);
          for (let i = 0; i < len; i++) mono[i] += chData[i] / chCount;
        }
        const envelope = analyzeAudioRmsEnvelope(mono, decoded.sampleRate, FPS, 96);
        const url = URL.createObjectURL(file);
        replaceAudioState({
          name: file.name,
          url,
          isDemo: false,
          envelope,
        });
      } finally {
        await ctx.close().catch(() => {});
      }
    } catch {
      setAudioError('No se pudo leer este archivo de audio. Prueba con .mp3, .wav o .ogg.');
    } finally {
      setAudioBusy(false);
    }
  };

  // Sync HTMLAudioElement with play/pause/speed/mute
  useEffect(() => {
    const el = audioElRef.current;
    if (!el || !loadedAudio) return;
    el.muted = muted;
    el.playbackRate = speed;
  }, [loadedAudio, muted, speed]);

  useEffect(() => {
    const el = audioElRef.current;
    if (!el || !loadedAudio) return;
    if (playing) {
      if (Math.abs(el.currentTime - timeSec) > 0.12) {
        el.currentTime = Math.max(0, Math.min(loadedAudio.envelope.durationSec, timeSec));
      }
      el.play().catch(() => {});
    } else {
      el.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, loadedAudio]);

  // Playback loop (uses audio element clock when active, RAF clock otherwise)
  useEffect(() => {
    if (!playing) return;
    lastRafRef.current = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastRafRef.current) / 1000);
      lastRafRef.current = now;
      const el = audioElRef.current;

      if (loadedAudio && el && !el.paused) {
        const cur = el.currentTime;
        if (el.ended || cur >= total) {
          if (loop) {
            el.currentTime = 0;
            el.play().catch(() => {});
            setTimeSec(0);
          } else {
            setPlaying(false);
            setTimeSec(total);
          }
        } else {
          setTimeSec(cur);
        }
      } else {
        setTimeSec((prev) => {
          const next = prev + dt * speed;
          if (next >= total) {
            if (loop) {
              if (el && loadedAudio) {
                el.currentTime = 0;
                el.play().catch(() => {});
              }
              return 0;
            }
            setPlaying(false);
            return total;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, total, loop, loadedAudio]);

  const effectiveHold = animationStyle === 'fluida' ? 1 : limitedCadence;
  const frameIdx = Math.floor(timeSec * FPS);
  const quantizedFrame = Math.floor(frameIdx / effectiveHold) * effectiveHold;
  const tq = animationStyle === 'fluida' ? timeSec : quantizedFrame / FPS;

  // Read live audio energy & emphasis at the current quantized frame
  const audioFrameData = useMemo(() => {
    if (!loadedAudio) {
      return { norm: 0, emphasis: 0 as -1 | 0 | 1, rms: 0 };
    }
    const env = loadedAudio.envelope;
    const idx = Math.max(0, Math.min(env.frameNorm.length - 1, quantizedFrame));
    return {
      norm: env.frameNorm[idx] ?? 0,
      emphasis: env.frameEmphasis[idx] ?? 0,
      rms: env.frameRms[idx] ?? 0,
    };
  }, [loadedAudio, quantizedFrame]);

  const frameInfo = useMemo(() => {
    let mouthLetterOverride: string | undefined;
    let mouthScaleOverride: number | undefined;
    let forceRestMouth = false;

    if (loadedAudio) {
      if (audioDriverMode === 'audio_only') {
        const energyLetter = mapEnergyToMouthLetter(audioFrameData.norm, letterOptions);
        if (energyLetter === 'X') {
          forceRestMouth = true;
        } else {
          mouthLetterOverride = energyLetter;
          const emph = applyMouthEmphasis(
            energyLetter,
            audioFrameData.emphasis,
            false,
            true
          );
          mouthScaleOverride = emph.mouthScale;
        }
      } else {
        // phrase_plus_audio: modulate phrase phoneme with real RMS emphasis
        let segV = 'X';
        for (let i = 0; i < segs.length; i++) {
          if (tq >= segs[i].start && tq < segs[i].start + segs[i].dur) {
            segV = segs[i].v;
            break;
          }
        }
        if (segV !== 'X' && audioFrameData.norm < 0.05) {
          // Real silence pauses close the mouth even if stretched phrase still spans it
          forceRestMouth = true;
        } else if (segV !== 'X') {
          const mapped = remap[segV] || segV;
          const emph = applyMouthEmphasis(mapped, audioFrameData.emphasis, false, true);
          mouthLetterOverride = emph.letter;
          mouthScaleOverride = emph.mouthScale;
        }
      }
    }

    const base = buildLipSyncFrameState({
      tq,
      fps: FPS,
      hold: effectiveHold,
      ang,
      mood: activePreset,
      set: mouthSet,
      rest: restMouth,
      remap,
      segs,
      blinks,
      bobs,
      enableBlink,
      enableBob,
      capabilities: bundle.capabilities,
      eyeOverride: [eyeR, eyeL],
      browOverride: [browR, browL],
      browYOverride: browY,
      mouthLetterOverride,
      mouthScaleOverride,
      forceRestMouth,
    });

    // Subtle extra head accent on loud audio peaks when bob is enabled
    if (loadedAudio && enableBob && audioFrameData.emphasis === 1 && audioFrameData.norm > 0.65) {
      base.expr.headDy = (base.expr.headDy || 0) - 3.5 * audioFrameData.norm;
      base.expr.hairDy = (base.expr.hairDy || 0) - 4.5 * audioFrameData.norm;
    }

    return base;
  }, [
    tq,
    effectiveHold,
    ang,
    activePreset,
    mouthSet,
    restMouth,
    remap,
    segs,
    blinks,
    bobs,
    enableBlink,
    enableBob,
    bundle.capabilities,
    eyeR,
    eyeL,
    browR,
    browL,
    browY,
    loadedAudio,
    audioDriverMode,
    audioFrameData,
    letterOptions,
  ]);

  // Render Cara + Busto canvases
  useEffect(() => {
    const views = getCameraViewsForBundle(bundle);
    const faceBox =
      bundle.rigDefinition.rigMode === 'aren_legacy'
        ? { x: 335 + (ang === 'fr' ? 82 : 0), y: 150, w: 300, h: 320 }
        : views.face;

    if (faceCvRef.current) {
      paintRigThumbnail(faceCvRef.current, bundle, frameInfo.expr, profile, faceBox, 360);
    }
    if (bustCvRef.current) {
      paintRigThumbnail(bustCvRef.current, bundle, frameInfo.expr, profile, views.bust, 320);
    }
  }, [bundle, profile, ang, frameInfo.expr]);

  const wordsGrouped = useMemo(() => {
    const groups: Array<{ word: number; items: Array<{ seg: (typeof segs)[0]; idx: number }> }> = [];
    segs.forEach((seg, idx) => {
      let g = groups.find((x) => x.word === seg.word);
      if (!g) {
        g = { word: seg.word, items: [] };
        groups.push(g);
      }
      g.items.push({ seg, idx });
    });
    return groups;
  }, [segs]);

  const seekTo = (nextTime: number) => {
    const clamped = Math.max(0, Math.min(total, nextTime));
    setTimeSec(clamped);
    if (audioElRef.current && loadedAudio) {
      audioElRef.current.currentTime = clamped;
    }
  };

  const emphasisLabel = !loadedAudio
    ? null
    : audioFrameData.norm < 0.06
      ? 'Silencio'
      : audioFrameData.emphasis === 1
        ? 'Fuerte (+)'
        : audioFrameData.emphasis === -1
          ? 'Suave (−)'
          : 'Normal';

  return (
    <div className={embedded ? 'space-y-4' : 'max-w-[1380px] mx-auto px-4 lg:px-6 py-6 space-y-5'}>
      {loadedAudio && (
        <audio
          ref={audioElRef}
          src={loadedAudio.url}
          preload="auto"
          className="hidden"
        />
      )}

      {/* Header row: Animation style + Angle */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-md-outline-variant pb-3">
        {embedded ? (
          <p className="text-xs text-md-on-surface-variant">
            Mezcla libremente ojos, cejas y juego de bocas · prueba en animación fluida o limitada con frase o audio real.
          </p>
        ) : (
          <div>
            <h1 className="text-xl font-semibold text-md-on-surface">Probar hablando</h1>
            <p className="text-xs text-md-on-surface-variant mt-1">
              Simulación fonética en español y respuesta por volumen real de audio.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Fluida / Limitada */}
          <div className="flex items-center gap-0.5 p-1 bg-md-surface-container border border-md-outline-variant rounded-xl">
            {(['limitada', 'fluida'] as AnimationStyle[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setAnimationStyle(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  animationStyle === st
                    ? 'bg-md-primary text-md-on-primary'
                    : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60'
                }`}
              >
                {st === 'limitada' ? 'Limitada' : 'Fluida'}
              </button>
            ))}
          </div>

          {animationStyle === 'limitada' && (
            <div className="flex items-center gap-0.5 p-1 bg-md-surface-container border border-md-outline-variant rounded-xl">
              {([1, 2, 3] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setLimitedCadence(h)}
                  className={`px-2 py-1 text-xs font-mono tabular-nums rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    limitedCadence === h
                      ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                      : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60'
                  }`}
                  title={`Cadencia On ${h}s`}
                >
                  {h}s
                </button>
              ))}
            </div>
          )}

          {/* Angle selector */}
          <div className="flex items-center gap-1 p-1 bg-md-surface-container border border-md-outline-variant rounded-xl">
            {availableAngles.map((angOpt) => (
              <button
                key={angOpt}
                type="button"
                onClick={() => onChangeAngle(angOpt)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  ang === angOpt
                    ? 'bg-md-secondary-container text-md-on-secondary-container'
                    : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high/60'
                }`}
              >
                {HEAD_ANGLE_LABELS[angOpt]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Dual Canvases + Playback + Waveform/Phonemes + Mouth Strip */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-md-surface-low border border-md-outline-variant rounded-xl overflow-hidden">
              <div className="px-3 py-2 border-b border-md-outline-variant flex items-center justify-between text-xs text-md-on-surface-variant">
                <span>Cara (Lip-Sync)</span>
                <span className="font-mono tabular-nums text-[11px] text-md-on-surface">
                  {animationStyle === 'fluida' ? 'Fluida · 24fps' : `Limitada · En ${limitedCadence}s`}
                </span>
              </div>
              <div className="stage-checker aspect-square flex items-center justify-center p-2">
                <canvas ref={faceCvRef} className="max-w-full max-h-full object-contain" />
              </div>
            </div>

            <div className="bg-md-surface-low border border-md-outline-variant rounded-xl overflow-hidden">
              <div className="px-3 py-2 border-b border-md-outline-variant flex items-center justify-between text-xs text-md-on-surface-variant">
                <span>Busto (Acento y Pelo)</span>
                {frameInfo.expr.mouthScale && frameInfo.expr.mouthScale !== 1 ? (
                  <span className="font-mono tabular-nums text-[11px] text-md-primary">
                    Escala boca {(frameInfo.expr.mouthScale * 100).toFixed(0)}%
                  </span>
                ) : (
                  <span className="font-mono tabular-nums text-[11px] text-md-on-surface-variant">100%</span>
                )}
              </div>
              <div className="stage-checker aspect-square flex items-center justify-center p-2">
                <canvas ref={bustCvRef} className="max-w-full max-h-full object-contain" />
              </div>
            </div>
          </div>

          {/* Playback + Waveform / Timeline */}
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!playing && timeSec >= total) seekTo(0);
                    setPlaying((p) => !p);
                  }}
                  className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary transition-all cursor-pointer whitespace-nowrap"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {playing ? 'Pausar' : 'Reproducir'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    seekTo(0);
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                  title="Al inicio"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                {loadedAudio && (
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                    title={muted ? 'Activar sonido' : 'Silenciar audio'}
                  >
                    {muted ? <VolumeX className="w-3.5 h-3.5 text-md-on-surface-variant" /> : <Volume2 className="w-3.5 h-3.5 text-md-primary" />}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-md-on-surface-variant font-mono tabular-nums">
                {loadedAudio && (
                  <span>
                    Vol: <strong className="text-md-on-surface">{Math.round(audioFrameData.norm * 100)}%</strong>
                    {emphasisLabel ? ` · ${emphasisLabel}` : ''}
                  </span>
                )}
                <span>
                  Fonema: <strong className="text-md-primary">{frameInfo.phoneme}</strong>
                </span>
                <span>
                  Boca: <strong className="text-amber-700 dark:text-amber-300">{frameInfo.mouthLetter}</strong>
                </span>
                <span>
                  f<strong className="text-md-on-surface">{frameIdx}</strong>
                </span>
              </div>
            </div>

            {/* Interactive Waveform when audio is loaded */}
            {loadedAudio ? (
              <div className="space-y-1.5">
                <div
                  className="relative h-14 bg-md-surface-lowest border border-md-outline-variant rounded-lg px-1 flex items-center gap-[2px] cursor-pointer overflow-hidden"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    seekTo(u * total);
                  }}
                  title="Clic para saltar a cualquier punto del audio"
                >
                  {loadedAudio.envelope.waveformBars.map((bar, idx) => {
                    const barTime = (idx / loadedAudio.envelope.waveformBars.length) * total;
                    const barFrame = Math.min(
                      loadedAudio.envelope.frameEmphasis.length - 1,
                      Math.floor(barTime * FPS)
                    );
                    const emph = loadedAudio.envelope.frameEmphasis[barFrame] ?? 0;
                    const passed = barTime <= timeSec;
                    const colorClass = !passed
                      ? 'bg-md-outline-variant/80'
                      : emph === 1
                        ? 'bg-amber-500 dark:bg-amber-400'
                        : emph === -1
                          ? 'bg-sky-500/80 dark:bg-sky-400/75'
                          : 'bg-md-primary';
                    return (
                      <div
                        key={idx}
                        className={`flex-1 rounded-sm transition-colors ${colorClass}`}
                        style={{ height: `${Math.max(8, Math.round(bar * 92))}%` }}
                      />
                    );
                  })}
                  <div
                    className="absolute top-0 bottom-0 w-px bg-md-on-surface pointer-events-none"
                    style={{ left: `${Math.min(100, (timeSec / Math.max(0.01, total)) * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-md-on-surface-variant">
                  <span>{timeSec.toFixed(2)}s</span>
                  <span>
                    Azul: normal · Ámbar: fuerte (+) · Celeste: suave (−)
                  </span>
                  <span>{total.toFixed(2)}s</span>
                </div>
              </div>
            ) : (
              <input
                type="range"
                min={0}
                max={total}
                step={1 / FPS}
                value={timeSec}
                onChange={(e) => {
                  setPlaying(false);
                  seekTo(parseFloat(e.target.value));
                }}
                className="studio-slider"
              />
            )}

            {/* Clickable Word-by-Word Phoneme Strip */}
            {wordsGrouped.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1 max-h-28 overflow-y-auto studio-scroll">
                {wordsGrouped.map((wg) => (
                  <div
                    key={wg.word}
                    className="inline-flex items-center gap-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg px-1.5 py-0.5"
                  >
                    {wg.items.map(({ seg, idx }) => {
                      const active = idx === frameInfo.activeSegIndex;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setPlaying(false);
                            seekTo(seg.start + 0.01);
                          }}
                          className={`px-1 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                            active
                              ? 'bg-md-primary text-md-on-primary'
                              : 'text-md-on-surface hover:bg-md-surface-high'
                          }`}
                        >
                          {seg.txt}
                          <span className="text-[9px] opacity-70 ml-0.5">
                            {seg.pause ? '·' : seg.v}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Mouth Chart Strip */}
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-md-on-surface">
                Mouth Chart activo ({mouthSet})
              </span>
              <span className="text-[11px] text-md-on-surface-variant">
                Con los ojos y cejas actuales
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-9 gap-2">
              {(['X', ...letterOptions] as const).map((l) => (
                <ChartTile
                  key={l}
                  bundle={bundle}
                  profile={profile}
                  ang={ang}
                  letter={l}
                  mappedLetter={l === 'X' ? 'X' : remap[l] || l}
                  set={mouthSet}
                  rest={restMouth}
                  eyeR={eyeR}
                  eyeL={eyeL}
                  browR={browR}
                  browL={browL}
                  browY={browY}
                  active={frameInfo.phoneme === l}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Right: Audio, Phrase, Independent Face Controls, Cadence */}
        <div className="lg:col-span-5 space-y-4">
          {/* Audio Import & Built-in Volume Demo */}
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-md-on-surface">Audio para probar volúmenes</span>
              {loadedAudio && (
                <button
                  type="button"
                  onClick={() => replaceAudioState(null)}
                  className="inline-flex items-center gap-1 text-[11px] text-md-on-surface-variant hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Quitar audio
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                ref={audioFileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.ogg,.m4a,.webm"
                className="hidden"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = '';
                  void handleImportAudioFile(file);
                }}
              />
              <button
                type="button"
                disabled={audioBusy}
                onClick={() => audioFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-md-primary" />
                {audioBusy ? 'Analizando…' : 'Importar audio'}
              </button>
              <button
                type="button"
                onClick={handleLoadDemoAudio}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-md-secondary-container hover:brightness-105 border border-md-primary/40 text-md-on-secondary-container cursor-pointer whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Audio de prueba (volúmenes)
              </button>
            </div>

            {audioError && (
              <p className="text-[11px] text-rose-700 dark:text-rose-300">{audioError}</p>
            )}

            {loadedAudio ? (
              <div className="space-y-2.5 pt-2 border-t border-md-outline-variant">
                <div className="text-[11px] text-md-on-surface flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{loadedAudio.name}</span>
                  <span className="font-mono tabular-nums text-md-on-surface-variant shrink-0">
                    {loadedAudio.envelope.durationSec.toFixed(1)}s · {loadedAudio.envelope.hasDynamicRange ? 'Rango dinámico' : 'Nivel uniforme'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                  <button
                    type="button"
                    onClick={() => setAudioDriverMode('phrase_plus_audio')}
                    className={`py-1.5 px-2 text-[11px] rounded-md cursor-pointer whitespace-nowrap ${
                      audioDriverMode === 'phrase_plus_audio'
                        ? 'bg-md-primary text-md-on-primary font-medium'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    Frase + volumen real
                  </button>
                  <button
                    type="button"
                    onClick={() => setAudioDriverMode('audio_only')}
                    className={`py-1.5 px-2 text-[11px] rounded-md cursor-pointer whitespace-nowrap ${
                      audioDriverMode === 'audio_only'
                        ? 'bg-md-primary text-md-on-primary font-medium'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    Solo volumen real
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-md-on-surface-variant leading-snug">
                Importa un <span className="font-mono text-md-on-surface">.mp3 / .wav / .ogg</span> o carga el audio de prueba (suave → normal → fuerte) para ver cómo el volumen abre la boca y acentúa la cabeza.
              </p>
            )}
          </div>

          {/* Phrase Input (hidden only when audio_only is active) */}
          {(!loadedAudio || audioDriverMode === 'phrase_plus_audio') && (
            <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-4 space-y-2.5">
              <div className="text-xs font-medium text-md-on-surface">Frase de diálogo</div>
              <textarea
                rows={2}
                value={phraseInput}
                onChange={(e) => setPhraseInput(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary resize-none"
              />
              <button
                type="button"
                onClick={() => {
                  setAppliedPhrase(phraseInput);
                  seekTo(0);
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface cursor-pointer"
              >
                Aplicar frase
              </button>
            </div>
          )}

          {/* Independent Face & Mouth Mixer */}
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-4 space-y-3.5">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-md-on-surface">Atajos rápidos de expresión</div>
              <div className="flex flex-wrap gap-1.5">
                {LIP_SYNC_MOODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleApplyPreset(m.id)}
                    className={`px-2.5 py-1 text-xs rounded-lg border cursor-pointer transition-colors ${
                      activePresetId === m.id
                        ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                    }`}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-md-on-surface-variant">
                Son solo puntos de partida: debajo puedes combinar ojos, cejas y juego de bocas por separado.
              </p>
            </div>

            {/* Mouth Chart + Rest Mouth */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-md-outline-variant">
              <label className="space-y-1">
                <span className="text-[11px] text-md-on-surface-variant">Juego de bocas</span>
                <div className="flex flex-wrap gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                  {caps.mouthCharts.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setMouthSet(s)}
                      className={`px-2 py-1 text-xs rounded-md cursor-pointer whitespace-nowrap ${
                        mouthSet === s ? 'bg-md-primary text-md-on-primary' : 'text-md-on-surface-variant hover:text-md-on-surface'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-md-on-surface-variant">Boca de reposo (X)</span>
                <select
                  value={restMouth}
                  onChange={(e) => setRestMouth(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                >
                  {restOptions.map((rm) => (
                    <option key={rm} value={rm}>
                      {formatMouthLabel(rm)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Independent Eyes */}
            <div className="space-y-1.5 pt-2 border-t border-md-outline-variant">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-md-on-surface font-medium">Ojos (independientes)</span>
                <button
                  type="button"
                  onClick={() => {
                    setEyesLinked((v) => {
                      const next = !v;
                      if (next) setEyeL(eyeR);
                      return next;
                    });
                  }}
                  className="inline-flex items-center gap-1 text-[10px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                >
                  {eyesLinked ? <Link2 className="w-3 h-3" /> : <Unlink2 className="w-3 h-3" />}
                  {eyesLinked ? 'Enlazados' : 'Asimétricos'}
                </button>
              </div>
              {eyesLinked ? (
                <select
                  value={eyeR}
                  onChange={(e) => {
                    const val = e.target.value as EyeState;
                    setEyeR(val);
                    setEyeL(val);
                  }}
                  className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                >
                  {eyeOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={eyeR}
                    onChange={(e) => setEyeR(e.target.value as EyeState)}
                    className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    aria-label="Ojo derecho"
                  >
                    {eyeOptions.map((opt) => (
                      <option key={opt} value={opt}>Der: {opt}</option>
                    ))}
                  </select>
                  <select
                    value={eyeL}
                    onChange={(e) => setEyeL(e.target.value as EyeState)}
                    className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    aria-label="Ojo izquierdo"
                  >
                    {eyeOptions.map((opt) => (
                      <option key={opt} value={opt}>Izq: {opt}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Independent Brows */}
            <div className="space-y-1.5 pt-2 border-t border-md-outline-variant">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-md-on-surface font-medium">Cejas (independientes)</span>
                <button
                  type="button"
                  onClick={() => {
                    setBrowsLinked((v) => {
                      const next = !v;
                      if (next) setBrowL(browR);
                      return next;
                    });
                  }}
                  className="inline-flex items-center gap-1 text-[10px] text-md-on-surface-variant hover:text-md-on-surface cursor-pointer"
                >
                  {browsLinked ? <Link2 className="w-3 h-3" /> : <Unlink2 className="w-3 h-3" />}
                  {browsLinked ? 'Enlazadas' : 'Asimétricas'}
                </button>
              </div>
              {browsLinked ? (
                <select
                  value={browR}
                  onChange={(e) => {
                    const val = e.target.value as BrowState;
                    setBrowR(val);
                    setBrowL(val);
                  }}
                  className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                >
                  {browOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={browR}
                    onChange={(e) => setBrowR(e.target.value as BrowState)}
                    className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    aria-label="Ceja derecha"
                  >
                    {browOptions.map((opt) => (
                      <option key={opt} value={opt}>Der: {opt}</option>
                    ))}
                  </select>
                  <select
                    value={browL}
                    onChange={(e) => setBrowL(e.target.value as BrowState)}
                    className="w-full px-2 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
                    aria-label="Ceja izquierda"
                  >
                    {browOptions.map((opt) => (
                      <option key={opt} value={opt}>Izq: {opt}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                <span className="text-[11px] text-md-on-surface-variant whitespace-nowrap">Altura cejas</span>
                <input
                  type="range"
                  min={-14}
                  max={14}
                  step={1}
                  value={browY}
                  onChange={(e) => setBrowY(parseInt(e.target.value, 10))}
                  className="studio-slider flex-1"
                />
                <span className="text-[11px] font-mono tabular-nums text-md-on-surface w-9 text-right">
                  {browY > 0 ? `+${browY}` : browY}
                </span>
              </div>
            </div>

            {/* Collapsible Phoneme Remap */}
            <div className="pt-2 border-t border-md-outline-variant">
              <button
                type="button"
                onClick={() => setShowRemap((v) => !v)}
                className="text-[11px] text-md-on-surface-variant hover:text-md-on-surface underline underline-offset-2 cursor-pointer"
              >
                {showRemap ? 'Ocultar equivalencia de fonemas (A–H)' : 'Ajustar equivalencia de fonemas (A–H)'}
              </button>
              {showRemap && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                  {letterOptions.map((l) => (
                    <label key={l} className="space-y-0.5">
                      <span className="block text-[10px] text-md-on-surface-variant font-mono">
                        {l} ({(RIG_CONSTANTS.sounds[l] || l).split(' ')[0]})
                      </span>
                      <select
                        value={remap[l] || l}
                        onChange={(e) =>
                          setRemap((prev) => ({ ...prev, [l]: e.target.value }))
                        }
                        className="w-full px-1.5 py-1 text-xs font-mono bg-md-surface-lowest border border-md-outline-variant rounded text-md-on-surface focus:outline-none focus:border-md-primary"
                      >
                        {letterOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Speed & Playback Toggles */}
          <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-md-on-surface">Velocidad</span>
              <div className="flex items-center gap-1 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                {([0.5, 1, 1.5] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpeed(sp)}
                    className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md cursor-pointer ${
                      speed === sp ? 'bg-md-primary text-md-on-primary' : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {sp}×
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-1 text-xs text-md-on-surface">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableBlink}
                  onChange={(e) => setEnableBlink(e.target.checked)}
                  className="accent-md-primary"
                />
                Parpadeo natural automático
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableBob}
                  onChange={(e) => setEnableBob(e.target.checked)}
                  className="accent-md-primary"
                />
                Acento de cabeza y retraso de cabello
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={loop}
                  onChange={(e) => setLoop(e.target.checked)}
                  className="accent-md-primary"
                />
                Repetir en bucle
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
