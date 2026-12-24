import {
  ArrowDown,
  ArrowUp,
  Camera,
  Copy,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Wand2,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useOnlineStatus } from '../hooks/usePWA';
import {
  ANIMATED_GESTURE_CATEGORIES,
  ANIMATED_GESTURE_CHANNEL_LABELS,
  ANIMATED_GESTURE_EXIT_LABELS,
  ANIMATED_GESTURE_MOUTH_MODE_LABELS,
  ANIMATED_GESTURE_TRANSITION_LABELS,
  buildAnimatedGestureKeyframeFromExpression,
  getAnimatedGestureDurationSec,
  hasSeparatePupils,
  MAX_ANIMATED_GESTURE_KEYFRAMES,
  validateAndNormalizeAnimatedGesture,
} from '../rig/animatedGestures';
import { HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import { getAvailableAnglesFromCapabilities } from '../rig/armResolver';
import { buildMorphologyGuidanceForAi } from '../rig/morphologySemantics';
import type {
  AnimatedGestureCategory,
  AnimatedGestureChannel,
  AnimatedGestureExitMode,
  AnimatedGestureKeyframe,
  AnimatedGestureMouthMode,
  AnimatedGesturePreset,
  AnimatedGestureTransition,
  ExpressionState,
  HeadAngle,
  ReactionFlag,
  RigAssetBundle,
  StandardArmIntent,
  TearLevel,
} from '../types/rig';

const WORKSHOP_REACTION_LABELS: Record<ReactionFlag, string> = {
  blush: 'Rubor',
  foreheadShadow: 'Sombra frente',
  sweatDrop: 'Gota de sudor',
  angerVein: 'Vena enojo',
};

interface GestureWorkshopCreatorProps {
  bundle: RigAssetBundle;
  draft: AnimatedGesturePreset;
  onChangeDraft: (next: AnimatedGesturePreset) => void;
  isEditingExisting?: boolean;
  onStartNewDraft?: () => void;
  subModeSignal?: { mode: 'ai' | 'manual'; seq: number };
  currentStudioExpr?: ExpressionState;
  previewAng: HeadAngle;
  previewFlipX: boolean;
  onChangePreviewAng: (ang: HeadAngle) => void;
  onTogglePreviewFlipX: () => void;
  activeKeyframeIndex: number;
  onJumpToKeyframe: (idx: number) => void;
  onSavePreset: (preset: AnimatedGesturePreset) => void;
}

const AI_QUICK_IDEAS = [
  'Risa nerviosa corta',
  'Ladeo de duda curioso',
  'Asentir expresivo en 3/4',
  'Balanceo lateral alegre',
  'Reverencia rápida de saludo',
  'Suspiro echando hombros adelante',
  'Sobresalto echándose atrás',
  'Saludo rápido con la mano',
  'Doble vistazo sorprendido',
  'Muletilla pensando',
];

const ARM_INTENT_LABELS: Record<StandardArmIntent, string> = {
  rest: 'Reposo (0°)',
  palm: 'Palma (45°)',
  point: 'Señalar / Alta (75°)',
  waist: 'Cintura',
};

export function createEmptyGestureDraft(): AnimatedGesturePreset {
  return {
    id: `ag_custom_${Date.now().toString(36)}`,
    name: 'Nuevo gesto',
    category: 'Personalizado',
    description: '',
    isBuiltIn: false,
    channels: ['headBody'],
    mouthMode: 'none',
    exitMode: 'return_to_base',
    loopable: false,
    defaultRepeats: 1,
    keyframes: [
      {
        id: `kf_${Date.now()}_0`,
        label: 'Anticipación',
        durationFrames: 4,
        transition: 'bounce',
        headPitchDelta: -0.18,
        headDy: -4,
      },
      {
        id: `kf_${Date.now()}_1`,
        label: 'Pose clave',
        durationFrames: 6,
        transition: 'smear',
        headPitchDelta: 0.32,
        headDy: 6,
      },
    ],
  };
}

export function GestureWorkshopCreator({
  bundle,
  draft,
  onChangeDraft,
  isEditingExisting = false,
  onStartNewDraft,
  subModeSignal,
  currentStudioExpr,
  previewAng,
  previewFlipX,
  onChangePreviewAng,
  onTogglePreviewFlipX,
  activeKeyframeIndex,
  onJumpToKeyframe,
  onSavePreset,
}: GestureWorkshopCreatorProps) {
  const [subMode, setSubMode] = useState<'ai' | 'manual'>('ai');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNotices, setAiNotices] = useState<string[]>([]);
  const [captureDurationFrames, setCaptureDurationFrames] = useState(6);
  const [captureTransition, setCaptureTransition] = useState<AnimatedGestureTransition>('smear');
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (subModeSignal && subModeSignal.seq > 0) {
      setSubMode(subModeSignal.mode);
    }
  }, [subModeSignal?.seq, subModeSignal?.mode]);

  const caps = bundle.capabilities;
  const pupilsOk = hasSeparatePupils(caps, bundle.nodes);
  const availableAngles = getAvailableAnglesFromCapabilities(caps);
  const hasArms = caps.armPosesRight.length > 0 || caps.armPosesLeft.length > 0;
  const hasEyes = caps.eyeStates.length > 0;
  const hasBrows = caps.hasBrows && caps.browStates.length > 0;
  const hasMouth = caps.restingMouths.length > 0 || caps.mouthCharts.length > 0;

  const updateDraft = (patch: Partial<AnimatedGesturePreset>) => {
    onChangeDraft({ ...draft, ...patch });
  };

  const toggleChannel = (ch: AnimatedGestureChannel) => {
    const exists = draft.channels.includes(ch);
    const next = exists
      ? draft.channels.filter((c) => c !== ch)
      : [...draft.channels, ch];
    if (next.length === 0) return;
    const nextMouthMode =
      ch === 'mouth' && !exists && draft.mouthMode === 'none'
        ? 'silence_only'
        : ch === 'mouth' && exists
          ? 'none'
          : draft.mouthMode;
    updateDraft({ channels: next, mouthMode: nextMouthMode });
  };

  const updateKeyframe = (idx: number, patch: Partial<AnimatedGestureKeyframe>) => {
    const next = draft.keyframes.map((kf, i) => (i === idx ? { ...kf, ...patch } : kf));
    updateDraft({ keyframes: next });
  };

  const addKeyframe = () => {
    if (draft.keyframes.length >= MAX_ANIMATED_GESTURE_KEYFRAMES) return;
    const last = draft.keyframes[draft.keyframes.length - 1];
    const nextKf: AnimatedGestureKeyframe = last
      ? { ...last, id: `kf_${Date.now()}_${draft.keyframes.length}`, label: `Pose ${draft.keyframes.length + 1}` }
      : {
          id: `kf_${Date.now()}_0`,
          label: 'Pose 1',
          durationFrames: 4,
          transition: 'hold',
        };
    const next = [...draft.keyframes, nextKf];
    updateDraft({ keyframes: next });
    onJumpToKeyframe(next.length - 1);
  };

  const duplicateKeyframe = (idx: number) => {
    if (draft.keyframes.length >= MAX_ANIMATED_GESTURE_KEYFRAMES) return;
    const src = draft.keyframes[idx];
    const copy: AnimatedGestureKeyframe = {
      ...src,
      id: `kf_${Date.now()}_dup`,
      label: `${src.label} (copia)`,
    };
    const next = [...draft.keyframes];
    next.splice(idx + 1, 0, copy);
    updateDraft({ keyframes: next });
    onJumpToKeyframe(idx + 1);
  };

  const removeKeyframe = (idx: number) => {
    if (draft.keyframes.length <= 1) return;
    updateDraft({ keyframes: draft.keyframes.filter((_, i) => i !== idx) });
  };

  const moveKeyframe = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.keyframes.length) return;
    const next = [...draft.keyframes];
    [next[idx], next[target]] = [next[target], next[idx]];
    updateDraft({ keyframes: next });
    onJumpToKeyframe(target);
  };

  const handleCaptureCurrentPose = () => {
    if (!currentStudioExpr || draft.keyframes.length >= MAX_ANIMATED_GESTURE_KEYFRAMES) return;
    const cap = buildAnimatedGestureKeyframeFromExpression(
      currentStudioExpr,
      caps,
      bundle.nodes,
      {
        label: `Pose ${draft.keyframes.length + 1}`,
        durationFrames: captureDurationFrames,
        transition: captureTransition,
        rigDefinition: bundle.rigDefinition,
      }
    );
    const mergedChannels = Array.from(
      new Set<AnimatedGestureChannel>([...draft.channels, ...cap.suggestedChannels])
    );
    const nextMouthMode =
      mergedChannels.includes('mouth') && draft.mouthMode === 'none'
        ? 'silence_only'
        : draft.mouthMode;
    const nextKeyframes = [...draft.keyframes, cap.keyframe];
    updateDraft({
      keyframes: nextKeyframes,
      channels: mergedChannels,
      mouthMode: nextMouthMode,
    });
    if (availableAngles.includes(cap.previewAng) && cap.previewAng !== previewAng) {
      onChangePreviewAng(cap.previewAng);
    }
    if (cap.previewFlipX !== previewFlipX) {
      onTogglePreviewFlipX();
    }
    onJumpToKeyframe(nextKeyframes.length - 1);
    setCaptureNotice(
      `Pose #${nextKeyframes.length} capturada (${HEAD_ANGLE_LABELS[cap.previewAng]}, ${cap.keyframe.durationFrames}f, ${cap.keyframe.transition}).`
    );
    setTimeout(() => setCaptureNotice(null), 3500);
  };

  const handleGenerateWithAi = async () => {
    const text = aiPrompt.trim();
    if (!text) return;
    setAiBusy(true);
    setAiError(null);
    setAiNotices([]);
    try {
      const morphologyGuidance = buildMorphologyGuidanceForAi(caps, bundle.rigDefinition);
      const rigSnapshot = {
        rigName: bundle.rigDefinition.name,
        availableViews: availableAngles,
        hasSeparatePupils: pupilsOk,
        pupilTypes: caps.pupilTypes || [],
        hasBrows,
        hasArms,
        hasSmallTears: Boolean(caps.hasSmallTears),
        hasBigTears: Boolean(caps.hasBigTears),
        reactions: caps.reactions || [],
        eyeStates: caps.eyeStates,
        closedEyeStates: caps.closedEyeStates || [],
        browStates: caps.browStates,
        mouthCharts: caps.mouthCharts,
        restingMouths: caps.restingMouths,
        armIntents: ['rest', 'palm', 'point', 'waist'],
        morphologyGuidance,
        ...(bundle.rigDefinition.variantAiNotes
          ? { variantAiNotes: bundle.rigDefinition.variantAiNotes }
          : {}),
      };
      const res = await fetch('/api/studio/suggest-gesture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction: text, rigSnapshot }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        result?: unknown;
      };
      if (!res.ok) {
        setAiError(data.error || 'No se pudo generar el gesto con IA.');
        return;
      }
      const checked = validateAndNormalizeAnimatedGesture(data.result, bundle);
      if (!checked.ok) {
        setAiError(checked.error);
        return;
      }
      onChangeDraft(checked.preset);
      setAiNotices(checked.notices);
      onJumpToKeyframe(0);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error de red al consultar IA.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleSave = () => {
    const trimmed = draft.name.trim() || 'Gesto personalizado';
    const usesPupils =
      draft.channels.includes('eyes') &&
      draft.keyframes.some(
        (kf) =>
          Math.abs(kf.gxDelta ?? 0) > 0.1 ||
          Math.abs(kf.gyDelta ?? 0) > 0.1 ||
          (kf.pupR && kf.pupR !== 'auto') ||
          (kf.pupL && kf.pupL !== 'auto')
      );
    const toSave: AnimatedGesturePreset = {
      ...draft,
      id: draft.isBuiltIn ? `ag_copy_${Date.now().toString(36)}` : draft.id,
      name: trimmed,
      isBuiltIn: false,
      requires: {
        ...(usesPupils ? { requireSeparatePupils: true, requireEyes: true } : {}),
        ...(draft.channels.includes('eyes') ? { requireEyes: true } : {}),
        ...(draft.channels.includes('brows') ? { requireBrows: true } : {}),
        ...(draft.channels.includes('mouth') ? { requireMouth: true } : {}),
        ...(draft.channels.includes('arms') ? { requireArms: true } : {}),
      },
    };
    onSavePreset(toSave);
  };

  const channelAvailability: Record<AnimatedGestureChannel, boolean> = {
    headBody: true,
    eyes: hasEyes,
    brows: hasBrows,
    mouth: hasMouth,
    arms: hasArms,
    effects: true,
  };

  return (
    <div className="space-y-4">
      {isEditingExisting && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-amber-600/40 dark:border-amber-500/40 bg-amber-500/12 text-[11px] text-amber-800 dark:text-amber-100">
          <span className="truncate">Editando gesto existente (se conserva su ID).</span>
          {onStartNewDraft && (
            <button
              type="button"
              onClick={onStartNewDraft}
              className="px-2 py-0.5 rounded-md border border-amber-600/45 dark:border-amber-400/50 bg-md-surface-lowest hover:bg-md-surface-container text-amber-800 dark:text-amber-100 cursor-pointer shrink-0"
            >
              Nuevo
            </button>
          )}
        </div>
      )}
      {/* Sub-mode switch: AI vs Poses clave */}
      <div className="grid grid-cols-2 gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
        <button
          type="button"
          onClick={() => setSubMode('ai')}
          className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
            subMode === 'ai'
              ? 'bg-md-primary text-md-on-primary'
              : 'text-md-on-surface-variant hover:text-md-on-surface'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Crear con IA
        </button>
        <button
          type="button"
          onClick={() => setSubMode('manual')}
          className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
            subMode === 'manual'
              ? 'bg-md-primary text-md-on-primary'
              : 'text-md-on-surface-variant hover:text-md-on-surface'
          }`}
        >
          <Wand2 className="w-3.5 h-3.5" />
          Por poses clave
        </button>
      </div>

      {/* Preview-only view picker */}
      <div className="p-2.5 rounded-lg border border-md-outline-variant bg-md-surface-lowest space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-md-on-surface-variant">
          <span>Vista previa (no se fija en el gesto)</span>
          <button
            type="button"
            onClick={onTogglePreviewFlipX}
            className={`px-1.5 py-0.5 rounded-md border text-[10px] cursor-pointer transition-colors ${
              previewFlipX
                ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                : 'border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface'
            }`}
          >
            {previewFlipX ? 'Espejado' : 'Original'}
          </button>
        </div>
        <div className="flex flex-wrap gap-1">
          {availableAngles.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => onChangePreviewAng(a)}
              className={`px-2 py-1 text-[11px] rounded-md border cursor-pointer transition-colors ${
                previewAng === a
                  ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                  : 'border-md-outline-variant text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              {HEAD_ANGLE_LABELS[a]}
            </button>
          ))}
        </div>
      </div>

      {subMode === 'ai' && (
        <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-3 space-y-2.5">
          <div className="text-xs font-medium text-md-on-surface">
            Describe la animación o muletilla
          </div>
          <textarea
            rows={2}
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="Ej.: risa nerviosa corta mirando a un lado y volviendo..."
            className="w-full px-2.5 py-1.5 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface placeholder:text-md-on-surface-variant/60 resize-none focus:outline-none focus:border-md-primary"
          />
          <div className="flex flex-wrap gap-1">
            {AI_QUICK_IDEAS.map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => setAiPrompt(idea)}
                className="px-2 py-0.5 text-[10px] rounded-md border border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant hover:bg-md-surface-container hover:text-md-on-surface cursor-pointer transition-colors"
              >
                {idea}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={aiBusy || !aiPrompt.trim() || !isOnline}
            onClick={handleGenerateWithAi}
            className="w-full py-2 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-md-on-primary flex items-center justify-center gap-1.5 cursor-pointer transition-all"
          >
            {!isOnline ? (
              <>
                <WifiOff className="w-3.5 h-3.5" />
                Proponer con IA (Requiere conexión)
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                {aiBusy ? 'Generando propuesta…' : 'Proponer con IA'}
              </>
            )}
          </button>
          {!isOnline && (
            <div className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/12 border border-amber-600/35 dark:border-amber-500/35 rounded-lg px-2.5 py-1.5">
              Sin conexión: usa «Por poses clave» arriba para crear gestos animados 100 % en local.
            </div>
          )}
          {aiError && (
            <div className="text-[11px] text-rose-700 dark:text-rose-200 bg-rose-500/12 border border-rose-600/35 dark:border-rose-500/35 rounded-lg px-2.5 py-1.5">
              {aiError}
            </div>
          )}
          {aiNotices.length > 0 && (
            <div className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/12 border border-amber-600/40 dark:border-amber-500/35 rounded-lg px-2.5 py-1.5 space-y-0.5">
              {aiNotices.map((n, i) => (
                <div key={i}>• {n}</div>
              ))}
            </div>
          )}
          <div className="text-[10px] text-md-on-surface-variant">
            La propuesta se reproduce al instante a la derecha; ajústala en «Por poses clave» antes de guardar.
          </div>
        </div>
      )}

      {/* Common preset metadata & channel rules */}
      <div className="bg-md-surface-low border border-md-outline-variant rounded-xl p-3 space-y-3">
        <div className="grid grid-cols-[1fr_118px] gap-2">
          <label className="space-y-1">
            <span className="text-[10px] text-md-on-surface-variant">Nombre</span>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => updateDraft({ name: e.target.value })}
              className="w-full px-2 py-1 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-md-on-surface-variant">Categoría</span>
            <select
              value={draft.category}
              onChange={(e) => updateDraft({ category: e.target.value as AnimatedGestureCategory })}
              className="w-full px-2 py-1 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
            >
              {ANIMATED_GESTURE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-1.5">
          <span className="text-[10px] text-md-on-surface-variant block">
            Canales que controla este gesto
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(ANIMATED_GESTURE_CHANNEL_LABELS) as AnimatedGestureChannel[]).map(
              (ch) => {
                const available = channelAvailability[ch];
                if (!available) return null;
                const checked = draft.channels.includes(ch);
                return (
                  <label
                    key={ch}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] cursor-pointer transition-colors ${
                      checked
                        ? 'border-md-primary/60 bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleChannel(ch)}
                      className="accent-md-primary"
                    />
                    <span className="truncate">{ANIMATED_GESTURE_CHANNEL_LABELS[ch]}</span>
                  </label>
                );
              }
            )}
          </div>
          {draft.channels.includes('eyes') && !pupilsOk && (
            <div className="text-[10px] text-amber-800 dark:text-amber-300">
              Este personaje no tiene pupila separada: usa estados de párpado, no desplazamiento de pupila.
            </div>
          )}
        </div>

        {draft.channels.includes('mouth') && (
          <label className="space-y-1 block">
            <span className="text-[10px] text-md-on-surface-variant">Boca frente al lip-sync</span>
            <select
              value={draft.mouthMode}
              onChange={(e) =>
                updateDraft({ mouthMode: e.target.value as AnimatedGestureMouthMode })
              }
              className="w-full px-2 py-1 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
            >
              {(Object.keys(ANIMATED_GESTURE_MOUTH_MODE_LABELS) as AnimatedGestureMouthMode[]).map(
                (m) => (
                  <option key={m} value={m}>
                    {ANIMATED_GESTURE_MOUTH_MODE_LABELS[m]}
                  </option>
                )
              )}
            </select>
          </label>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-[10px] text-md-on-surface-variant">Al terminar</span>
            <select
              value={draft.exitMode}
              onChange={(e) => updateDraft({ exitMode: e.target.value as AnimatedGestureExitMode })}
              className="w-full px-2 py-1 text-xs bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
            >
              {(Object.keys(ANIMATED_GESTURE_EXIT_LABELS) as AnimatedGestureExitMode[]).map((m) => (
                <option key={m} value={m}>
                  {ANIMATED_GESTURE_EXIT_LABELS[m]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 pt-4 text-[11px] text-md-on-surface cursor-pointer">
            <input
              type="checkbox"
              checked={draft.loopable}
              onChange={(e) => updateDraft({ loopable: e.target.checked })}
              className="accent-md-primary"
            />
            <span>Repetible (ciclo)</span>
          </label>
        </div>
      </div>

      {/* Keyframe cards (compact vertical strip, max 8) */}
      {subMode === 'manual' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-md-on-surface">
              Poses clave ({draft.keyframes.length}/{MAX_ANIMATED_GESTURE_KEYFRAMES}) ·{' '}
              <span className="font-mono tabular-nums">
                {getAnimatedGestureDurationSec(draft, 1).toFixed(2)}s
              </span>
            </span>
            <button
              type="button"
              disabled={draft.keyframes.length >= MAX_ANIMATED_GESTURE_KEYFRAMES}
              onClick={addKeyframe}
              className="px-2 py-1 text-[11px] rounded-md border border-md-primary/50 bg-md-secondary-container hover:brightness-110 disabled:opacity-40 text-md-on-secondary-container flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Vacía
            </button>
          </div>

          {currentStudioExpr && (
            <div className="p-2 rounded-lg bg-md-surface-lowest border border-md-outline-variant space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[10px] text-md-on-surface-variant">
                <span>
                  Estudio: <strong className="text-md-on-surface">{HEAD_ANGLE_LABELS[currentStudioExpr.ang]}</strong>
                  {currentStudioExpr.flipX ? ' (volteada)' : ''} · Ojos {currentStudioExpr.eyeR}
                </span>
              </div>
              <div className="grid grid-cols-[64px_1fr_auto] gap-1.5 items-end">
                <label className="space-y-0.5">
                  <span className="text-[9px] text-md-on-surface-variant block">Dur. (f)</span>
                  <input
                    type="number"
                    min={1}
                    max={48}
                    value={captureDurationFrames}
                    onChange={(e) =>
                      setCaptureDurationFrames(Math.max(1, Math.min(48, Number(e.target.value) || 6)))
                    }
                    className="w-full px-1.5 py-1 text-[11px] font-mono tabular-nums bg-md-surface-low border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9px] text-md-on-surface-variant block">Transición</span>
                  <select
                    value={captureTransition}
                    onChange={(e) =>
                      setCaptureTransition(e.target.value as AnimatedGestureTransition)
                    }
                    className="w-full px-1.5 py-1 text-[11px] bg-md-surface-low border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                  >
                    {(
                      Object.keys(
                        ANIMATED_GESTURE_TRANSITION_LABELS
                      ) as AnimatedGestureTransition[]
                    ).map((tr) => (
                      <option key={tr} value={tr}>
                        {ANIMATED_GESTURE_TRANSITION_LABELS[tr]}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={draft.keyframes.length >= MAX_ANIMATED_GESTURE_KEYFRAMES}
                  onClick={handleCaptureCurrentPose}
                  title="Captura el estado actual de Estudio (ojos, cejas, boca, brazos, giros) como nueva pose clave"
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-cyan-700 hover:bg-cyan-600 disabled:opacity-40 text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Camera className="w-3 h-3" />
                  Capturar pose actual
                </button>
              </div>
              {captureNotice && (
                <div className="text-[10px] text-cyan-800 dark:text-cyan-300">{captureNotice}</div>
              )}
            </div>
          )}

          <div className="space-y-2 max-h-[340px] overflow-y-auto studio-scroll pr-1">
            {draft.keyframes.map((kf, idx) => {
              const isActive = idx === activeKeyframeIndex;
              return (
                <div
                  key={kf.id}
                  onClick={() => onJumpToKeyframe(idx)}
                  className={`p-2.5 rounded-xl border space-y-2 cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-md-secondary-container/45 border-md-primary/70'
                      : 'bg-md-surface-low border-md-outline-variant hover:border-md-outline'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono text-md-on-surface-variant w-5">#{idx + 1}</span>
                    <input
                      type="text"
                      value={kf.label}
                      onChange={(e) => updateKeyframe(idx, { label: e.target.value })}
                      className="flex-1 min-w-0 px-1.5 py-0.5 text-[11px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveKeyframe(idx, -1);
                      }}
                      disabled={idx === 0}
                      className="p-1 text-md-on-surface-variant hover:text-md-on-surface disabled:opacity-30 cursor-pointer"
                      title="Subir"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveKeyframe(idx, 1);
                      }}
                      disabled={idx === draft.keyframes.length - 1}
                      className="p-1 text-md-on-surface-variant hover:text-md-on-surface disabled:opacity-30 cursor-pointer"
                      title="Bajar"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        duplicateKeyframe(idx);
                      }}
                      disabled={draft.keyframes.length >= MAX_ANIMATED_GESTURE_KEYFRAMES}
                      className="p-1 text-md-on-surface-variant hover:text-md-on-surface disabled:opacity-30 cursor-pointer"
                      title="Duplicar pose"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeKeyframe(idx);
                      }}
                      disabled={draft.keyframes.length <= 1}
                      className="p-1 text-rose-700 dark:text-rose-400 hover:text-rose-900 dark:hover:text-rose-200 disabled:opacity-30 cursor-pointer"
                      title="Eliminar pose"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="grid grid-cols-[78px_1fr] gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-md-on-surface-variant">Duración (f)</span>
                      <input
                        type="number"
                        min={1}
                        max={48}
                        value={kf.durationFrames}
                        onChange={(e) =>
                          updateKeyframe(idx, {
                            durationFrames: Math.max(1, Math.min(48, Number(e.target.value) || 2)),
                          })
                        }
                        className="w-full px-1.5 py-0.5 text-[11px] font-mono bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-md-on-surface-variant">Entrada</span>
                      <select
                        value={kf.transition}
                        onChange={(e) =>
                          updateKeyframe(idx, {
                            transition: e.target.value as AnimatedGestureTransition,
                          })
                        }
                        className="w-full px-1.5 py-0.5 text-[11px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                      >
                        {(
                          Object.keys(
                            ANIMATED_GESTURE_TRANSITION_LABELS
                          ) as AnimatedGestureTransition[]
                        ).map((tr) => (
                          <option key={tr} value={tr}>
                            {ANIMATED_GESTURE_TRANSITION_LABELS[tr]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {draft.channels.includes('headBody') && (
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 pt-1 border-t border-md-outline-variant/70">
                      <label className="text-[10px] text-md-on-surface-variant">
                        Δ Yaw {(kf.headYawDelta ?? 0).toFixed(2)}
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={kf.headYawDelta ?? 0}
                          onChange={(e) =>
                            updateKeyframe(idx, { headYawDelta: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </label>
                      <label className="text-[10px] text-md-on-surface-variant">
                        Δ Pitch {(kf.headPitchDelta ?? 0).toFixed(2)}
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={kf.headPitchDelta ?? 0}
                          onChange={(e) =>
                            updateKeyframe(idx, { headPitchDelta: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </label>
                      <label className="text-[10px] text-md-on-surface-variant">
                        Δ Giro Cuerpo {(kf.bodyTurnDelta ?? 0).toFixed(2)}
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={kf.bodyTurnDelta ?? 0}
                          onChange={(e) =>
                            updateKeyframe(idx, { bodyTurnDelta: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </label>
                      <label className="text-[10px] text-md-on-surface-variant">
                        Δ Incl. Cuerpo {(kf.bodyPitchDelta ?? 0).toFixed(2)}
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={kf.bodyPitchDelta ?? 0}
                          onChange={(e) =>
                            updateKeyframe(idx, { bodyPitchDelta: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </label>
                      <label className="text-[10px] text-cyan-800 dark:text-cyan-300/90">
                        Δ Ladeo Cabeza {(kf.headRollDelta ?? 0).toFixed(2)}
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={kf.headRollDelta ?? 0}
                          onChange={(e) =>
                            updateKeyframe(idx, { headRollDelta: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </label>
                      <label className="text-[10px] text-cyan-800 dark:text-cyan-300/90">
                        Δ Ladeo Torso {(kf.bodyRollDelta ?? 0).toFixed(2)}
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={kf.bodyRollDelta ?? 0}
                          onChange={(e) =>
                            updateKeyframe(idx, { bodyRollDelta: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </label>
                      <label className="text-[10px] text-md-on-surface-variant">
                        Cabeza Y {Math.round(kf.headDy ?? 0)}px
                        <input
                          type="range"
                          min={-20}
                          max={20}
                          step={1}
                          value={kf.headDy ?? 0}
                          onChange={(e) =>
                            updateKeyframe(idx, { headDy: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </label>
                      <label className="text-[10px] text-md-on-surface-variant">
                        Cuerpo Y {Math.round(kf.bodyDy ?? 0)}px
                        <input
                          type="range"
                          min={-16}
                          max={16}
                          step={1}
                          value={kf.bodyDy ?? 0}
                          onChange={(e) =>
                            updateKeyframe(idx, { bodyDy: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </label>
                    </div>
                  )}

                  {draft.channels.includes('eyes') && hasEyes && (
                    <div className="space-y-1.5 pt-1 border-t border-md-outline-variant/70">
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-md-on-surface-variant">Ojo Der</span>
                          <select
                            value={kf.eyeR ?? ''}
                            onChange={(e) =>
                              updateKeyframe(idx, { eyeR: e.target.value || undefined })
                            }
                            className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                          >
                            <option value="">(Base)</option>
                            {caps.eyeStates.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-md-on-surface-variant">Ojo Izq</span>
                          <select
                            value={kf.eyeL ?? ''}
                            onChange={(e) =>
                              updateKeyframe(idx, { eyeL: e.target.value || undefined })
                            }
                            className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                          >
                            <option value="">(Base)</option>
                            {caps.eyeStates.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      {pupilsOk && (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="text-[10px] text-md-on-surface-variant">
                              Pupila X {Math.round(kf.gxDelta ?? 0)}
                              <input
                                type="range"
                                min={-12}
                                max={12}
                                step={1}
                                value={kf.gxDelta ?? 0}
                                onChange={(e) =>
                                  updateKeyframe(idx, { gxDelta: Number(e.target.value) })
                                }
                                className="studio-slider"
                              />
                            </label>
                            <label className="text-[10px] text-md-on-surface-variant">
                              Pupila Y {Math.round(kf.gyDelta ?? 0)}
                              <input
                                type="range"
                                min={-12}
                                max={12}
                                step={1}
                                value={kf.gyDelta ?? 0}
                                onChange={(e) =>
                                  updateKeyframe(idx, { gyDelta: Number(e.target.value) })
                                }
                                className="studio-slider"
                              />
                            </label>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-md-on-surface-variant">Pupila Der</span>
                              <select
                                value={kf.pupR ?? ''}
                                onChange={(e) =>
                                  updateKeyframe(idx, { pupR: e.target.value || undefined })
                                }
                                className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                              >
                                <option value="">(Base)</option>
                                <option value="auto">Automática</option>
                                {(caps.pupilTypes && caps.pupilTypes.length > 0
                                  ? caps.pupilTypes
                                  : ['Pupils', 'Narrow-Pupils', 'Wide-Pupils']
                                ).map((pt) => (
                                  <option key={pt} value={pt}>
                                    {pt}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-md-on-surface-variant">Pupila Izq</span>
                              <select
                                value={kf.pupL ?? ''}
                                onChange={(e) =>
                                  updateKeyframe(idx, { pupL: e.target.value || undefined })
                                }
                                className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                              >
                                <option value="">(Base)</option>
                                <option value="auto">Automática</option>
                                {(caps.pupilTypes && caps.pupilTypes.length > 0
                                  ? caps.pupilTypes
                                  : ['Pupils', 'Narrow-Pupils', 'Wide-Pupils']
                                ).map((pt) => (
                                  <option key={pt} value={pt}>
                                    {pt}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        </div>
                      )}
                      {(caps.hasSmallTears || caps.hasBigTears) && (
                        <label className="block space-y-0.5">
                          <span className="text-[10px] text-md-on-surface-variant">Lágrimas</span>
                          <select
                            value={kf.tears ?? ''}
                            onChange={(e) =>
                              updateKeyframe(idx, {
                                tears: (e.target.value || undefined) as TearLevel | undefined,
                              })
                            }
                            className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                          >
                            <option value="">(Base)</option>
                            <option value="none">Sin lágrimas</option>
                            {caps.hasSmallTears && <option value="small">Pequeñas</option>}
                            {caps.hasBigTears && <option value="big">Grandes</option>}
                          </select>
                        </label>
                      )}
                    </div>
                  )}

                  {draft.channels.includes('brows') && hasBrows && (
                    <div className="space-y-1.5 pt-1 border-t border-md-outline-variant/70">
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-md-on-surface-variant">Ceja Der</span>
                          <select
                            value={kf.browR ?? ''}
                            onChange={(e) =>
                              updateKeyframe(idx, { browR: e.target.value || undefined })
                            }
                            className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                          >
                            <option value="">(Base)</option>
                            {caps.browStates.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-md-on-surface-variant">Ceja Izq</span>
                          <select
                            value={kf.browL ?? ''}
                            onChange={(e) =>
                              updateKeyframe(idx, { browL: e.target.value || undefined })
                            }
                            className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                          >
                            <option value="">(Base)</option>
                            {caps.browStates.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                        <label className="text-[10px] text-md-on-surface-variant">
                          Δ Altura Der {Math.round(kf.browRyDelta ?? 0)}px
                          <input
                            type="range"
                            min={-16}
                            max={16}
                            step={1}
                            value={kf.browRyDelta ?? 0}
                            onChange={(e) =>
                              updateKeyframe(idx, { browRyDelta: Number(e.target.value) })
                            }
                            className="studio-slider"
                          />
                        </label>
                        <label className="text-[10px] text-md-on-surface-variant">
                          Δ Altura Izq {Math.round(kf.browLyDelta ?? 0)}px
                          <input
                            type="range"
                            min={-16}
                            max={16}
                            step={1}
                            value={kf.browLyDelta ?? 0}
                            onChange={(e) =>
                              updateKeyframe(idx, { browLyDelta: Number(e.target.value) })
                            }
                            className="studio-slider"
                          />
                        </label>
                        <label className="text-[10px] text-md-on-surface-variant">
                          Δ Ángulo Der {Math.round(kf.browRrDelta ?? 0)}°
                          <input
                            type="range"
                            min={-28}
                            max={28}
                            step={1}
                            value={kf.browRrDelta ?? 0}
                            onChange={(e) =>
                              updateKeyframe(idx, { browRrDelta: Number(e.target.value) })
                            }
                            className="studio-slider"
                          />
                        </label>
                        <label className="text-[10px] text-md-on-surface-variant">
                          Δ Ángulo Izq {Math.round(kf.browLrDelta ?? 0)}°
                          <input
                            type="range"
                            min={-28}
                            max={28}
                            step={1}
                            value={kf.browLrDelta ?? 0}
                            onChange={(e) =>
                              updateKeyframe(idx, { browLrDelta: Number(e.target.value) })
                            }
                            className="studio-slider"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {draft.channels.includes('mouth') && hasMouth && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-md-outline-variant/70">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-md-on-surface-variant">Mouth Chart</span>
                        <select
                          value={kf.mouthChart ?? ''}
                          onChange={(e) =>
                            updateKeyframe(idx, { mouthChart: e.target.value || undefined })
                          }
                          className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                        >
                          <option value="">(Base)</option>
                          {caps.mouthCharts.map((ch) => (
                            <option key={ch} value={ch}>
                              {ch}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-md-on-surface-variant">Boca reposo</span>
                        <select
                          value={kf.restMouth ?? ''}
                          onChange={(e) =>
                            updateKeyframe(idx, { restMouth: e.target.value || undefined })
                          }
                          className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                        >
                          <option value="">(Base)</option>
                          {caps.restingMouths.map((rm) => (
                            <option key={rm} value={rm}>
                              {rm}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}

                  {draft.channels.includes('arms') && hasArms && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-md-outline-variant/70">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-md-on-surface-variant">Brazo Der</span>
                        <select
                          value={kf.armIntentR ?? ''}
                          onChange={(e) =>
                            updateKeyframe(idx, {
                              armIntentR: (e.target.value || undefined) as
                                | StandardArmIntent
                                | undefined,
                            })
                          }
                          className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                        >
                          <option value="">(Base)</option>
                          {(Object.keys(ARM_INTENT_LABELS) as StandardArmIntent[]).map((intent) => (
                            <option key={intent} value={intent}>
                              {ARM_INTENT_LABELS[intent]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-md-on-surface-variant">Brazo Izq</span>
                        <select
                          value={kf.armIntentL ?? ''}
                          onChange={(e) =>
                            updateKeyframe(idx, {
                              armIntentL: (e.target.value || undefined) as
                                | StandardArmIntent
                                | undefined,
                            })
                          }
                          className="w-full px-1 py-0.5 text-[10px] bg-md-surface-lowest border border-md-outline-variant rounded-md text-md-on-surface focus:outline-none focus:border-md-primary"
                        >
                          <option value="">(Base)</option>
                          {(Object.keys(ARM_INTENT_LABELS) as StandardArmIntent[]).map((intent) => (
                            <option key={intent} value={intent}>
                              {ARM_INTENT_LABELS[intent]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}

                  {draft.channels.includes('effects') && (
                    <div className="space-y-1.5 pt-1 border-t border-md-outline-variant/70 text-[10px] text-md-on-surface">
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                        <label className="text-[10px] text-md-on-surface-variant">
                          Squash Cabeza X {(kf.headSquashX ?? 1).toFixed(2)}
                          <input
                            type="range"
                            min={0.85}
                            max={1.15}
                            step={0.01}
                            value={kf.headSquashX ?? 1}
                            onChange={(e) => {
                              const sx = Number(e.target.value);
                              updateKeyframe(idx, {
                                headSquashX: sx,
                                headSquashY: Number((2 - sx).toFixed(2)),
                              });
                            }}
                            className="studio-slider"
                          />
                        </label>
                        <label className="text-[10px] text-md-on-surface-variant">
                          Squash Cuerpo X {(kf.bodySquashX ?? 1).toFixed(2)}
                          <input
                            type="range"
                            min={0.85}
                            max={1.15}
                            step={0.01}
                            value={kf.bodySquashX ?? 1}
                            onChange={(e) => {
                              const sx = Number(e.target.value);
                              updateKeyframe(idx, {
                                bodySquashX: sx,
                                bodySquashY: Number((2 - sx).toFixed(2)),
                              });
                            }}
                            className="studio-slider"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-1 cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={Boolean(kf.impactInvert)}
                            onChange={(e) => updateKeyframe(idx, { impactInvert: e.target.checked })}
                            className="accent-rose-500"
                          />
                          Impacto B/N
                        </label>
                        {(caps.reactions || []).map((flag) => (
                          <label key={flag} className="flex items-center gap-1 cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={Boolean(kf.reactions?.[flag])}
                              onChange={(e) =>
                                updateKeyframe(idx, {
                                  reactions: {
                                    ...(kf.reactions || {}),
                                    [flag]: e.target.checked,
                                  },
                                })
                              }
                              className="accent-md-primary"
                            />
                            {WORKSHOP_REACTION_LABELS[flag]}
                          </label>
                        ))}
                        <label className="flex-1 min-w-[120px] text-[10px] text-md-on-surface-variant">
                          Sacudida cámara {(kf.camShake ?? 0).toFixed(1)}px
                          <input
                            type="range"
                            min={0}
                            max={12}
                            step={0.5}
                            value={kf.camShake ?? 0}
                            onChange={(e) =>
                              updateKeyframe(idx, { camShake: Number(e.target.value) })
                            }
                            className="studio-slider"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleSave}
        className="w-full py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
      >
        <Save className="w-3.5 h-3.5" />
        {isEditingExisting ? 'Actualizar gesto' : 'Guardar en Biblioteca'}
      </button>
    </div>
  );
}
