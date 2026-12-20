import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getAvailableAnglesFromCapabilities,
  resolveArmPoseForIntent,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from '../rig/armResolver';
import { DEFAULT_EXPRESSION, formatMouthLabel, HEAD_ANGLE_LABELS, RIG_CONSTANTS } from '../rig/defaultProfiles';
import {
  buildLipSyncFrameState,
  computeLipSyncTracks,
  LIP_SYNC_MOODS,
  tokenizePhrase,
} from '../rig/lipSync';
import { getCameraViewsForBundle, paintRigThumbnail } from '../rig/renderer';
import type { HeadAngle, MouthChartId, RigAssetBundle, RigPoseProfile } from '../types/rig';

interface MouthActionViewProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  ang: HeadAngle;
  onChangeAngle: (ang: HeadAngle) => void;
}

const FPS = 24;

interface ChartTileProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  ang: HeadAngle;
  letter: string;
  mappedLetter: string;
  set: MouthChartId;
  rest: string;
  moodEye: [typeof DEFAULT_EXPRESSION.eyeR, typeof DEFAULT_EXPRESSION.eyeL];
  moodBrow: [typeof DEFAULT_EXPRESSION.browR, typeof DEFAULT_EXPRESSION.browL];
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
  moodEye,
  moodBrow,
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
        eyeR: resolveEyeForBundle(caps, moodEye[0]),
        eyeL: resolveEyeForBundle(caps, moodEye[1]),
        browR: resolveBrowForBundle(caps, moodBrow[0]),
        browL: resolveBrowForBundle(caps, moodBrow[1]),
        armR: resolveArmPoseForIntent(caps, 'Right', ang === 'fr' ? 'rest' : 'point', undefined, ang),
        armL: resolveArmPoseForIntent(caps, 'Left', ang === 'fr' ? 'rest' : 'palm', undefined, ang),
      },
      profile,
      cropBox,
      130
    );
  }, [bundle, profile, ang, letter, mappedLetter, set, rest, moodEye, moodBrow, cropBox]);

  return (
    <div
      className={`rounded-md border overflow-hidden transition-colors ${
        active
          ? 'border-blue-500 bg-blue-600/15'
          : 'border-slate-800 bg-[#0F172A]'
      }`}
    >
      <div className="stage-checker aspect-[4/3] flex items-center justify-center p-1">
        <canvas ref={cvRef} className="max-w-full max-h-full object-contain" />
      </div>
      <div className="px-2 py-1 border-t border-slate-800/80 text-[11px]">
        <div className="font-mono font-medium text-slate-200">
          {letter}
          {letter !== 'X' && mappedLetter !== letter ? ` → ${mappedLetter}` : ''}
        </div>
        <div className="text-[10px] text-slate-400 truncate">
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
}: MouthActionViewProps) {
  const caps = bundle.capabilities;
  const restOptions =
    caps.restingMouths.length > 0
      ? caps.restingMouths
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? [...RIG_CONSTANTS.restingMouths]
        : ['Neutral'];
  const letterOptions =
    caps.mouthLetters.length > 0
      ? caps.mouthLetters
      : [...RIG_CONSTANTS.letters];

  const [phraseInput, setPhraseInput] = useState(
    'Hola, ¿qué tal? Soy Aren y hoy les voy a contar algo muy importante.'
  );
  const [appliedPhrase, setAppliedPhrase] = useState(
    'Hola, ¿qué tal? Soy Aren y hoy les voy a contar algo muy importante.'
  );
  const [moodId, setMoodId] = useState('neutro');
  const [mouthSet, setMouthSet] = useState<MouthChartId>(caps.mouthCharts[0] || 'Neutral');
  const [restMouth, setRestMouth] = useState(restOptions[0] || 'Neutral');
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
  const [speed, setSpeed] = useState<0.5 | 1 | 1.5>(1);
  const [hold, setHold] = useState<1 | 2 | 3>(2);
  const [enableBlink, setEnableBlink] = useState(true);
  const [enableBob, setEnableBob] = useState(true);
  const [loop, setLoop] = useState(true);

  const [playing, setPlaying] = useState(false);
  const [timeSec, setTimeSec] = useState(0);

  const faceCvRef = useRef<HTMLCanvasElement | null>(null);
  const bustCvRef = useRef<HTMLCanvasElement | null>(null);
  const lastRafRef = useRef<number>(0);

  useEffect(() => {
    if (caps.mouthCharts.length > 0 && !caps.mouthCharts.includes(mouthSet)) {
      setMouthSet(caps.mouthCharts[0]);
    }
    if (restOptions.length > 0 && !restOptions.includes(restMouth)) {
      setRestMouth(restOptions[0]);
    }
  }, [caps.mouthCharts, restOptions, mouthSet, restMouth]);

  const mood = useMemo(
    () => LIP_SYNC_MOODS.find((m) => m.id === moodId) || LIP_SYNC_MOODS[0],
    [moodId]
  );

  const { segs, total } = useMemo(() => tokenizePhrase(appliedPhrase), [appliedPhrase]);
  const { blinks, bobs } = useMemo(
    () => computeLipSyncTracks(segs, total),
    [segs, total]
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

  const handleSelectMood = (id: string) => {
    const m = LIP_SYNC_MOODS.find((x) => x.id === id) || LIP_SYNC_MOODS[0];
    setMoodId(m.id);
    setMouthSet(caps.mouthCharts.includes(m.set) ? m.set : caps.mouthCharts[0] || m.set);
    setRestMouth(resolveRestMouthForBundle(caps, m.rest));
    setRemap({ ...m.remap });
  };

  // Playback loop
  useEffect(() => {
    if (!playing) return;
    lastRafRef.current = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastRafRef.current) / 1000);
      lastRafRef.current = now;
      setTimeSec((prev) => {
        const next = prev + dt * speed;
        if (next >= total) {
          if (loop) return 0;
          setPlaying(false);
          return total;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, total, loop]);

  const frameIdx = Math.floor(timeSec * FPS);
  const quantizedFrame = Math.floor(frameIdx / hold) * hold;
  const tq = quantizedFrame / FPS;

  const frameInfo = useMemo(
    () =>
      buildLipSyncFrameState({
        tq,
        fps: FPS,
        hold,
        ang,
        mood,
        set: mouthSet,
        rest: restMouth,
        remap,
        segs,
        blinks,
        bobs,
        enableBlink,
        enableBob,
        capabilities: bundle.capabilities,
      }),
    [tq, hold, ang, mood, mouthSet, restMouth, remap, segs, blinks, bobs, enableBlink, enableBob, bundle.capabilities]
  );

  // Render Cara + Busto canvases
  useEffect(() => {
    const views = getCameraViewsForBundle(bundle);
    const faceBox =
      bundle.rigDefinition.rigMode === 'aren_legacy'
        ? { x: 335 + (ang === 'fr' ? 82 : 0), y: 150, w: 300, h: 320 }
        : views.face;

    if (faceCvRef.current) {
      paintRigThumbnail(
        faceCvRef.current,
        bundle,
        frameInfo.expr,
        profile,
        faceBox,
        360
      );
    }
    if (bustCvRef.current) {
      paintRigThumbnail(
        bustCvRef.current,
        bundle,
        frameInfo.expr,
        profile,
        views.bust,
        320
      );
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

  return (
    <div className="max-w-[1320px] mx-auto px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            Mouth Chart en Acción (Lip-Sync 2D)
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Simulación fonética en español sobre tus mouth charts (Neutral / Smirk), con parpadeo aleatorio, acento de cabeza y retraso de pelo en animación limitada.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#141C2B] border border-slate-800 rounded-md">
          {availableAngles.map((angOpt) => (
            <button
              key={angOpt}
              type="button"
              onClick={() => onChangeAngle(angOpt)}
              className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
                ang === angOpt ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {HEAD_ANGLE_LABELS[angOpt]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Dual Canvases + Scrubber + Phoneme Timeline */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-[#141C2B] border border-slate-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-800 text-xs text-slate-400">
                Encuadre Cara (Lip-Sync)
              </div>
              <div className="stage-checker aspect-square flex items-center justify-center p-2">
                <canvas ref={faceCvRef} className="max-w-full max-h-full object-contain" />
              </div>
            </div>

            <div className="bg-[#141C2B] border border-slate-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-800 text-xs text-slate-400">
                Encuadre Busto (Acento y Pelo)
              </div>
              <div className="stage-checker aspect-square flex items-center justify-center p-2">
                <canvas ref={bustCvRef} className="max-w-full max-h-full object-contain" />
              </div>
            </div>
          </div>

          {/* Playback Controls */}
          <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!playing && timeSec >= total) setTimeSec(0);
                    setPlaying((p) => !p);
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {playing ? 'Pausar' : 'Reproducir'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setTimeSec(0);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Al inicio
                </button>
              </div>

              <div className="flex items-center gap-4 text-xs text-slate-400 font-mono tabular-nums">
                <span>
                  Letras: <strong className="text-slate-100">{frameInfo.segText}</strong>
                </span>
                <span>
                  Fonema: <strong className="text-blue-300">{frameInfo.phoneme}</strong>
                </span>
                <span>
                  Boca: <strong className="text-amber-300">{frameInfo.mouthLetter}</strong>
                </span>
                <span>
                  Cuadro: <strong className="text-slate-100">{frameIdx}</strong>
                </span>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={total}
              step={1 / FPS}
              value={timeSec}
              onChange={(e) => {
                setPlaying(false);
                setTimeSec(parseFloat(e.target.value));
              }}
              className="studio-slider"
            />

            {/* Clickable Word-by-Word Phoneme Strip */}
            <div className="flex flex-wrap gap-2 pt-1 max-h-32 overflow-y-auto studio-scroll">
              {wordsGrouped.map((wg) => (
                <div
                  key={wg.word}
                  className="inline-flex items-center gap-0.5 bg-[#0F172A] border border-slate-800 rounded px-1.5 py-1"
                >
                  {wg.items.map(({ seg, idx }) => {
                    const active = idx === frameInfo.activeSegIndex;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setTimeSec(seg.start + 0.01);
                        }}
                        className={`px-1 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-300 hover:bg-slate-800'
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
          </div>

          {/* Live Mouth Chart Strip */}
          <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-4 space-y-3">
            <div className="text-xs font-medium text-slate-200">
              Mouth Chart de este ánimo ({mouthSet})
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
                  moodEye={mood.eye}
                  moodBrow={mood.brow}
                  active={frameInfo.phoneme === l}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Right: Phrase, Mood, Phoneme Remap, Cadence */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-4 space-y-3">
            <div className="text-xs font-medium text-slate-200">Frase de diálogo</div>
            <textarea
              rows={3}
              value={phraseInput}
              onChange={(e) => setPhraseInput(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#0F172A] border border-slate-700/70 rounded text-slate-100 focus:outline-none focus:border-blue-500 resize-none"
            />
            <button
              type="button"
              onClick={() => {
                setAppliedPhrase(phraseInput);
                setTimeSec(0);
              }}
              className="px-3 py-1.5 text-xs font-medium rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 cursor-pointer"
            >
              Aplicar frase
            </button>
          </div>

          <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-4 space-y-3">
            <div className="text-xs font-medium text-slate-200">Estado de ánimo y Mouth Chart</div>
            <div className="flex flex-wrap gap-1.5">
              {LIP_SYNC_MOODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMood(m.id)}
                  className={`px-2.5 py-1 text-xs rounded border cursor-pointer transition-colors ${
                    moodId === m.id
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-700/70 bg-[#0F172A] text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-400">{mood.hint}</p>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Boca de reposo (X)</span>
                <select
                  value={restMouth}
                  onChange={(e) => setRestMouth(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs bg-[#0F172A] border border-slate-700/70 rounded text-slate-100"
                >
                  {restOptions.map((rm) => (
                    <option key={rm} value={rm}>
                      {formatMouthLabel(rm)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">Juego de bocas</span>
                <div className="flex flex-wrap gap-1 p-0.5 bg-[#0F172A] border border-slate-800 rounded">
                  {bundle.capabilities.mouthCharts.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setMouthSet(s)}
                      className={`px-2.5 py-1 text-xs rounded cursor-pointer whitespace-nowrap ${
                        mouthSet === s ? 'bg-blue-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="text-[11px] text-slate-400">Equivalencia por fonema (A–H)</div>
              <div className="grid grid-cols-4 gap-2">
                {letterOptions.map((l) => (
                  <label key={l} className="space-y-0.5">
                    <span className="block text-[10px] text-slate-400 font-mono">
                      {l} ({(RIG_CONSTANTS.sounds[l] || l).split(' ')[0]})
                    </span>
                    <select
                      value={remap[l] || l}
                      onChange={(e) =>
                        setRemap((prev) => ({ ...prev, [l]: e.target.value }))
                      }
                      className="w-full px-1.5 py-1 text-xs font-mono bg-[#0F172A] border border-slate-700/70 rounded text-slate-100"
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
            </div>
          </div>

          <div className="bg-[#141C2B] border border-slate-800 rounded-lg p-4 space-y-3">
            <div className="text-xs font-medium text-slate-200">Ritmo y Animación Limitada</div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">Velocidad</span>
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#0F172A] border border-slate-800 rounded">
                  {([0.5, 1, 1.5] as const).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={`py-1 text-xs font-mono rounded cursor-pointer ${
                        speed === sp ? 'bg-blue-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      {sp}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">Exposición (24fps)</span>
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#0F172A] border border-slate-800 rounded">
                  {([1, 2, 3] as const).map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHold(h)}
                      className={`py-1 text-xs rounded cursor-pointer ${
                        hold === h ? 'bg-blue-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      En {h}s
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1 text-xs text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableBlink}
                  onChange={(e) => setEnableBlink(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
                />
                Parpadeo natural (Upper-Closed → Closed → Upper-Closed)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableBob}
                  onChange={(e) => setEnableBob(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
                />
                Golpe de cabeza al inicio de palabras + retraso de cabello
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={loop}
                  onChange={(e) => setLoop(e.target.checked)}
                  className="rounded border-slate-700 bg-[#0F172A] text-blue-500"
                />
                Repetir diálogo en bucle
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
